// SRS-36 FR-1: the lock of a run in the Penpot file, and the design as FR-2.2 reads it. Ids, places and a hash: no
// name of a person, a file or a component is stored.
import { hashOf, parseLock } from '../utils/moveLock';
import { findShapeAnywhere, pageById, pp as penpotNow } from './api10/common';
import { withNaturalOrder } from './beautyTree';
import { cellOf, unitState } from './dsReads';
import { insideOf, layKey, layoutOf, sameInside } from './replaceKind';
import { DS_MOVE_KEY, DS_MOVE_REST_KEY, SKILLS_NAMESPACE } from './skillHandlers';

const get = (pp, key) => pp.currentFile.getSharedPluginData(SKILLS_NAMESPACE, key) || '';
const set = (pp, key, value) => pp.currentFile.setSharedPluginData(SKILLS_NAMESPACE, key, value);

const box = ({ x, y, width, height }) => [x, y, width, height];
const tracks = (shape) => (shape.grid ? [shape.grid.rows.length, shape.grid.columns.length] : null);
// FR-4.7: places are kept from the corner of the parent, so that a screen that moves changes none. The root has no corner
export const origin = (parent) => (parent?.parent ? [parent.x, parent.y] : [0, 0]);
export const off = (shape, parent = shape.parent) => {
  const [x, y] = origin(parent);
  return [shape.x - x, shape.y - y, shape.width, shape.height, shape.rotation ?? 0];
};
// where a parent stands on the page, and its size, rotation and flip
const frame = (p) => (p?.parent ? [...box(p), p.rotation ?? 0, +!!p.flipX, +!!p.flipY] : null);
/** The places of the children of a parent, as the lock keeps them. */
export const placesOf = (parent) => ({
  g: tracks(parent), f: frame(parent), l: layKey(parent), kids: Array.from(parent.children, (c) => [c.id, ...off(c, parent)]),
});
// the content of a component, as a number: no name and no word is kept (NFR-2)
const insideHash = (shape) => {
  const text = insideOf(shape);
  return text && hashOf({ name: text });
};
// a component in a board inside a screen: the screen's size, rotation and flip are kept too
export const outerOf = (screenId, parentId) => (screenId && screenId !== parentId
  ? { o: frame(findShapeAnywhere(screenId)?.shape) } : {});
// a group shrinks when a layer leaves it: 2 when a layout around it can then move more, else 1
const groupOf = (parent) => {
  if (parent.type !== 'group') return {};
  for (let p = parent.parent; p; p = p.parent) if (p.flex || p.grid) return { gr: 2 };
  return { gr: 1 };
};
// the root of a page is not found by getShapeById everywhere
const parentOn = (page, id) => (page.root.id === id ? page.root : page.getShapeById(id));

/** A copy of the component that is a child of this parent. */
export const isCopyIn = (shape, parentId, componentId) => !!shape && shape.parent?.id === parentId
  && !shape.isComponentMainInstance() && shape.component?.()?.id === componentId;

/** The lock with the places of the other layers, or null. */
export function readLock(pp = penpotNow()) {
  const lock = parseLock(get(pp, DS_MOVE_KEY));
  if (!lock) return null;
  try {
    const { run, ...rest } = JSON.parse(get(pp, DS_MOVE_REST_KEY));
    if (run === lock.run) return { ...lock, rest };
  } catch {
    // no places: the layers around the components are not compared
  }
  return lock;
}

export const writeRest = (pp, run, rest) => set(pp, DS_MOVE_REST_KEY, JSON.stringify({ run, ...rest }));

// two keys: the places are written only before each component, so that the write of each step stays small (NFR-1)
export function writeLock(pp, { rest = {}, ...lock }) {
  writeRest(pp, lock.run, rest);
  set(pp, DS_MOVE_KEY, JSON.stringify(lock));
}

export function clearLock(pp) {
  set(pp, DS_MOVE_KEY, '');
  set(pp, DS_MOVE_REST_KEY, '');
}

/** The state of one unit of the run, with `extra` such as the id of its copy. */
export function mark(pp, id, st, extra = {}) {
  const lock = id && parseLock(get(pp, DS_MOVE_KEY));
  const unit = lock?.units.find((u) => u.id === id);
  if (!unit) return;
  Object.assign(unit, { st }, extra);
  lock.at = Date.now();
  set(pp, DS_MOVE_KEY, JSON.stringify(lock));
}

/** FR-4.2: every approved unit and the children of its parent, read at rest before the first move. */
export function buildLock(pp, { run, ver, units }) {
  return withNaturalOrder(pp, () => {
    const rest = {};
    const list = units.flatMap(({ id, homeId }) => {
      const found = findShapeAnywhere(id);
      if (!found) return []; // gone since the plan: its move is skipped
      const { shape, page } = found;
      const state = unitState(shape, page.id);
      const { parent } = shape;
      // a unit loose on the page has no layers around it that a move could push
      if (state.top) {
        rest[parent.id] ??= { ...placesOf(parent), ...outerOf(state.top, parent.id) };
      }
      return [{
        id, c: state.componentId, h: homeId ?? null, s: state.top, p: parent.id, pg: page.id, i: shape.parentIndex,
        box: off(shape), cell: state.cell,
        l: parent.flex || parent.grid ? layoutOf(shape) : null,
        k: [shape.constraintsHorizontal, shape.constraintsVertical],
        q: hashOf(state), e: insideHash(shape), copy: null, st: 'todo', bare: state.kind !== 'plain', ...groupOf(parent),
      }];
    });
    return { v: 5, run, ver, by: pp.currentUser?.sessionId ?? null, at: Date.now(), units: list, rest };
  });
}

// the name as the design shows it, for the message
const named = (main) => {
  const component = main?.component?.();
  return component ? [component.path, component.name].filter(Boolean).join(' / ') : main?.name ?? '';
};

function readUnit(u) {
  const main = findShapeAnywhere(u.id)?.shape;
  const present = !!main && (u.bare || main.component?.()?.id === u.c);
  const home = u.h && findShapeAnywhere(u.h)?.shape;
  const page = pageById(u.pg);
  const parent = page && parentOn(page, u.p);
  const children = Array.from(parent?.children ?? []);
  const copies = children.filter((c) => c.id !== u.id && isCopyIn(c, u.p, u.c)).map((c) => ({
    id: c.id, box: off(c, parent), cell: parent.grid && c.layoutCell?.row ? cellOf(c.layoutCell) : null, abs: !!c.layoutChild?.absolute,
    edited: !(present && sameInside(c, main)),
  }));
  return {
    main: present ? { parent: main.parent.id, box: [...box(main), main.rotation ?? 0] } : null,
    home: home ? box(home) : null,
    homeName: home?.name ?? '',
    gone: !parent,
    inside: present ? insideHash(main) : null,
    lay: !!(parent?.flex || parent?.grid),
    f: frame(parent),
    ...outerOf(u.s, u.p),
    l: layKey(parent),
    copies,
    // the copy of the lock is somewhere else
    stray: !!u.copy && !copies.some((c) => c.id === u.copy) && !!findShapeAnywhere(u.copy),
    // the layers of the page root are not compared
    kids: u.s ? children.map((c) => [c.id, ...off(c, parent)]) : [],
    name: named(main),
    screen: (u.s && findShapeAnywhere(u.s)?.shape.name) || '',
  };
}

/** FR-2.2: what the design holds now of each unit of the lock. */
export const readDesign = (pp, lock) => withNaturalOrder(pp, () => Object.fromEntries(lock.units.map((u) => [u.id, readUnit(u)])));

const olderLock = (text) => {
  try {
    const lock = JSON.parse(text);
    return lock.v < 5 && lock.units.length > 0;
  } catch {
    return false;
  }
};

/** READ_DS part `lock`: the lock of the file, and the design read for it or for the lock the panel gives. */
export function lockPart({ lock: asked }) {
  const pp = penpotNow();
  const file = readLock(pp);
  const of = asked ?? file;
  const text = file ? '' : get(pp, DS_MOVE_KEY);
  return {
    file,
    // SRS-36: an open move of an older version is said before it is cleared
    old: olderLock(text),
    // a text that is no lock, so that the panel has it cleared
    stale: !!text,
    session: pp.currentUser?.sessionId ?? null,
    fileId: pp.currentFile.id,
    reads: of ? readDesign(pp, of) : null,
  };
}
