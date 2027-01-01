// SRS-3 FR-5.4: what a rollback may delete. A run's own layers are the ones its calls returned and
// the ones found inside them right after the call that made them. Every other layer is the user's,
// whenever it appeared and on whatever page. Bundled into plugin.js (SES).
import { pp } from './common';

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

function find(penpot, id) {
  const open = penpot.currentPage;
  for (const page of [open, ...(penpot.currentFile?.pages ?? [])]) {
    const shape = page?.getShapeById(id);
    if (shape) return { page, shape, open: page.id === open.id };
  }
  return null;
}

// The calls that make a shape and do not put it in the ledger, or make layers inside it.
// true: what is inside is new too. A variant set holds the user's components, so it is not.
const MADE = { CLONE_SHAPE: true, IMPORT_SVG: true, PLACE_COMPONENT: true, DUPLICATE_COMPONENT: true, CREATE_VARIANT_SET: false };

/** The ids to count as made, from the payload of a request of this type. Never throws. */
export function madeBy(type, payload) {
  try {
    const deep = MADE[type];
    const id = deep === undefined ? null : payload?.shape?.id ?? payload?.instanceId ?? payload?.containerId ?? payload?.mainInstanceId;
    if (!id) return [];
    return deep ? [id, ...insideOf(find(pp(), id)?.shape)] : [id];
  } catch {
    return [];
  }
}

/**
 * Rollback of one created shape. It is not deleted when it holds a layer that is not in `own`: a
 * group is ungrouped instead, anything else is kept. `held` are shapes made out of such layers.
 * Returns true when it is gone; note(text) says why not.
 */
export function removeOwn(penpot, own, held, note, ungrouped) {
  return (id) => {
    const found = find(penpot, id);
    if (!found) return true; // already gone
    const { page, shape, open } = found;
    const kept = (why) => {
      note('rollback kept ' + id + ' (' + why + ')');
      return false;
    };
    if (held.has(id)) return kept('it was made from layers the script did not create');
    const foreign = foreignIn(shape, own);
    if (foreign === null) {
      shape.remove();
      if (!page.getShapeById(id)) return true;
      // Penpot ignores a removal on a page that is not open (SRS-10 S-2)
      return open ? false : kept('it is on page "' + page.name + '", which is not open');
    }
    const why = foreign ? 'it contains ' + foreign + ', which the script did not create' : 'its layers cannot all be checked';
    // ungroup works on the open page only
    if (foreign && open && shape.type === 'group' && typeof penpot.ungroup === 'function') {
      penpot.ungroup(shape);
      if (page.getShapeById(id)) return false;
      ungrouped.push(id);
      note('rollback ungrouped ' + id + ' instead of deleting it (' + why + ')');
      return true;
    }
    return kept(why);
  };
}
