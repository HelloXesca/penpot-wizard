"""The texts and pictures behind the pages "Finished" and "Off or left out". They come from done.json and off.json in
the state folder, by part number."""
import json, os
from paths import POSTS, PROGRESS, STATE

SHOTS = os.path.join(STATE, 'shots')
TYPES = {'.png': 'image/png', '.mp4': 'video/mp4'}
DONE, OFF = ('merged', 'done'), ('switched-off', 'left-out')
# Switched on in develop although faults are known: finished, neither successful nor off, until the release decision.
ON = 'on-with-faults'
# Small repairs have no limit.
BIG_LIMIT = 3


def read(name):
    try:
        with open(os.path.join(STATE, name), encoding='utf-8') as f:
            return json.load(f)
    except FileNotFoundError:
        return {}


def every():
    with open(PROGRESS, encoding='utf-8') as f:
        return json.load(f)['parts']


def repairs(p):
    """The small and big repairs of a part, and how many counted repairs have no kind (None if nobody counted)."""
    small, big = (p[k] if isinstance(p.get(k), int) and p[k] > 0 else 0 for k in ('small', 'big'))
    rounds = p.get('rounds')
    return small, big, None if rounds is None else max(0, rounds - small - big)


def spikes(found):
    """The ids of the spike parts: marked as one, or named by another part."""
    return {p['id'] for p in found if p.get('is_spike')} | {p['spike'] for p in found if p.get('spike')}


def problem(p, found):
    """The ids of the parts of one problem: all that repair links connect to this one, in either direction."""
    links = {x['id']: set() for x in found}
    for x in found:
        if x.get('repair') in links:
            links[x['id']].add(x['repair'])
            links[x['repair']].add(x['id'])
    seen, todo = {p['id']}, [p['id']]
    while todo:
        new = links.get(todo.pop(), set()) - seen
        seen |= new
        todo += new
    return seen


def had_spike(p, found):
    """Whether the problem of this part has its spike already: one problem gets only one."""
    ids, known = problem(p, found), {x['id'] for x in found}
    return p['id'] in spikes(found) or any(x['id'] in ids and x.get('spike') in known for x in found)


def no_spike(found):
    """The parts that are not working and have no spike. A spike that is off needs none."""
    by, spike = {p['id']: p for p in found}, spikes(found)
    return [p['id'] for p in found
            if result(p, by) is not None and not result(p, by)['ok'] and by.get(p.get('spike')) is None and p['id'] not in spike]


def parts(texts, *statuses):
    """Every part with one of these statuses, also when nobody has written a text for it yet."""
    found = every()
    keys = ('id', 'name', 'status', 'note', 'pr', 'repair', 'spike')
    return [{**texts.get(p['id'], {}), **{k: p.get(k) for k in keys}} for p in found if p['status'] in statuses]


def collect():
    by = {p['id']: p for p in every()}
    return [{**p, 'result': result(by[p['id']], by)} for p in parts(read('off.json'), *OFF, ON)]


def finished():
    d = read('done.json')
    return {'repo': d.get('repo'), 'groups': d.get('groups', []), 'parts': parts(d.get('parts', {}), 'merged', 'done')}


def result(p, by):
    """How a finished part turned out, for the column "Result"; None while it is unfinished. A part that is off
    counts as successful once its repair part is, through any chain of repairs. `by` is every part by id."""
    if p['status'] in DONE:
        return {'ok': True, 'label': 'Successful', 'note': ''}
    if p['status'] == ON:
        return {'ok': True, 'label': 'On in develop, known faults', 'note': '', 'faults': True}
    if p['status'] not in OFF:
        return None
    seen, repair = {p['id']}, p.get('repair')
    r = by.get(repair)
    while r and r['status'] in OFF and r['id'] not in seen:
        seen.add(r['id'])
        r = by.get(r.get('repair'))
    if r and r['status'] in DONE:
        return {'ok': True, 'label': f"Repaired in {r['id']}", 'note': ''}
    if r and r['status'] == ON:
        note = f"Repair {r['id']} is on with known faults"
    elif r and r['status'] not in OFF:
        note = f"Repair in {r['id']}"
    else:
        note = f'Repair {repair} is not working either' if repair in by else ''
    return {'ok': False, 'label': 'Not working', 'note': note}


def missing():
    """The finished parts that nobody has described yet: no title in done.json, or in off.json for a part that is off or on with known faults."""
    texts = {**dict.fromkeys(DONE, read('done.json').get('parts', {})), **dict.fromkeys((*OFF, ON), read('off.json'))}
    with open(PROGRESS, encoding='utf-8') as f:
        found = json.load(f)['parts']
    return [p['id'] for p in found if p['status'] in texts and not texts[p['status']].get(p['id'], {}).get('title')]


def describe(part, status, text):
    """Saves the text of a finished part for its page. Raises ValueError if something is missing or wrong."""
    done = status in DONE
    if not done and status not in (*OFF, ON):
        raise ValueError(f'part {part} is not finished')
    if not isinstance(text, dict):
        raise ValueError('the text must be a JSON object')
    name = 'done.json' if done else 'off.json'
    every = read(name)
    for k in ('title', 'group', 'result') if done else ('title', 'why'):
        if not text.get(k):
            raise ValueError(f'"{k}" is missing')
    groups = [g['id'] for g in every.get('groups', [])]
    if done and text['group'] not in groups:
        raise ValueError(f'"group" must be one of: {", ".join(groups)}')
    for p in text.get('pictures', []):
        for k in ('image', 'before', 'after'):
            kinds = tuple(TYPES) if k == 'image' else ('.png',)
            if k in p and not (p[k].endswith(kinds) and os.path.isfile(os.path.join(SHOTS, p[k]))):
                raise ValueError(f'no {" or ".join(kinds)} file {p[k]} in shots/')
    (every.setdefault('parts', {}) if done else every)[part] = text
    path = os.path.join(STATE, name)
    with open(path + '.tmp', 'w', encoding='utf-8') as f:
        json.dump(every, f, indent=1, ensure_ascii=False)
    os.replace(path + '.tmp', path)


def picture(name):
    """The bytes of a picture or video that done.json or off.json names. Any other file is refused."""
    texts = [*read('off.json').values(), *read('done.json').get('parts', {}).values()]
    named = {p.get(k) for r in texts for p in r.get('pictures', []) for k in ('image', 'before', 'after')}
    path = os.path.realpath(os.path.join(SHOTS, name))
    if name not in named or not name.endswith(tuple(TYPES)) or not path.startswith(os.path.realpath(SHOTS) + os.sep):
        raise FileNotFoundError(name)
    with open(path, 'rb') as f:
        return f.read()


def posts():
    """The slugs of the changelog posts that exist: in index.json and with their own file."""
    try:
        with open(os.path.join(POSTS, 'index.json'), encoding='utf-8') as f:
            return {s for s in json.load(f) if os.path.isfile(os.path.join(POSTS, f'{s}.json'))}
    except (OSError, ValueError, TypeError):
        return set()


def unposted():
    """The finished parts without a changelog post that exists."""
    have = posts()
    return [p['id'] for p in every() if p['status'] in DONE and p.get('post') not in have]
