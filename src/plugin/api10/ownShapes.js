// SRS-3 FR-5.4: what a rollback may delete. A run's own layers are the ones its calls returned and
// the ones found inside them right after the call that made them. Every other layer is the user's,
// whenever it appeared and on whatever page. Bundled into plugin.js (SES).
import { outerUndoOpen } from './undoDepth';
import { isOwn, originalsIn } from '../script/protected';

const MAX = 10000;

// visit(id) for each layer below shape, until it returns an id. false: they cannot all be read.
function below(shape, visit) {
  const queue = [shape];
  for (let i = 0; i < queue.length; i += 1) {
    if (queue.length > MAX) return false;
    try {
      const stop = i ? visit(queue[i].id) : null;
      if (stop) return stop;
      for (const k of queue[i].children ?? []) queue.push(k);
    } catch {
      return false;
    }
  }
  return null;
}

export function insideOf(shape) {
  const ids = [];
  below(shape, (id) => {
    ids.push(id);
  });
  return ids;
}

/** A layer below shape that is not in own, false when that cannot be told, null when all are. */
export const foreignIn = (shape, own) => below(shape, (id) => (own.has(id) ? null : id));

// SRS-38: why a layer stays, when it is or holds the original of a component that is not the run's own
function usersComponent(shape) {
  try {
    const { list, over } = originalsIn(shape, MAX);
    if (over) return 'its layers cannot all be checked';
    const other = list.find((c) => !isOwn(c.id));
    return other ? 'it holds the original of the component "' + other.name + '", which the script did not make' : null;
  } catch {
    return 'its components cannot be checked';
  }
}

function find(penpot, id) {
  const open = penpot.currentPage;
  for (const page of [open, ...(penpot.currentFile?.pages ?? [])]) {
    const shape = page?.getShapeById(id);
    if (shape) return { page, shape, open: page.id === open.id };
  }
  return null;
}

// The calls that make a shape and do not put it in the ledger, or make layers inside it.
// true: what is inside is new too. false: a wrapper, which holds layers that may be the user's.
// A convert tool has one name in each engine.
const MADE = {
  CLONE_SHAPE: true, IMPORT_SVG: true, PLACE_COMPONENT: true, DUPLICATE_COMPONENT: true,
  CREATE_VARIANT_SET: false, CREATE_MASK: false, CREATE_COMPONENT: false, CONVERT_TO_COMPONENT: false,
  CONVERT_SHAPES_TO_BOARD: false, CONVERT_TO_BOARD: false,
};

/** SRS-38 FR-1.4: for the payload of a handler: the library items this call made, told to a script only. */
export const asMade = (ids) => (outerUndoOpen() && ids.length ? { madeIds: ids } : {});

/** For the payload of a handler: the layers inside the one it just made, read at that moment. */
export function asInside(shape) {
  const ids = outerUndoOpen() ? insideOf(shape) : [];
  return ids.length ? { madeInside: ids } : {};
}

/** What a script's own call made, from its payload: the layers to count as made. Never throws. */
export function madeBy(type, input, payload) {
  try {
    const deep = MADE[type];
    if (deep === undefined) return [];
    const id = payload?.shape?.id ?? payload?.instanceId ?? payload?.containerId ?? payload?.mainInstanceId
      ?? payload?.board?.id ?? payload?.groupId;
    // "already a component" and "already a board" answer with a layer that was there before
    if (!id || (!deep && input?.shapeIds?.includes(id))) return [];
    return deep ? [id, ...(payload.madeInside ?? [])] : [id];
  } catch {
    return [];
  }
}

/** What a tool made that a rollback may not delete by itself, so that it can be named. */
export const wrappersOf = (type, input, payload) => (type === 'FLATTEN_SHAPES' ? payload?.pathIds ?? [] : madeBy(type, input, payload).slice(0, 1));

/** Those of ids that are still in the file. */
export const stillThere = (penpot, ids) => [...ids].filter((id) => id && find(penpot, id));

export const LEFT = 'a tool made it and the rollback does not delete it';

/**
 * Rollback of one created shape. It is not deleted when it holds a layer that is not in `own`: a
 * group is ungrouped instead, anything else is kept. `held` are shapes made out of such layers.
 * Returns true when it is gone; note(text) says why not.
 */
export function removeOwn(penpot, own, held, note, ungrouped, veto = usersComponent) {
  return (id) => {
    const found = find(penpot, id);
    if (!found) return true; // already gone
    const { page, shape, open } = found;
    const kept = (why) => {
      note('rollback kept ' + id + ' (' + why + ')');
      return false;
    };
    if (held.has(id)) return kept('it was made from layers the script did not create');
    // the one place for a further check: a reason keeps the shape, before anything is removed
    const vetoed = veto?.(shape, id);
    // ungrouping deletes nothing inside, so a veto stops it only for a group that is itself an original
    if (vetoed && (shape.type !== 'group' || originalsIn(shape, 1).list.length)) return kept(vetoed);
    const foreign = foreignIn(shape, own);
    if (foreign === null && !vetoed) {
      shape.remove();
      if (!page.getShapeById(id)) return true;
      // Penpot ignores a removal on a page that is not open (SRS-10 S-2)
      return open ? false : kept('it is on page "' + page.name + '", which is not open');
    }
    const why = vetoed || (foreign ? 'it contains ' + foreign + ', which the script did not create' : 'its layers cannot all be checked');
    // ungroup works on the open page only
    if ((foreign || vetoed) && open && shape.type === 'group' && typeof penpot.ungroup === 'function') {
      penpot.ungroup(shape);
      if (page.getShapeById(id)) return false;
      ungrouped.push(id);
      note('rollback ungrouped ' + id + ' instead of deleting it (' + why + ')');
      return true;
    }
    return kept(why);
  };
}

const holdsMain = (shape) => shape.isComponentMainInstance?.() === true || Array.from(shape.children ?? []).some(holdsMain);

/**
 * SRS-34 FR-8.13: removes those of ids that lie loose on the root of their page and hold nothing but what is in own
 * and no main component (its copies would lose their main).
 * Returns { loose: the ids removed from the root, gone: those and everything that was inside them }.
 */
export function removeLoose(penpot, own, held, ids, note) {
  const remove = removeOwn(penpot, own, held, note, [], (shape) => (
    (holdsMain(shape) && 'it is or holds a main component')
    || (foreignIn(shape, own) !== null && 'it holds a layer the script did not make')
  ));
  const loose = [];
  const gone = new Set();
  for (const id of [...ids].reverse()) {
    try {
      const found = find(penpot, id);
      if (!found || found.shape.parent?.id !== found.page.root.id) continue;
      const inside = insideOf(found.shape);
      if (!remove(id)) continue;
      loose.push(id);
      for (const x of [id, ...inside]) gone.add(x);
    } catch (err) {
      note('could not remove the loose shape ' + id + ': ' + (err && err.message));
    }
  }
  return { loose, gone };
}
