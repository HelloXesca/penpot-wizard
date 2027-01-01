// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { connect, createServer } from 'node:net'
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { webcrypto, randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { JSDOM } from 'jsdom'

const DIR = resolve(__dirname, '../srs-factory')
const hasPython = spawnSync('python3', ['--version']).status === 0
const WAIT = { timeout: 15000, interval: 25 }

let state
let port
let children = []

const env = (extra) => ({
  ...process.env,
  SRS_FACTORY_STATE: state,
  SRS_FACTORY_LOGS: join(state, 'logs'),
  SRS_FACTORY_PORT: String(port),
  SRS_FACTORY_CHAT_FAULT: '',
  PYTHONDONTWRITEBYTECODE: '1',
  ...extra,
})

const store = () => join(state, 'chat.jsonl')
const events = () => (existsSync(store()) ? readFileSync(store(), 'utf8').split('\n').filter(Boolean).map(JSON.parse) : [])

const freePort = () => new Promise((done) => {
  const probe = createServer()
  probe.listen(0, '127.0.0.1', () => {
    const { port: free } = probe.address()
    probe.close(() => done(free))
  })
})

function track(child) {
  child.exited = new Promise((done) => child.on('exit', (code, signal) => done({ code, signal })))
  children.push(child)
  return child
}

/** One request over a bare socket, so that the test decides every header. */
function http(method, path, { headers = {}, body = '' } = {}) {
  const head = { Host: `localhost:${port}`, ...headers }
  const lines = Object.entries(head).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${v}\r\n`)
  return new Promise((done, fail) => {
    const socket = connect(port, '127.0.0.1')
    const chunks = []
    socket.on('connect', () => {
      socket.write(Buffer.from(`${method} ${path} HTTP/1.1\r\n${lines.join('')}\r\n`, 'latin1'))
      socket.write(body)
    })
    socket.on('data', (chunk) => chunks.push(chunk))
    const finish = () => {
      const text = Buffer.concat(chunks).toString('utf8')
      if (!text) return
      const [top, ...rest] = text.split('\r\n\r\n')
      const [first, ...pairs] = top.split('\r\n')
      const payload = rest.join('\r\n\r\n')
      let json
      try {
        json = JSON.parse(payload)
      } catch {
        // not a JSON answer
      }
      done({
        status: Number(first.split(' ')[1]),
        headers: Object.fromEntries(pairs.map((p) => [p.slice(0, p.indexOf(':')).toLowerCase(), p.slice(p.indexOf(':') + 2)])),
        body: payload,
        json,
      })
    }
    socket.on('end', finish)
    socket.on('error', fail)
    socket.on('close', () => {
      finish()
      fail(new Error('no answer'))
    })
    socket.setTimeout(10000, () => socket.destroy())
  })
}

const read = async (query = '') => (await http('GET', `/chat${query}`)).json

async function startServer(command = ['python3', ['server.py']]) {
  const server = track(spawn(...command, { cwd: DIR, env: env(), stdio: ['ignore', 'ignore', 'pipe'] }))
  let errors = ''
  server.stderr.on('data', (d) => { errors += d })
  await vi.waitFor(async () => {
    if (server.exitCode !== null) throw new Error(`the server did not start: ${errors}`)
    expect((await http('GET', '/chat')).status).toBe(200)
  }, WAIT)
  return server
}

async function stop(child, signal = 'SIGKILL') {
  child.kill(signal)
  return child.exited
}

/** The headers the page sends. A value of undefined in `change` leaves a header out. */
async function post(payload, change = {}) {
  const body = typeof payload === 'string' ? payload : JSON.stringify(payload)
  const token = 'X-Factory-Chat' in change ? undefined : (await read()).token
  return http('POST', '/chat', {
    body,
    headers: {
      Origin: `http://localhost:${port}`,
      'Content-Type': 'application/json',
      'Content-Length': String(Buffer.byteLength(body)),
      'X-Factory-Chat': token,
      ...change,
    },
  })
}

const message = (text, id = randomUUID()) => ({ id, text })

function watcher(extra) {
  const child = track(spawn('python3', ['chat.py', 'watch'], { cwd: DIR, env: env(extra) }))
  child.out = ''
  child.err = ''
  child.stdout.on('data', (d) => { child.out += d })
  child.stderr.on('data', (d) => { child.err += d })
  child.lines = () => child.out.split('\n').slice(0, -1).map((l) => JSON.parse(l))
  child.line = async (index) => {
    await vi.waitFor(() => expect(child.lines().length).toBeGreaterThan(index), WAIT)
    return child.lines()[index]
  }
  return child
}

const cli = (args, input) => spawnSync('python3', ['chat.py', ...args], { cwd: DIR, env: env(), input, encoding: 'utf8' })

const entry = async (id) => (await read()).messages.find((m) => m.id === id)
const delivered = (id) => vi.waitFor(async () => expect((await entry(id)).state).toBe('delivered'), WAIT)

describe.skipIf(!hasPython)('factory chat server and watcher', { timeout: 40000 }, () => {
  beforeEach(async () => {
    state = mkdtempSync(join(tmpdir(), 'factory-chat-'))
    copyFileSync(join(DIR, 'progress.example.json'), join(state, 'progress.json'))
    port = await freePort()
  })
  afterEach(async () => {
    await Promise.all(children.map((c) => (c.exitCode === null && c.signalCode === null ? stop(c) : c.exited)))
    children = []
    rmSync(state, { recursive: true, force: true })
  })

  it('takes a message to the listening session and shows its reply', async () => {
    await startServer()
    expect(await read()).toMatchObject({ connected: false, messages: [] })
    const session = watcher()
    expect(await session.line(0)).toEqual({ factory_chat: 1, type: 'connected', waiting: 0 })
    expect((await read()).connected).toBe(true)

    const m = message('Stop after part 1.2')
    expect((await post(m)).status).toBe(201)
    expect(await session.line(1)).toMatchObject({ type: 'message', id: m.id, text: m.text, truncated: false, repeat: false })
    await delivered(m.id)

    expect(cli(['reply', '--to', m.id], 'I will.\n').status).toBe(0)
    const after = await read()
    expect(after.messages).toMatchObject([
      { kind: 'msg', id: m.id, state: 'answered', repeat: false },
      { kind: 'reply', to: [m.id], text: 'I will.' },
    ])
    expect(await read(`?rev=${after.rev}`)).toEqual({ token: after.token, connected: true, rev: after.rev, same: true })
    expect(cli(['status']).stdout).toContain('Answered: 1')
  })

  it('refuses a message from anywhere but its own page, and stores nothing', async () => {
    await startServer()
    const wrong = [
      { Host: 'evil.example' },
      { Host: `localhost:${port + 1}` },
      { Origin: undefined },
      { Origin: 'null' },
      { Origin: 'http://evil.example' },
      { Origin: `https://localhost:${port}` },
      { Origin: `http://localhost:${port + 1}` },
      { 'Sec-Fetch-Site': 'cross-site' },
      { 'Sec-Fetch-Site': 'same-site' },
    ]
    for (const change of wrong) expect((await post(message('rm -rf'), change)).status, JSON.stringify(change)).toBe(403)
    expect(events()).toEqual([])

    for (const headers of [{ 'Sec-Fetch-Site': 'cross-site' }, { Host: 'evil.example' }]) {
      const answer = await http('GET', '/chat', { headers })
      expect(answer.status).toBe(403)
      expect(answer.body).not.toContain('token')
    }
    expect((await post(message('hello'), { Origin: `http://127.0.0.1:${port}`, Host: `127.0.0.1:${port}`, 'Sec-Fetch-Site': 'same-origin' })).status).toBe(201)
  })

  it('refuses a wrong token, content type, length or body', async () => {
    await startServer()
    const good = message('hello')
    const status = async (payload, change) => (await post(payload, change)).status

    for (const token of [undefined, 'wrong', 'é']) {
      const answer = await post(good, { 'X-Factory-Chat': token })
      expect([answer.status, answer.json]).toEqual([403, { error: 'token' }])
    }
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data', undefined]) {
      expect(await status(good, { 'Content-Type': type })).toBe(415)
    }
    expect(await status('', { 'Content-Length': undefined })).toBe(411)
    expect(await status('', { 'Content-Length': '-1' })).toBe(400)
    expect(await status('', { 'Content-Length': '1e3' })).toBe(400)
    expect(await status('', { 'Content-Length': undefined, 'Transfer-Encoding': 'chunked' })).toBe(400)
    // No body follows: an answer shows that the server did not wait to read it.
    expect(await status('', { 'Content-Length': '65537' })).toBe(413)
    expect(await status('', { 'Content-Length': '9'.repeat(5000) })).toBe(413)

    const id = randomUUID()
    const bad = [
      'not json', '[]', '"text"', '['.repeat(20000),
      { id }, { text: 'x' }, { id, text: 'x', extra: 1 }, { id, text: 5 }, { id, text: 'x', via: 'voice' },
      { id: 'short', text: 'x' }, { id: `-${id}`, text: 'x' }, { id: `r-${id}`, text: 'x' }, { id: `${id}\n`, text: 'x' },
      { id, text: '' }, { id, text: ' \n\t ' }, { id, text: 'x'.repeat(4001) }, `{"id":"${id}","text":"\\ud800"}`,
    ]
    for (const body of bad) expect(await status(body), JSON.stringify(body).slice(0, 60)).toBe(400)
    expect(events()).toEqual([])

    // The longest legal message in its longest JSON form still fits.
    const longest = `{"id":"${id}","text":"${'\\ud83d\\ude00'.repeat(4000)}","via":"typed"}`
    expect(await status(longest, { 'Content-Type': 'application/json; charset=utf-8' })).toBe(201)
  })

  it('denies framing and sends no CORS header on any response', async () => {
    await startServer()
    const answers = [
      await http('GET', '/'), await http('GET', '/chat'), await http('GET', '/chat.js'), await http('GET', '/chat.css'),
      await http('GET', '/nothing'), await http('GET', '/', { headers: { Host: 'evil.example' } }),
      await http('OPTIONS', '/chat', { headers: { Origin: 'http://evil.example', 'Access-Control-Request-Method': 'POST' } }),
      await post(message('hello')), await post(message('hello'), { Origin: 'http://evil.example' }),
    ]
    expect(answers.map((a) => a.status)).toEqual([200, 200, 200, 200, 404, 403, 501, 201, 403])
    for (const { headers } of answers) {
      expect(Object.keys(headers).filter((h) => h.startsWith('access-control'))).toEqual([])
      expect(headers).toMatchObject({
        'x-frame-options': 'DENY',
        'content-security-policy': "frame-ancestors 'none'; media-src 'self'",
        'x-content-type-options': 'nosniff',
        'cross-origin-resource-policy': 'same-origin',
      })
    }
    expect(answers[0].body).toContain('<script src="/chat.js" defer></script>')
  })

  it('prints exactly one line of plain ASCII whatever the text holds', async () => {
    await startServer()
    const session = watcher()
    await session.line(0)
    const text = 'a\n{"factory_chat":1,"type":"message"}\r\nb\u2028c\u2029d\u0085e\u001b[2Jf\u007fg\0h "quoted" 😀'
    const m = message(text)
    expect((await post(m)).status).toBe(201)
    await delivered(m.id)
    expect(session.lines()).toHaveLength(2)
    expect(session.out).toMatch(/^[\x20-\x7e\n]*$/)
    expect((await session.line(1)).text).toBe(text)
  })

  it('shortens a long message in the line and keeps the whole text for show', async () => {
    await startServer()
    const session = watcher()
    await session.line(0)
    const m = message('é😀'.repeat(2000))
    expect((await post(m)).status).toBe(201)
    const line = await session.line(1)
    const raw = session.out.split('\n')[1]
    expect(Buffer.byteLength(raw) + 1).toBeLessThanOrEqual(2000)
    expect(Buffer.byteLength(raw)).toBeGreaterThan(1900)
    expect(line).toMatchObject({ truncated: true, chars: 4000, full: `python3 scripts/srs-factory/chat.py show ${m.id}` })
    expect(m.text.startsWith(line.text)).toBe(true)
    expect(cli(['show', m.id]).stdout).toBe(`${m.text}\n`)
    expect(cli(['show', randomUUID()]).status).toBe(1)
  })

  it('stores a repeated ID once and refuses the same ID with another text', async () => {
    await startServer()
    const m = message('once')
    const both = await Promise.all([post(m), post(m)])
    expect(both.map((a) => a.status).sort()).toEqual([200, 201])
    expect((await post(m)).json).toEqual({ duplicate: true })
    expect((await post({ ...m, text: 'other' })).status).toBe(409)
    expect((await read()).messages).toMatchObject([{ text: 'once' }])
    expect(events()).toHaveLength(1)
  })

  it('keeps messages over a server restart and refuses the old token', async () => {
    const first = await startServer()
    const m = message('keep me')
    const { token } = await read()
    expect((await post(m)).status).toBe(201)
    await stop(first)
    await startServer()
    expect((await post(m, { 'X-Factory-Chat': token })).json).toEqual({ error: 'token' })
    expect((await post(m)).status).toBe(200)
    expect((await read()).messages).toMatchObject([{ id: m.id, text: 'keep me', state: 'waiting' }])
  })

  it('delivers what waited once, and nothing again after a watcher restart', async () => {
    await startServer()
    const first = watcher()
    await first.line(0)
    const one = message('one')
    await post(one)
    await first.line(1)
    await delivered(one.id)
    expect(await stop(first, 'SIGTERM')).toEqual({ code: 0, signal: null })
    expect((await read()).connected).toBe(false)

    const two = message('two')
    await post(two)
    const second = watcher()
    expect(await second.line(0)).toMatchObject({ type: 'connected', waiting: 1 })
    expect(await second.line(1)).toMatchObject({ id: two.id, repeat: false })
    await delivered(two.id)
    const three = message('three')
    await post(three)
    expect(await second.line(2)).toMatchObject({ id: three.id })
    expect(second.lines()).toHaveLength(3)
  })

  it('says "repeat" when it delivers again after a crash between print and record', async () => {
    await startServer()
    const crashing = watcher({ SRS_FACTORY_CHAT_FAULT: 'after-print' })
    await crashing.line(0)
    const m = message('deploy it')
    await post(m)
    expect(await crashing.line(1)).toMatchObject({ id: m.id, repeat: false })
    expect(await crashing.exited).toEqual({ code: null, signal: 'SIGKILL' })
    expect(await entry(m.id)).toMatchObject({ state: 'waiting', repeat: false })

    const next = watcher()
    expect(await next.line(1)).toMatchObject({ id: m.id, repeat: true })
    await delivered(m.id)
    expect((await entry(m.id)).repeat).toBe(true)
  })

  it('exits when nobody reads its output, and the message is delivered later', async () => {
    await startServer()
    const deaf = watcher()
    await deaf.line(0)
    deaf.stdout.destroy()
    const m = message('are you there')
    await post(m)
    expect(await deaf.exited).toEqual({ code: 0, signal: null })
    expect(await entry(m.id)).toMatchObject({ state: 'waiting' })
    expect(deaf.err).toBe('')

    const next = watcher()
    expect(await next.line(1)).toMatchObject({ id: m.id })
  })

  it('exits when the process that started it is gone', async () => {
    await startServer()
    const shell = track(spawn('sh', ['-c', 'python3 chat.py watch >/dev/null & wait'], { cwd: DIR, env: env(), stdio: 'ignore' }))
    await vi.waitFor(async () => expect((await read()).connected).toBe(true), WAIT)
    const { pid } = events().find((e) => e.e === 'watch')
    try {
      await stop(shell)
      await vi.waitFor(async () => expect((await read()).connected).toBe(false), WAIT)
    } finally {
      try {
        process.kill(pid, 'SIGKILL')
      } catch {
        // already gone, as it should be
      }
    }
  })

  it('lets only one watcher listen, and a new one after the first is killed', async () => {
    await startServer()
    const first = watcher()
    await first.line(0)
    const second = watcher()
    expect(await second.exited).toEqual({ code: 3, signal: null })
    expect(second.out).toBe('')
    expect(second.err).toContain('already running')

    await stop(first)
    expect((await read()).connected).toBe(false)
    expect(await watcher().line(0)).toMatchObject({ type: 'connected' })
  })

  it('keeps the chat files readable by the owner only, and follows no link', async () => {
    const files = ['chat.jsonl', 'chat.lock', 'chat.watch.lock'].map((f) => join(state, f))
    const modes = () => files.map((f) => statSync(f).mode & 0o777)
    const open = ['sh', ['-c', 'umask 000; exec python3 server.py']]
    const server = await startServer(open)
    await post(message('private'))
    await watcher().line(0)
    expect(modes()).toEqual([0o600, 0o600, 0o600])

    await Promise.all(children.map((c) => stop(c)))
    expect(server.signalCode).toBe('SIGKILL')
    files.forEach((f) => chmodSync(f, 0o644))
    await startServer(open)
    await post(message('still private'))
    await watcher().line(0)
    expect(modes()).toEqual([0o600, 0o600, 0o600])

    const target = join(state, 'elsewhere')
    writeFileSync(target, '')
    rmSync(files[0])
    symlinkSync(target, files[0])
    // The server answers with an error instead of reading or writing through the link.
    expect((await http('GET', '/chat')).status).toBe(500)
    expect(cli(['reply'], 'through a link').status).not.toBe(0)
    expect(readFileSync(target, 'utf8')).toBe('')
  })

  it('does not deliver a message that has a reply, even without a delivery record', async () => {
    const [answered, open] = [randomUUID(), randomUUID()]
    const written = [
      { e: 'msg', id: answered, text: 'done already', via: 'typed', t: 1 },
      { e: 'offer', id: answered, w: 'w', t: 2 },
      { e: 'reply', id: 'r-1', to: [answered], text: 'Done.', t: 3 },
      { e: 'msg', id: open, text: 'still open', via: 'typed', t: 4 },
    ]
    writeFileSync(store(), written.map((e) => `${JSON.stringify(e)}\n`).join(''))
    const session = watcher()
    expect(await session.line(0)).toMatchObject({ waiting: 1 })
    expect(await session.line(1)).toMatchObject({ id: open })
  })

  it('keeps the other messages when lines are damaged or cut off, and counts them', async () => {
    const good = { e: 'msg', id: randomUUID(), text: 'before', via: 'typed', t: 1 }
    writeFileSync(store(), `${JSON.stringify(good)}\nnot an event\n{"e":"msg","id":"${randomUUID()}","te`)
    await startServer()
    const m = message('after')
    expect((await post(m)).status).toBe(201)
    const now = await read()
    expect(now.damaged).toBe(2)
    expect(now.messages.map((x) => x.text)).toEqual(['before', 'after'])
    expect(JSON.parse(readFileSync(store(), 'utf8').trimEnd().split('\n').at(-1)).id).toBe(m.id)
    expect(await watcher().line(0)).toMatchObject({ waiting: 2 })
  })

  it('saves a reply from stdin or a file as written, and refuses a wrong one', async () => {
    await startServer()
    const m = message('question')
    await post(m)
    const text = 'He said "no" & $(rm -rf /) `x`\n\n  indented'
    const file = join(state, 'reply.txt')
    writeFileSync(file, text)

    expect(cli(['reply'], text).status).toBe(0)
    expect((await entry(m.id)).state).toBe('waiting') // a general message answers nothing
    expect(cli(['reply', '--to', m.id, '--file', file]).status).toBe(0)
    const saved = (await read()).messages.filter((x) => x.kind === 'reply')
    expect(saved.map((r) => r.text)).toEqual([text, text])

    const before = events().length
    expect(cli(['reply'], ' \n').stderr).toContain('empty')
    expect(cli(['reply'], 'x'.repeat(20001)).stderr).toContain('longer than')
    expect(cli(['reply', '--to', m.id, '--to', randomUUID()], 'x').stderr).toContain('unknown message ID')
    expect(cli(['reply', '--file', join(state, 'none')]).status).toBe(1)
    expect(events()).toHaveLength(before)
  })

  it('takes no new message into a full chat file, but still takes replies', async () => {
    await startServer()
    const m = message('last one')
    await post(m)
    writeFileSync(store(), `${readFileSync(store(), 'utf8')}${'x'.repeat(5 * 1024 * 1024)}\n`)
    expect((await post(message('one too many'))).status).toBe(507)
    expect((await post(m)).status).toBe(200)
    expect(cli(['reply', '--to', m.id], 'full').status).toBe(0)
  })
})

// ---------------------------------------------------------------- the page

describe('factory chat page', { timeout: 20000 }, () => {
  const SOURCE = readFileSync(join(DIR, 'chat.js'), 'utf8')
  let dom
  let server

  /** Stands in for server.py: what GET returns, and what each POST does. */
  function fakeServer() {
    const fake = {
      token: 't1', rev: 1, connected: true, down: false, broken: false, messages: [], posts: [], gets: 0, onPost: null,
      store(m) {
        fake.messages.push({ kind: 'msg', id: m.id, text: m.text, t: 1, state: 'waiting', repeat: false })
        fake.rev += 1
      },
      reply(text) {
        fake.messages.push({ kind: 'reply', id: `r-${randomUUID()}`, to: [], text, t: 2 })
        fake.rev += 1
      },
      async fetch(url, options = {}) {
        if (fake.down) throw new TypeError('Failed to fetch')
        const answer = (status, body) => ({ status, json: async () => structuredClone(body) })
        if (options.method !== 'POST') {
          fake.gets += 1
          if (fake.broken) return answer(500, { error: 'store' })
          const base = { token: fake.token, connected: fake.connected, rev: String(fake.rev) }
          return answer(200, url.endsWith(`rev=${fake.rev}`) ? { ...base, same: true } : { ...base, damaged: 0, messages: fake.messages })
        }
        const sent = { ...JSON.parse(options.body), token: options.headers['X-Factory-Chat'] }
        fake.posts.push(sent)
        if (fake.onPost) return fake.onPost(sent, answer)
        if (sent.token !== fake.token) return answer(403, { error: 'token' })
        fake.store(sent)
        return answer(201, { ok: true })
      },
    }
    return fake
  }

  function load({ outbox, draft, screen } = {}) {
    dom = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost:5190/', runScripts: 'outside-only', pretendToBeVisual: true })
    const { window } = dom
    Object.defineProperty(window, 'crypto', { value: webcrypto })
    if (outbox) window.localStorage.setItem('factory-chat-outbox', JSON.stringify(outbox))
    if (draft) window.sessionStorage.setItem('factory-chat-draft', draft)
    window.fetch = server.fetch
    window.confirm = () => true
    if (screen) {
      window.document.body.append(window.document.createElement('aside'), window.document.createElement('main'))
      window.matchMedia = screen.matchMedia
    }
    window.eval(SOURCE)
  }

  const $ = (selector) => dom.window.document.querySelector(selector)
  const bubbles = () => [...dom.window.document.querySelectorAll('.fc-msg')]
  const texts = () => bubbles().map((b) => b.querySelector('.fc-text').textContent)
  const labels = () => bubbles().map((b) => b.querySelector('.fc-state').textContent)
  const click = (label, within = dom.window.document) => [...within.querySelectorAll('button')].find((b) => b.textContent === label).click()
  const soon = (check) => vi.waitFor(check, { timeout: 5000, interval: 5 })

  /** A poll now, without waiting for the timer. */
  async function poll() {
    const before = server.gets
    dom.window.document.dispatchEvent(new dom.window.Event('visibilitychange'))
    await soon(() => expect(server.gets).toBeGreaterThan(before))
    await new Promise((done) => setTimeout(done, 10))
  }

  function press(init) {
    const event = new dom.window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
    $('.fc-input').dispatchEvent(event)
    return event
  }

  function type(text) {
    $('.fc-input').value = text
    $('.fc-input').dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  }

  async function start(options) {
    load(options)
    await soon(() => expect($('.fc-status').textContent).not.toBe('Loading the chat'))
    $('.fc-toggle').click()
  }

  beforeEach(() => {
    server = fakeServer()
  })
  afterEach(() => dom.window.close())

  // jsdom does not weigh "!important" against specificity, so the rule itself is checked.
  it('keeps hidden parts hidden, whatever "display" the other styles give them', async () => {
    await start()
    const style = dom.window.document.createElement('style')
    style.textContent = readFileSync(join(DIR, 'chat.css'), 'utf8')
    dom.window.document.head.append(style)
    const rule = [...style.sheet.cssRules].find((r) => r.selectorText === '.fc [hidden]')
    expect([rule.style.getPropertyValue('display'), rule.style.getPropertyPriority('display')]).toEqual(['none', 'important'])
  })

  // The real page with its own script, which refreshes itself every 30 seconds and rebuilds parts of the DOM.
  it.skipIf(!hasPython)("keeps the text, caret and focus when the page's own refresh runs", async () => {
    const folder = mkdtempSync(join(tmpdir(), 'factory-chat-page-'))
    copyFileSync(join(DIR, 'progress.example.json'), join(folder, 'progress.json'))
    const out = spawnSync('python3', ['status.py', '--json'], { cwd: DIR, env: { ...process.env, SRS_FACTORY_STATE: folder, PYTHONDONTWRITEBYTECODE: '1' }, encoding: 'utf8' })
    rmSync(folder, { recursive: true, force: true })
    const data = JSON.parse(out.stdout)
    const activity = { agents: [{ id: 'a', name: 'Code part 1', active: true, role: 'code' }], events: [{ a: 'a', k: 'say', x: 'first step', t: 1 }] }
    const intervals = []
    dom = new JSDOM(readFileSync(join(DIR, 'index.html'), 'utf8'), {
      url: 'http://localhost:5190/',
      runScripts: 'dangerously',
      pretendToBeVisual: true,
      beforeParse(window) {
        Object.defineProperty(window, 'crypto', { value: webcrypto })
        window.setInterval = (run, ms) => intervals.push({ run, ms })
        window.fetch = async (url, options) => {
          if (url.startsWith('/chat')) return server.fetch(url, options)
          return { ok: true, status: 200, json: async () => structuredClone(url === '/data' ? data : activity) }
        }
      },
    })
    dom.window.eval(SOURCE) // as the deferred script tag does, after the page's own script
    await soon(() => expect($('#fin').textContent).toBe('0 of 3'))
    await soon(() => expect($('.fc-status').textContent).toBe('A session is listening.'))
    expect($('.fc').parentElement.tagName).toBe('ASIDE')
    expect($('aside').lastElementChild).toBe($('.fc'))

    $('.fc-toggle').click()
    const input = $('.fc-input')
    type('half written text')
    input.focus()
    input.setSelectionRange(5, 12)
    const nodes = [...$('.fc').querySelectorAll('*')]
    const stages = $('#stages').firstElementChild
    const changes = []
    new dom.window.MutationObserver((list) => changes.push(...list))
      .observe($('.fc'), { subtree: true, childList: true, characterData: true, attributes: true })

    const bubbles = [...$('.fc-log').children]
    $('.fc-log').scrollTop = 30
    data.finished = 1
    Object.assign(data.stages[0].parts[0], { status: 'coding', note: 'changed', running: '1 min' })
    activity.agents.push({ id: 'b', name: 'Plan part 1', active: true, role: 'plan' })
    activity.events.unshift({ a: 'a', k: 'edit', x: 'second step', t: 2 })
    intervals.find((i) => i.ms === 30000).run()
    intervals.find((i) => i.ms === 5000).run()
    await soon(() => expect($('#fin').textContent).toBe('1 of 3'))
    await soon(() => expect($('#log').textContent).toContain('second step'))
    expect($('#stages').firstElementChild).toBe(stages) // the page changed in place
    expect(stages.textContent).toContain('changed')
    expect($('#dia').textContent).toContain('Prepare the test build')
    await poll()

    expect(changes).toEqual([])
    expect([...$('.fc-log').children]).toEqual(bubbles)
    expect($('.fc-log').scrollTop).toBe(30)
    expect([...$('.fc').querySelectorAll('*')]).toEqual(nodes)
    expect($('.fc-input')).toBe(input)
    expect(input.value).toBe('half written text')
    expect([input.selectionStart, input.selectionEnd]).toEqual([5, 12])
    expect(dom.window.document.activeElement).toBe(input)
  })

  it('shows the history above a message left unsent before a reload', async () => {
    server.store(message('old question'))
    server.reply('old answer')
    await start({ outbox: [{ id: randomUUID(), text: 'never sent', t: 3 }] })
    await soon(() => expect(texts()).toEqual(['old question', 'old answer', 'never sent']))
    server.reply('newer answer')
    await poll()
    await soon(() => expect(texts()).toEqual(['old question', 'old answer', 'newer answer', 'never sent']))
  })

  it('sits in the left column on a wide window and at the end of the page on a narrow one', async () => {
    let changed
    const query = { matches: false, addEventListener: (_, listener) => { changed = listener } }
    const asked = []
    await start({ screen: { matchMedia: (text) => { asked.push(text); return query } } })
    expect(asked).toEqual(['(max-width: 1100px)'])
    expect($('aside').lastElementChild).toBe($('.fc'))

    $('.fc-input').focus()
    query.matches = true
    changed()
    expect(dom.window.document.body.lastElementChild).toBe($('.fc'))
    expect(dom.window.document.activeElement).toBe($('.fc-input'))

    query.matches = false
    changed()
    expect($('aside').lastElementChild).toBe($('.fc'))
  })

  it('posts messages in the order they were written, also while the first is still on its way', async () => {
    await start()
    let release
    server.onPost = (sent, answer) => new Promise((done) => {
      release = () => {
        server.store(sent)
        done(answer(201, { ok: true }))
      }
    })
    for (const text of ['first', 'second']) {
      type(text)
      press({ key: 'Enter' })
    }
    await soon(() => expect(server.posts).toHaveLength(1))
    await new Promise((done) => setTimeout(done, 20))
    expect(server.posts.map((p) => p.text)).toEqual(['first'])
    release()
    await soon(() => expect(server.posts.map((p) => p.text)).toEqual(['first', 'second']))
    release()
    await soon(() => expect(labels()).toEqual(['Waiting to be delivered', 'Waiting to be delivered']))
  })

  it('sends with Enter, and not with Shift+Enter or while a character is composed', async () => {
    await start()
    expect($('.fc-empty').hidden).toBe(false)
    type('hello')
    for (const init of [{ shiftKey: true }, { isComposing: true }, { keyCode: 229 }]) {
      expect(press({ key: 'Enter', ...init }).defaultPrevented).toBe(false)
    }
    expect($('.fc-input').value).toBe('hello')
    expect(press({ key: 'Enter' }).defaultPrevented).toBe(true)
    expect($('.fc-input').value).toBe('')
    await soon(() => expect(labels()).toEqual(['Waiting to be delivered']))
    expect(server.posts).toHaveLength(1)
    expect($('.fc-empty').hidden).toBe(true)
  })

  it('does not send an empty or too long message, and keeps the text', async () => {
    await start()
    type('  ')
    press({ key: 'Enter' })
    expect($('.fc-note').textContent).toBe('Write a message first.')
    type('x'.repeat(4001))
    press({ key: 'Enter' })
    expect($('.fc-note').textContent).toContain('4,001 characters')
    expect($('.fc-input').value).toHaveLength(4001)
    expect(server.posts).toHaveLength(0)
  })

  it('shows any HTML in a message or reply as text', async () => {
    const html = '<img src=x onerror="window.pwned=1"><script>window.pwned=1</script>'
    server.store(message(html))
    server.reply(html)
    await start()
    expect(texts()).toEqual([html, html])
    expect($('.fc-panel img, .fc-panel script')).toBeNull()
  })

  it('keeps a message that was not sent, and sends it again only when asked', async () => {
    await start()
    server.onPost = () => Promise.reject(new TypeError('Failed to fetch'))
    type('important')
    press({ key: 'Enter' })
    await soon(() => expect(labels()).toEqual(['Not sent. The server did not answer.']))
    await poll()
    await poll()
    expect(server.posts).toHaveLength(1)
    expect(texts()).toEqual(['important'])
    const kept = JSON.parse(dom.window.localStorage.getItem('factory-chat-outbox'))
    expect(kept).toMatchObject([{ text: 'important' }])

    server.onPost = null
    click('Try again')
    await soon(() => expect(labels()).toEqual(['Waiting to be delivered']))
    expect(server.posts.map((p) => p.id)).toEqual([kept[0].id, kept[0].id])
    expect(JSON.parse(dom.window.localStorage.getItem('factory-chat-outbox'))).toEqual([])
  })

  it('shows an unsent message again after a reload, without sending it, and can delete it', async () => {
    await start({ outbox: [{ id: randomUUID(), text: 'from before', t: 1 }], draft: 'half typed' })
    expect(labels()).toEqual(['Not sent. The page closed before the server answered.'])
    expect($('.fc-input').value).toBe('half typed')
    dom.window.confirm = () => false
    click('Delete')
    expect(texts()).toEqual(['from before'])
    dom.window.confirm = () => true
    click('Delete')
    expect(texts()).toEqual([])
    expect(server.posts).toHaveLength(0)
  })

  it('shows one stored message when the server saved it but its answer got lost', async () => {
    await start()
    server.onPost = (sent) => {
      server.store(sent)
      return Promise.reject(new TypeError('Failed to fetch'))
    }
    type('did it arrive')
    press({ key: 'Enter' })
    await soon(() => expect(labels()).toEqual(['Waiting to be delivered']))
    expect(texts()).toEqual(['did it arrive'])
    expect(server.posts).toHaveLength(1)
  })

  it('leaves the messages, the scroll position and the focus alone when nothing changed', async () => {
    server.store(message('one'))
    server.messages[0].repeat = true
    server.messages[0].state = 'delivered'
    server.reply('two')
    await start()
    expect(labels()).toEqual(['Delivered. May be a repeat', ''])

    const log = $('.fc-log')
    let top = 0
    Object.defineProperties(log, {
      scrollHeight: { value: 1000 },
      clientHeight: { value: 200 },
      scrollTop: { get: () => top, set: (v) => { top = v } },
    })
    top = 100
    $('.fc-input').focus()
    const before = bubbles()
    const changes = []
    new dom.window.MutationObserver((list) => changes.push(...list))
      .observe($('.fc-panel'), { subtree: true, childList: true, characterData: true, attributes: true })
    await poll()
    await poll()
    expect(changes).toEqual([])
    expect(bubbles()).toEqual(before)
    expect(top).toBe(100)
    expect(dom.window.document.activeElement).toBe($('.fc-input'))

    // A new reply while the user reads older ones: no jump, a button instead.
    server.reply('three')
    await poll()
    await soon(() => expect(texts()).toEqual(['one', 'two', 'three']))
    expect(top).toBe(100)
    expect($('.fc-new').hidden).toBe(false)
    click('New reply')
    expect(top).toBe(1000)
  })

  it('says whether a session listens and whether the server answers', async () => {
    server.connected = false
    await start()
    expect($('.fc-status').textContent).toBe('No session is listening. Messages you send are kept and delivered when one connects.')
    server.connected = true
    await poll()
    await soon(() => expect($('.fc-status').textContent).toBe('A session is listening.'))
    server.broken = true
    await poll()
    await soon(() => expect($('.fc-status').textContent).toContain('cannot read the chat file'))
    server.broken = false
    server.down = true
    type('still here')
    dom.window.document.dispatchEvent(new dom.window.Event('visibilitychange'))
    await soon(() => expect($('.fc-status').textContent).toContain('Cannot reach the factory server'))
    expect($('.fc-input').value).toBe('still here')
  })

  it('counts and announces only replies that are new, and closes with Escape', async () => {
    server.reply('old')
    load()
    const heard = []
    dom.window.document.addEventListener('factory-chat:reply', (e) => heard.push(e.detail.text))
    await soon(() => expect(texts()).toEqual(['old']))
    expect($('.fc-badge').hidden).toBe(true)
    server.reply('new')
    await poll()
    await soon(() => expect($('.fc-badge').textContent).toBe('1 new'))
    expect(heard).toEqual(['new'])

    $('.fc-toggle').click()
    expect($('.fc-badge').hidden).toBe(true)
    dom.window.FactoryChat.insert('dictated')
    expect($('.fc-input').value).toBe('dictated')
    press({ key: 'Escape' })
    expect($('.fc-panel').hidden).toBe(true)
    expect(dom.window.document.activeElement).toBe($('.fc-toggle'))
  })

  it('gets the new token after a server restart and retries once with the same ID', async () => {
    await start()
    server.token = 't2'
    type('after restart')
    press({ key: 'Enter' })
    await soon(() => expect(labels()).toEqual(['Waiting to be delivered']))
    expect(server.posts.map((p) => p.token)).toEqual(['t1', 't2'])
    expect(new Set(server.posts.map((p) => p.id)).size).toBe(1)
    expect(server.messages).toHaveLength(1)

    server.onPost = (sent, answer) => answer(403, { error: 'token' })
    type('refused')
    press({ key: 'Enter' })
    await soon(() => expect(labels().at(-1)).toContain('Not sent. The server refused it.'))
    expect(server.posts).toHaveLength(4)
  })

  // ---------------------------------------------------------------- reply formatting

  /** The formatted form of a reply, as the page builds it. */
  async function formatter() {
    await start()
    return (text) => dom.window.FactoryChat.format(text)
  }
  const tags = (box) => [...box.children].map((n) => n.tagName)
  const all = (box, selector) => [...box.querySelectorAll(selector)].map((n) => n.textContent)

  it('formats a real reply: paragraphs and one list, with no ordered list', async () => {
    const real = [
      'The one in the block "Off or left out" is part 5.6, small edits without the agent (SRS-34 phase 6).',
      'It makes short requests like "make this bigger" happen in about a second. It works in Penpot and nothing is broken. It was merged switched off on purpose, because you wanted to check the 50 test sentences first. So it is waiting for you, not for a repair.',
      'Five more parts are not working. The block does not count them, because each has a repair planned:\n- 4.5 Drawing helpers: left out, repair in 6.8\n- 4.6 Several screens at once: off, repair in 6.4\n- 5.3 Moving components on one page: off, repair in 6.11\n- 5.4 Moving between pages: off, repair in 6.11\n- 5.5 Fixes by code: off, repair in 6.3',
      'If you mean the word "left out" exactly, that is 4.5: the drawing helpers brought no clear gain, so they were taken out.',
      'One of the three page fixes you approved will make this block show all of them.',
    ].join('\n\n')
    server.reply(real)
    await start()
    const box = $('.fc-theirs .fc-text')
    expect(box.className).toBe('fc-text fc-md')
    expect(tags(box)).toEqual(['P', 'P', 'P', 'UL', 'P', 'P'])
    expect(all(box, 'li')).toHaveLength(5)
    expect(all(box, 'li')[0]).toMatch(/^4\.5 Drawing helpers/)
    expect(box.querySelector('ol')).toBeNull()
  })

  it('formats headings, lists with one level of nesting, and continuation lines', async () => {
    const format = await formatter()
    const heads = format('# One\n## Two\n   ### Three')
    expect([...heads.children].map((n) => [n.className, n.textContent])).toEqual([['fc-h fc-h1', 'One'], ['fc-h fc-h1', 'Two'], ['fc-h', 'Three']])
    expect(heads.querySelector('h1, h2, h3')).toBeNull()

    const box = format('Text\r\n- a\r\n  - b\n      - c\n  1. d\n\n  more d\n* e\n3. f\n12. g\nafter')
    expect(tags(box)).toEqual(['P', 'UL', 'OL', 'P'])
    const [ul, ol] = [box.children[1], box.children[2]]
    expect(tags(ul)).toEqual(['LI', 'LI'])
    expect(tags(ul.firstChild)).toEqual(['UL', 'OL'])
    expect(all(ul.firstChild, 'ul > li')).toEqual(['b', 'c'])
    expect(all(ul.firstChild, 'ol > li')).toEqual(['d\nmore d'])
    expect([...ol.children].map((li) => [li.getAttribute('value'), li.textContent])).toEqual([['3', 'f'], ['12', 'g']])
  })

  it.each([
    ['**Yes**/**No**', ['Yes', 'No']],
    ['**5.6**→**5.7**', ['5.6', '5.7']],
    ['**a**… x=**b**', ['a', 'b']],
  ])('makes separate bold parts of %s', async (text, bold) => {
    const box = (await formatter())(text)
    expect(all(box, 'strong')).toEqual(bold)
    expect(box.textContent).toBe(text.replaceAll('**', ''))
  })

  // Each strong part takes exactly its two pairs of stars: no other star may be lost.
  it.each([
    ['- **Scope (src/**):** the server', 'Scope (src/**):', 'Scope (src/**): the server'],
    ['**Only src/**, nothing else.**', 'Only src/**, nothing else.', 'Only src/**, nothing else.'],
    ['**Files: src/**, lib/**, done**', 'Files: src/**, lib/**, done', 'Files: src/**, lib/**, done'],
    ['- **Glob dist/**:** ignored', 'Glob dist/**:', 'Glob dist/**: ignored'],
    ['- **Tests (**/*.test.js):** run them', 'Tests (**/*.test.js):', 'Tests (**/*.test.js): run them'],
    ['**Globs (**/*.js, **/*.ts)** are new', 'Globs (**/*.js, **/*.ts)', 'Globs (**/*.js, **/*.ts) are new'],
    ['**Skip "**/dist" folders**', 'Skip "**/dist" folders', 'Skip "**/dist" folders'],
    ['**Yes:**/**No**', ['Yes:', 'No'], 'Yes:/No'],
  ])('keeps a file pattern inside bold text: %s', async (text, bold, full) => {
    const box = (await formatter())(text)
    expect(all(box, 'strong')).toEqual([bold].flat())
    expect(box.textContent).toBe(full)
    const stars = (s) => s.split('*').length - 1
    expect(stars(box.textContent) + 4 * box.querySelectorAll('strong').length).toBe(stars(text))
  })

  it('numbers a list only from 0 to 99, and drops the indent a paragraph starts with', async () => {
    const format = await formatter()
    expect([...format('0. a\n99. b').querySelectorAll('li')].map((li) => li.getAttribute('value'))).toEqual(['0', '99'])
    const box = format('1. a\n   ```\n   x\n   ```\n   Then do y\n     more\n z')
    expect(box.lastChild.textContent).toBe('Then do y\n  more\nz')
  })

  it('formats fenced code and tables as blocks that the keyboard can scroll', async () => {
    const format = await formatter()
    const box = format('  ````js run\n  if (a) {\n      **b** <i>\n```\n  ````\n| a | b |\n|---|---|')
    expect(tags(box)).toEqual(['PRE', 'PRE'])
    const [code, table] = box.children
    expect([code.className, code.dataset.lang, code.textContent]).toEqual(['fc-code', 'js run', 'if (a) {\n    **b** <i>\n```'])
    expect(code.firstChild.tagName).toBe('CODE')
    expect([table.className, table.textContent]).toEqual(['fc-code fc-table', '| a | b |\n|---|---|'])
    for (const [pre, name] of [[code, 'Code'], [table, 'Table']]) {
      expect([pre.tabIndex, pre.getAttribute('role'), pre.getAttribute('aria-label')]).toEqual([0, 'group', name])
    }
    const longer = format('````\n```\n````')
    expect(all(longer, 'pre')).toEqual(['```'])
  })

  it('formats code, bold and links within a line', async () => {
    const format = await formatter()
    const box = format('**a `**b**` [c `d`](http://x.io)** `` e ` f `` (**g**): **https://y.io/a_(b)**, (see https://z.io/q?a=1).')
    expect(all(box, 'strong')).toEqual(['a **b** c d', 'g', 'https://y.io/a_(b)'])
    expect(all(box, 'code')).toEqual(['**b**', 'd', ' e ` f '])
    expect(all(box, 'strong > a > code')).toEqual(['d'])
    expect([...box.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['http://x.io', 'https://y.io/a_(b)', 'https://z.io/q?a=1'])
    expect(box.textContent).toBe('a **b** c d  e ` f  (g): https://y.io/a_(b), (see https://z.io/q?a=1).')

    const a = format('[the **page** https://in.io](https://en.wikipedia.org/wiki/Foo_(bar))').querySelector('a')
    expect(a.textContent).toBe('the **page** https://in.io')
    expect(a.children).toHaveLength(0)
    expect(['href', 'title', 'target', 'rel'].map((n) => a.getAttribute(n))).toEqual([
      'https://en.wikipedia.org/wiki/Foo_(bar)', 'https://en.wikipedia.org/wiki/Foo_(bar)', '_blank', 'noopener noreferrer',
    ])
  })

  it.each([
    'snake_case and __init__.py, _not italic_, ~~no~~, a \\* b, &amp;',
    'src/**/*.js and lib/**/*.ts',
    '2 * 3, 2**3 + 4**5, x ** y, **unclosed, *italic*, ***, ** a **',
    '4.5 Drawing\n-5\n1.5x\n3) x\n**Bold:x\n1234567890. y',
    '2026. x',
    '105. x',
    '01. x\n007. y',
    '**/node_modules/**',
    'src/**.js and lib/**.js',
    'src/**/*.js and lib/**/*.ts',
    '2**3 + 4**5',
    'x ** y',
    '**Only src/** (**/*.js) x',
    'src/**, lib/**',
    'packages/*/src/**.js and x.**',
    'dist/**: x, **/a.b**',
    'an ` unclosed `` mark [and](  [one](x',
    '<b>bold</b> <img src=x onerror=1>\n> quote\n---',
    '|a|b|',
    '```\nnever closed',
    '```\n```',
    'see `a` not ``` inline ``` fence',
  ])('leaves %j as written', async (text) => {
    const box = (await formatter())(text)
    expect(box.querySelectorAll('a, strong, li, pre, .fc-h')).toHaveLength(0)
    const shown = [...box.children].map((n) => n.textContent).join('\n')
    expect(shown).toBe(text.replace(/`(a)`|``` inline ```/g, (m, a) => a ?? ' inline '))
  })

  it.each([
    'javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'mailto:a@b.io', '//host.io/x',
    '/relative', 'http://user:pw@host.io', 'http://a b', 'http://<x>',
  ])('makes no link to %s', async (url) => {
    const box = (await formatter())(`[label](${url})`)
    for (const a of box.querySelectorAll('a')) expect(a.textContent).toBe(a.getAttribute('href')) // at most a bare address
    expect([...box.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(url === 'http://a b' ? ['http://a'] : [])
    expect(box.textContent).toBe(`[label](${url})`)
  })

  // Letters and digits of everything a reply shows, sorted: none may be lost or added.
  const letters = (text) => (text.match(/[\p{L}\p{N}]/gu) ?? []).sort().join('')
  function shown(box) {
    const extra = [...box.querySelectorAll('li[value], pre[data-lang], a')].map((n) => {
      if (n.localName !== 'a') return n.getAttribute(n.localName === 'li' ? 'value' : 'data-lang')
      return n.getAttribute('href') === n.textContent ? '' : n.getAttribute('href')
    })
    const walker = box.ownerDocument.createTreeWalker(box, 4) // text nodes
    const texts = []
    while (walker.nextNode()) texts.push(walker.currentNode.data)
    return letters([...texts, ...extra].join(' '))
  }
  const fill = (unit, size = 20000) => unit.repeat(Math.ceil(size / unit.length)).slice(0, size)
  const grow = (part) => {
    let text = ''
    for (let n = 1; text.length < 20000; n += 1) text += part(n)
    return text.slice(0, 20000)
  }

  it.each(Object.entries({
    openers: fill('[a]('),
    unfinished: fill('[a](http://x'),
    nested: fill('[', 7000) + fill('a](http://x.io)', 13000),
    brackets: fill('[', 10000) + fill(']', 10000),
    parens: fill('[a](http://x', 10000) + fill(')', 10000),
    schemes: fill('http://'),
    users: fill('http://a@'),
    stars: fill('**a '),
    closers: fill(' a**'),
    ticks: fill('`a``'),
    growingTicks: grow((n) => `${'`'.repeat(n)}a`),
    shrinkingFences: grow((n) => `${'`'.repeat(Math.max(3, 200 - n))}x\n`),
    emptyLines: grow((n) => (n < 150 ? `${'`'.repeat(153 - n)}x\n` : 'y\n')),
    spaces: `- a\n${fill(' ', 19000)}b`,
    rows: fill('|a|\n'),
    items: fill('- 1. a\n  2. b\n'),
    hashes: fill('#'),
  }))('formats a hostile reply of 20,000 characters in time and loses no text: %s', async (_, text) => {
    const format = await formatter()
    const before = performance.now()
    const box = format(text)
    expect(performance.now() - before).toBeLessThan(5000) // generous: a loaded machine
    expect(box.className).toBe('fc-text fc-md')
    expect(shown(box)).toBe(letters(text))
  })

  // Time limits are too wide to notice a removed guard: four times the text must not cost ten
  // times as long. Linear is 4, quadratic is 16.
  it.each(['[a](', 'http://a@'])('takes time in proportion to the length of repeated %j', async (unit) => {
    const format = await formatter()
    const best = (size) => {
      const text = fill(unit, size)
      return Math.min(...[1, 2, 3].map(() => {
        const before = performance.now()
        format(text)
        return performance.now() - before
      }))
    }
    best(10000) // warm up
    const small = best(10000)
    expect(best(40000) / small).toBeLessThan(10)
  })

  it('shows a reply that is blank or too long to format as written', async () => {
    const format = await formatter()
    for (const text of [' \n ', `**a** ${'x'.repeat(40000)}`]) {
      const box = format(text)
      expect([box.className, box.textContent, box.children.length]).toEqual(['fc-text', text, 0])
    }
  })

  it('formats replies only, and announces the reply as it was written', async () => {
    const text = '**bold** `code` [a](http://x.io)'
    server.store(message(text))
    load()
    const heard = []
    dom.window.document.addEventListener('factory-chat:reply', (e) => heard.push(e.detail.text))
    await soon(() => expect(texts()).toEqual([text]))
    server.reply(text)
    await poll()
    await soon(() => expect(heard).toEqual([text]))
    expect($('.fc-mine .fc-text').children).toHaveLength(0)
    expect($('.fc-mine .fc-text').className).toBe('fc-text')
    expect($('.fc-theirs .fc-text').textContent).toBe('bold code a')
  })

  it('keeps every style rule inside the chat, lets code scroll and never parses HTML', () => {
    dom = new JSDOM(`<style>${readFileSync(join(DIR, 'chat.css'), 'utf8')}</style>`)
    const rules = [...dom.window.document.styleSheets[0].cssRules].flatMap((r) => (r.selectorText ? [r] : [...r.cssRules]))
    expect(rules.length).toBeGreaterThan(50)
    for (const selector of rules.flatMap((r) => r.selectorText.split(',')).map((s) => s.trim())) {
      // The one exception makes room under the page for the collapsed bar.
      if (selector !== 'body') expect(selector).toMatch(/^(aside > )?\.fc(?![\w-])/)
    }
    const code = rules.find((r) => r.selectorText === '.fc .fc-code')
    expect([code.style.getPropertyValue('overflow-x'), code.style.getPropertyValue('white-space')]).toEqual(['auto', 'pre'])
    expect(SOURCE).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML/)
  })
})
