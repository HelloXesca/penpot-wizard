"""Why a part is switched off or left out. Texts and pictures come from off.json in the state folder, by part number."""
import json, os
from paths import PROGRESS, STATE

SHOTS = os.path.join(STATE, 'shots')


def reasons():
    try:
        with open(os.path.join(STATE, 'off.json'), encoding='utf-8') as f:
            return json.load(f)
    except FileNotFoundError:
        return {}


def collect():
    """Every part that is off or left out, also when nobody has written an explanation yet."""
    why = reasons()
    with open(PROGRESS, encoding='utf-8') as f:
        parts = json.load(f)['parts']
    keys = ('id', 'name', 'status', 'note', 'pr')
    return [{**why.get(p['id'], {}), **{k: p.get(k) for k in keys}} for p in parts if p['status'] in ('switched-off', 'left-out')]


def picture(name):
    """The bytes of a picture that off.json names. Any other file is refused."""
    named = {p.get(k) for r in reasons().values() for p in r.get('pictures', []) for k in ('image', 'before', 'after')}
    path = os.path.realpath(os.path.join(SHOTS, name))
    if name not in named or not name.endswith('.png') or not path.startswith(os.path.realpath(SHOTS) + os.sep):
        raise FileNotFoundError(name)
    with open(path, 'rb') as f:
        return f.read()
