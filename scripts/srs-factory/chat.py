#!/usr/bin/env python3
"""Typed chat between the SRS Factory page and a live Claude Code session.

chat.py watch                               print new messages, one JSON line each
chat.py reply [--to ID]... [--file PATH]    answer (the text comes from stdin or the file)
chat.py show ID                             print the full text of a message
chat.py status                              is a session listening, and what is waiting

A message steers an agent that can run commands, so two things matter most here:
only the page on this computer may send one, and no message is lost or repeated
without saying so.
"""
import argparse
import contextlib
import fcntl
import hmac
import json
import os
import re
import secrets
import select
import signal
import socket
import sys
import time
import urllib.parse

from paths import HERE, STATE

STORE = os.path.join(STATE, 'chat.jsonl')        # append only, one event per line
STORE_LOCK = os.path.join(STATE, 'chat.lock')    # not update.py's lock: the two never wait for each other
WATCH_LOCK = os.path.join(STATE, 'chat.watch.lock')  # held by the one watcher while it lives

MAX_MESSAGE = 4000           # characters
MAX_REPLY = 20000            # characters
MAX_BODY = 65536             # bytes; 4000 characters take at most 12 bytes each in JSON
MAX_STORE = 5 * 1024 * 1024  # bytes; past this only replies and delivery records are added
MAX_LINE = 2000              # bytes of one watcher line, newline included
SHOWN = 200                  # entries the page gets

ID = re.compile(r'[A-Za-z0-9_-]{16,64}')
TOKEN = secrets.token_urlsafe(32)  # a new one for every server process
PATHS = ('/chat', '/chat.js', '/chat.css')


def valid_id(value):
    # A leading "-" would read as an option on the command line, "r-" is for replies.
    return isinstance(value, str) and bool(ID.fullmatch(value)) and not value.startswith(('-', 'r-'))


# ---------------------------------------------------------------- store

def open_private(path, flags):
    """Open a chat file that only this user can read, whatever the umask. Links are refused."""
    fd = os.open(path, flags | os.O_NOFOLLOW, 0o600)
    try:
        os.fchmod(fd, 0o600)
    except OSError:
        os.close(fd)
        raise
    return fd


@contextlib.contextmanager
def locked(mode=fcntl.LOCK_EX):
    os.makedirs(STATE, exist_ok=True)
    fd = open_private(STORE_LOCK, os.O_RDWR | os.O_CREAT)
    try:
        fcntl.flock(fd, mode)
        yield
    finally:
        os.close(fd)


def encode(event):
    return (json.dumps(event, ensure_ascii=True, separators=(',', ':')) + '\n').encode('ascii')


def append_unlocked(event):
    """Add one event and wait until it is on disk. The caller holds the lock."""
    new = not os.path.exists(STORE)
    fd = open_private(STORE, os.O_RDWR | os.O_APPEND | os.O_CREAT)
    try:
        data = encode(event)
        size = os.fstat(fd).st_size
        # A writer that died half way must not swallow the next event into its broken line.
        if size and os.pread(fd, 1, size - 1) != b'\n':
            data = b'\n' + data
        while data:
            data = data[os.write(fd, data):]
        os.fsync(fd)
    finally:
        os.close(fd)
    if new:  # the new file name must survive a power cut too
        folder = os.open(STATE, os.O_RDONLY)
        try:
            os.fsync(folder)
        finally:
            os.close(folder)


def append(event):
    with locked():
        append_unlocked(event)


def revision():
    """Changes with every write: the file only grows."""
    try:
        s = os.stat(STORE)
    except FileNotFoundError:
        return '0'
    return f'{s.st_ino}-{s.st_size}-{s.st_mtime_ns}'


def parse(line):
    """The event of one line, or None if the line is damaged."""
    try:
        e = json.loads(line.decode('utf-8'))
        kind = e['e']
        if kind == 'watch':
            return e
        if kind in ('offer', 'delivered'):
            return e if valid_id(e['id']) else None
        if not isinstance(e['text'], str) or not isinstance(e['t'], (int, float)):
            return None
        if kind == 'msg':
            return e if valid_id(e['id']) else None
        if kind == 'reply' and isinstance(e['id'], str) and all(isinstance(i, str) for i in e['to']):
            return e
    except Exception:
        pass
    return None


def fold_unlocked():
    """Read the events into messages and replies, in the order they were written."""
    try:
        fd = open_private(STORE, os.O_RDONLY)
    except FileNotFoundError:
        data = b''
    else:
        with os.fdopen(fd, 'rb') as f:
            data = f.read()
    messages, entries, damaged = {}, [], 0
    for line in data.split(b'\n'):
        if not line:
            continue
        e = parse(line)
        if e is None:
            damaged += 1
        elif e['e'] == 'msg' and e['id'] not in messages:
            m = {'kind': 'msg', 'id': e['id'], 'text': e['text'], 't': e['t'],
                 'offers': 0, 'delivered': False, 'answered': False}
            messages[e['id']] = m
            entries.append(m)
        elif e['e'] == 'offer' and e['id'] in messages:
            messages[e['id']]['offers'] += 1
        elif e['e'] == 'delivered' and e['id'] in messages:
            messages[e['id']]['delivered'] = True
        elif e['e'] == 'reply':
            for i in e['to']:
                if i in messages:
                    messages[i]['answered'] = True
            entries.append({'kind': 'reply', 'id': e['id'], 'to': e['to'], 'text': e['text'], 't': e['t']})
    return {'messages': messages, 'entries': entries, 'damaged': damaged}


def fold():
    """A consistent view. Reading never creates the state folder."""
    if not os.path.exists(STORE):
        return {'messages': {}, 'entries': [], 'damaged': 0}
    with locked(fcntl.LOCK_SH):
        return fold_unlocked()


def waiting(state):
    # An answer proves the message arrived, even if the delivery record is missing.
    return [m for m in state['messages'].values() if not m['delivered'] and not m['answered']]


def view(entry):
    """One entry as the page gets it."""
    if entry['kind'] == 'reply':
        return entry
    state = 'answered' if entry['answered'] else 'delivered' if entry['delivered'] else 'waiting'
    return {'kind': 'msg', 'id': entry['id'], 'text': entry['text'], 't': entry['t'],
            'state': state, 'repeat': entry['offers'] > 1}


def connected():
    """True while a watcher holds its lock."""
    try:
        fd = os.open(WATCH_LOCK, os.O_RDONLY | os.O_NOFOLLOW)
    except OSError:
        return False
    try:
        # Shared, so that two checks at the same time do not take each other for a watcher.
        fcntl.flock(fd, fcntl.LOCK_SH | fcntl.LOCK_NB)
        return False
    except BlockingIOError:
        return True
    finally:
        os.close(fd)


def add_message(message_id, text):
    """Store a message from the page once. Returns the HTTP status and the answer."""
    with locked():
        old = fold_unlocked()['messages'].get(message_id)
        if old:  # the page retried: never store it twice
            return (200, {'duplicate': True}) if old['text'] == text else (409, {'error': 'id'})
        event = {'e': 'msg', 'id': message_id, 'text': text, 'via': 'typed', 't': time.time()}
        size = os.path.getsize(STORE) if os.path.exists(STORE) else 0
        if size + len(encode(event)) > MAX_STORE:
            return 507, {'error': 'full'}
        append_unlocked(event)
        return 201, {'ok': True}


# ---------------------------------------------------------------- HTTP

def guard(handler):
    """Headers of every response: no framing, no guessing of types, no use by other sites."""
    handler.send_header('X-Frame-Options', 'DENY')
    handler.send_header('Content-Security-Policy', "frame-ancestors 'none'; media-src 'self'")
    handler.send_header('X-Content-Type-Options', 'nosniff')
    handler.send_header('Cross-Origin-Resource-Policy', 'same-origin')


def respond(handler, status, body, content_type='application/json', unread=False):
    if not isinstance(body, bytes):
        body = json.dumps(body).encode('ascii')
    handler.send_response(status)
    handler.send_header('Content-Type', content_type)
    handler.send_header('Content-Length', str(len(body)))
    handler.send_header('Cache-Control', 'no-store')
    handler.end_headers()
    handler.wfile.write(body)
    if unread:
        discard(handler)


def discard(handler):
    """Closing with a request body still unread can reset the connection and lose the answer."""
    try:
        handler.wfile.flush()
        handler.connection.shutdown(socket.SHUT_WR)
        handler.connection.settimeout(1)
        end, left = time.monotonic() + 1, 4 * MAX_BODY
        while left > 0 and time.monotonic() < end:
            chunk = handler.connection.recv(4096)
            if not chunk:
                break
            left -= len(chunk)
    except OSError:
        pass


def get(handler):
    """GET /chat, /chat.js and /chat.css. The server has already checked the Host header."""
    path, _, query = handler.path.partition('?')
    if path != '/chat':
        kind = 'text/javascript' if path.endswith('.js') else 'text/css'
        with open(os.path.join(HERE, path[1:]), 'rb') as f:
            return respond(handler, 200, f.read(), kind + '; charset=utf-8')
    if handler.headers.get('Sec-Fetch-Site', 'same-origin') != 'same-origin':
        return respond(handler, 403, {'error': 'site'})
    known = urllib.parse.parse_qs(query).get('rev', [''])[0]
    try:
        rev = revision()
        body = {'token': TOKEN, 'connected': connected(), 'rev': rev}
        if known == rev:
            body['same'] = True
        else:
            state = fold()
            body['damaged'] = state['damaged']
            body['messages'] = [view(e) for e in state['entries'][-SHOWN:]]
    except OSError:
        return respond(handler, 500, {'error': 'store'})
    respond(handler, 200, body)


def check_post(handler, hosts):
    """All checks that need no body. Returns (status, error) or the body length."""
    h = handler.headers
    if h.get('Host') not in hosts:
        return 403, 'host'
    # A browser always sends Origin with a POST, so another site cannot leave it out.
    if h.get('Origin') not in {'http://' + host for host in hosts}:
        return 403, 'origin'
    if h.get('Sec-Fetch-Site', 'same-origin') != 'same-origin':
        return 403, 'site'
    if handler.path != '/chat':
        return 404, 'path'
    if h.get('Transfer-Encoding') is not None:
        return 400, 'encoding'
    lengths = h.get_all('Content-Length') or []
    if not lengths:
        return 411, 'length'
    if len(lengths) != 1 or not re.fullmatch(r'[0-9]+', lengths[0]):
        return 400, 'length'
    if len(lengths[0]) > 9 or int(lengths[0]) > MAX_BODY:
        return 413, 'size'
    if h.get('Content-Type', '').split(';')[0].strip().lower() != 'application/json':
        return 415, 'type'
    token = str(h.get('X-Factory-Chat', '')).encode('utf-8', 'surrogateescape')
    if not hmac.compare_digest(token, TOKEN.encode('ascii')):
        return 403, 'token'
    return int(lengths[0])


def read_message(raw):
    """(id, text) of a well formed body, or None."""
    try:
        body = json.loads(raw.decode('utf-8'))
        # "via" is how the text was entered. Only typing exists so far.
        if set(body) - {'via'} != {'id', 'text'} or body.get('via', 'typed') != 'typed':
            return None
        message_id, text = body['id'], body['text']
        if not valid_id(message_id) or not isinstance(text, str):
            return None
        if not text.strip() or len(text) > MAX_MESSAGE:
            return None
        text.encode('utf-8')  # refuses half of a surrogate pair
    except Exception:
        return None
    return message_id, text


def post(handler, hosts):
    """POST /chat, the only request that changes anything."""
    checked = check_post(handler, hosts)
    if isinstance(checked, tuple):
        return respond(handler, checked[0], {'error': checked[1]}, unread=True)
    try:
        raw = handler.rfile.read(checked)
    except OSError:
        return
    message = read_message(raw) if len(raw) == checked else None
    if message is None:
        return respond(handler, 400, {'error': 'body'})
    try:
        status, body = add_message(*message)
    except OSError:
        status, body = 500, {'error': 'store'}
    respond(handler, status, body)


# ---------------------------------------------------------------- watcher

def watcher_line(obj):
    """One line of plain ASCII: no text in it can start a second line or move a terminal."""
    return json.dumps(obj, ensure_ascii=True, separators=(',', ':')).replace('\x7f', '\\u007f') + '\n'


def message_line(message, repeat):
    def line(length):
        return watcher_line({
            'factory_chat': 1, 'type': 'message', 'id': message['id'], 'text': message['text'][:length],
            'chars': len(message['text']), 'truncated': length < len(message['text']), 'repeat': repeat,
            'full': f'python3 scripts/srs-factory/chat.py show {message["id"]}',
        })

    low, high = 0, len(message['text'])
    if len(line(high)) > MAX_LINE:  # find the longest preview that fits
        while low < high:
            middle = (low + high + 1) // 2
            low, high = (middle, high) if len(line(middle)) <= MAX_LINE else (low, middle - 1)
    return line(high)


class Watcher:
    def __init__(self):
        self.run = secrets.token_urlsafe(8)
        self.parent = os.getppid()
        self.stop = False
        self.next_print = 0.0

    def ask_to_stop(self, *_):
        self.stop = True  # only a flag: a stop never falls between a print and its record

    def done(self):
        """Asked to stop, or nobody is left to read the output."""
        if self.stop or os.getppid() != self.parent:
            return True
        if not hasattr(select, 'poll'):
            return False
        poll = select.poll()
        poll.register(1, select.POLLOUT)
        return any(event & (select.POLLERR | select.POLLHUP) for _, event in poll.poll(0))

    def wait(self, until):
        while not self.done() and time.monotonic() < until:
            time.sleep(max(0, min(0.1, until - time.monotonic())))

    def write(self, line):
        data = line.encode('ascii')
        while data:
            data = data[os.write(1, data):]
        self.next_print = time.monotonic() + 1  # at most one line a second

    def deliver(self, message):
        self.wait(self.next_print)
        if self.done():
            return
        record = {'id': message['id'], 'w': self.run}
        # "offer" before printing: if we die now, the next watcher says it may be a repeat.
        append({'e': 'offer', **record, 't': time.time()})
        self.write(message_line(message, repeat=message['offers'] > 0))
        # For the tests only: die after the print and before it is recorded.
        if os.environ.get('SRS_FACTORY_CHAT_FAULT') == 'after-print':
            os.kill(os.getpid(), signal.SIGKILL)
        append({'e': 'delivered', **record, 't': time.time()})

    def watch(self):
        append({'e': 'watch', 'w': self.run, 'pid': os.getpid(), 't': time.time()})
        self.write(watcher_line({'factory_chat': 1, 'type': 'connected', 'waiting': len(waiting(fold()))}))
        seen = None
        while not self.done():
            rev = revision()
            if rev != seen:
                seen = rev
                for message in waiting(fold()):
                    if self.done():
                        break
                    self.deliver(message)
            self.wait(time.monotonic() + 0.5)


def watch():
    os.makedirs(STATE, exist_ok=True)
    lock = open_private(WATCH_LOCK, os.O_RDWR | os.O_CREAT)
    end = time.monotonic() + 1  # the server holds the lock for an instant when it checks it
    while True:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            break
        except BlockingIOError:
            if time.monotonic() > end:
                print('Another watcher is already running. Only one session can listen at a time.', file=sys.stderr)
                return 3
            time.sleep(0.05)
    watcher = Watcher()
    for number in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
        signal.signal(number, watcher.ask_to_stop)
    try:
        watcher.watch()
    except ConnectionError:  # broken pipe, or the reader's socket is gone
        pass  # the message stays offered and is printed again next time
    return 0


# ---------------------------------------------------------------- commands

def fail(text):
    print(text, file=sys.stderr)
    return 1


def reply(to, path):
    try:
        if path:
            with open(path, 'rb') as f:
                raw = f.read(4 * MAX_REPLY + 1)
        else:
            raw = sys.stdin.buffer.read(4 * MAX_REPLY + 1)
        if len(raw) > 4 * MAX_REPLY:
            return fail(f'Reply not saved: it is longer than {MAX_REPLY} characters.')
        text = raw.decode('utf-8').rstrip('\n')
    except (OSError, UnicodeDecodeError) as error:
        return fail(f'Reply not saved: {error}')
    if not text.strip():
        return fail('Reply not saved: the text is empty.')
    if len(text) > MAX_REPLY:
        return fail(f'Reply not saved: it is longer than {MAX_REPLY} characters.')
    with locked():
        known = fold_unlocked()['messages']
        unknown = [i for i in to if i not in known]
        if unknown:
            return fail('Reply not saved: unknown message ID ' + ', '.join(unknown))
        append_unlocked({'e': 'reply', 'id': 'r-' + secrets.token_urlsafe(16), 'to': to, 'text': text, 't': time.time()})
    print('Reply saved.')
    return 0


def show(message_id):
    message = fold()['messages'].get(message_id)
    if not message:
        return fail('Unknown message ID.')
    sys.stdout.buffer.write(message['text'].encode('utf-8', 'replace') + b'\n')
    return 0


def status():
    state = fold()
    messages = state['messages'].values()
    print('A session is listening.' if connected() else 'No session is listening.')
    print(f'Waiting: {len(waiting(state))}')
    print(f'Delivered, not answered: {sum(m["delivered"] and not m["answered"] for m in messages)}')
    print(f'Answered: {sum(m["answered"] for m in messages)}')
    print(f'Damaged lines: {state["damaged"]}')
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest='command', required=True)
    commands.add_parser('watch')
    answer = commands.add_parser('reply')
    answer.add_argument('--to', action='append', default=[], help='ID of a message this answers; may be repeated')
    answer.add_argument('--file', help='read the text from this file instead of stdin')
    commands.add_parser('show').add_argument('id')
    commands.add_parser('status')
    args = parser.parse_args()
    if args.command == 'watch':
        return watch()
    if args.command == 'reply':
        return reply(args.to, args.file)
    if args.command == 'show':
        return show(args.id)
    return status()


if __name__ == '__main__':
    sys.exit(main())
