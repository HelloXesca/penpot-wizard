// SRS-26 FR-1.10, NFR-1: the layers of the mains of one library, a short step per message. The panel asks for the next
// step, so the plugin needs no timer and holds Penpot for one step only.
import { connectedLibraries, fail, ok, pp } from './api10/common';
import { allComponents } from './api10/components';
import { readNode, withNaturalOrder } from './beautyTree';

const MAX_LAYERS = 60; // FR-1.5: larger parts are not compared
const MAX_COMPONENTS = 2000;
const NEED = ['strokes', 'radius', 'parts'];
const lists = new Map(); // library id -> its components, kept between the steps

/** The main as a plain node tree, or null when it has more than MAX_LAYERS layers. */
export function readMain(main) {
  let count = 0;
  const read = (shape) => {
    if ((count += 1) > MAX_LAYERS) return null;
    const node = readNode(shape, { need: NEED });
    if (!node.hidden) {
      for (const kid of shape.children ?? []) {
        const child = read(kid);
        if (!child) return null;
        node.children.push(child);
      }
    }
    return node;
  };
  return withNaturalOrder(pp(), () => read(main));
}

function itemOf(c) {
  const item = { id: c.id, name: String(c.name), path: String(c.path ?? '') };
  try {
    if (c.isVariant?.()) Object.assign(item, { set: c.variants.id, props: { ...c.variantProps } });
    const main = c.mainInstance();
    const tree = main && readMain(main);
    if (tree) item.tree = tree;
    else item[main ? 'big' : 'noMain'] = true;
  } catch {
    item.noMain = true;
  }
  return item;
}

export function handleReadMains({ libraryId, from = 0, workMs = 12 }) {
  const local = pp().library.local;
  const id = libraryId ?? local.id;
  // one reading at a time: a list left by a reading that stopped half way is freed by the next one
  if (!from) lists.clear();
  if (!lists.has(id)) {
    const lib = id === local.id ? local : connectedLibraries().find((l) => l.id === id);
    if (!lib) return fail('library-gone', { reason: 'library-gone' });
    lists.set(id, allComponents(lib));
  }
  const all = lists.get(id);
  const end = Math.min(all.length, MAX_COMPONENTS);
  const items = [];
  const start = Date.now();
  let next = from;
  while (next < end && (!items.length || Date.now() - start < workMs)) items.push(itemOf(all[next++]));
  if (next >= end) lists.delete(id);
  return ok('Mains', { items, next: next < end ? next : null, total: all.length, capped: all.length > end });
}
