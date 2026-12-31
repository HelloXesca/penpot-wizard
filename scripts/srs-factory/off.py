"""The texts and pictures behind the pages "Finished" and "Off or left out". They come from done.json and off.json in
the state folder, by part number."""
import json, os
from paths import PROGRESS, STATE

SHOTS = os.path.join(STATE, 'shots')


def read(name):
    try:
        with open(os.path.join(STATE, name), encoding='utf-8') as f:
            return json.load(f)
    except FileNotFoundError:
        return {}


def parts(texts, *statuses):
    """Every part with one of these statuses, also when nobody has written a text for it yet."""
    with open(PROGRESS, encoding='utf-8') as f:
        found = json.load(f)['parts']
    keys = ('id', 'name', 'status', 'note', 'pr', 'repair')
    return [{**texts.get(p['id'], {}), **{k: p.get(k) for k in keys}} for p in found if p['status'] in statuses]


def collect():
    return parts(read('off.json'), 'switched-off', 'left-out')


def finished():
    d = read('done.json')
    return {'repo': d.get('repo'), 'groups': d.get('groups', []), 'parts': parts(d.get('parts', {}), 'merged', 'done')}


DONE, OFF = ('merged', 'done'), ('switched-off', 'left-out')


def missing():
    """The finished parts that nobody has described yet: no title in done.json, or in off.json for a part that is off."""
    texts = {**dict.fromkeys(DONE, read('done.json').get('parts', {})), **dict.fromkeys(OFF, read('off.json'))}
    with open(PROGRESS, encoding='utf-8') as f:
        found = json.load(f)['parts']
    return [p['id'] for p in found if p['status'] in texts and not texts[p['status']].get(p['id'], {}).get('title')]


def describe(part, status, text):
    """Saves the text of a finished part for its page. Raises ValueError if something is missing or wrong."""
    done = status in DONE
    if not done and status not in OFF:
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
            if k in p and not (p[k].endswith('.png') and os.path.isfile(os.path.join(SHOTS, p[k]))):
                raise ValueError(f'no PNG picture {p[k]} in shots/')
    (every.setdefault('parts', {}) if done else every)[part] = text
    path = os.path.join(STATE, name)
    with open(path + '.tmp', 'w', encoding='utf-8') as f:
        json.dump(every, f, indent=1, ensure_ascii=False)
    os.replace(path + '.tmp', path)


def picture(name):
    """The bytes of a picture that done.json or off.json names. Any other file is refused."""
    texts = [*read('off.json').values(), *read('done.json').get('parts', {}).values()]
    named = {p.get(k) for r in texts for p in r.get('pictures', []) for k in ('image', 'before', 'after')}
    path = os.path.realpath(os.path.join(SHOTS, name))
    if name not in named or not name.endswith('.png') or not path.startswith(os.path.realpath(SHOTS) + os.sep):
        raise FileNotFoundError(name)
    with open(path, 'rb') as f:
        return f.read()
