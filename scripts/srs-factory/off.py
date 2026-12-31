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
    keys = ('id', 'name', 'status', 'note', 'pr')
    return [{**texts.get(p['id'], {}), **{k: p.get(k) for k in keys}} for p in found if p['status'] in statuses]


def collect():
    return parts(read('off.json'), 'switched-off', 'left-out')


def finished():
    d = read('done.json')
    return {'repo': d.get('repo'), 'groups': d.get('groups', []), 'parts': parts(d.get('parts', {}), 'merged', 'done')}


def picture(name):
    """The bytes of a picture that done.json or off.json names. Any other file is refused."""
    texts = [*read('off.json').values(), *read('done.json').get('parts', {}).values()]
    named = {p.get(k) for r in texts for p in r.get('pictures', []) for k in ('image', 'before', 'after')}
    path = os.path.realpath(os.path.join(SHOTS, name))
    if name not in named or not name.endswith('.png') or not path.startswith(os.path.realpath(SHOTS) + os.sep):
        raise FileNotFoundError(name)
    with open(path, 'rb') as f:
        return f.read()
