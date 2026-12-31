// SRS-25 FR-1: what the panel needs to say where the components belong. Reads only, and nothing is decided
// here but what kind each child is: the rule of §4 runs in the panel. The components are read in short steps
// that the panel asks for, so the plugin needs no timer.
import { findShapeAnywhere, ok, pagesOf, pp } from './api10/common';
import { allComponents } from './api10/components';
import { DS_HOME_KEY, SKILLS_NAMESPACE } from './skillHandlers';

const MAX_PAGES = 100;
const MAX_BOARDS = 200;
const MAX_CHILDREN = 2000;
let reading = null; // the list and the top layers already sent, kept between the steps

const isUnit = (s) => !!(s.isVariantContainer?.() || s.isComponentMainInstance?.());

/** The unit of a layer (itself or its variant set) and its layer directly on the page. */
function climb(shape) {
  let unit = shape;
  let top = shape;
  for (let up = shape.parent; up && up.parent; up = up.parent) {
    if (unit === shape && up.isVariantContainer?.()) unit = up;
    top = up;
  }
  return { unit, top };
}

/**
 * Of the direct children: the units, also those of a section (a board or group of units and texts only), and the
 * other layers, which make it a screen.
 */
function count(children) {
  let units = 0;
  let other = 0;
  let seen = 0;
  for (const child of children ?? []) {
    if (++seen > MAX_CHILDREN) break;
    if (isUnit(child)) units += 1;
    else if (child.type === 'board' || child.type === 'group') {
      let inside = 0;
      const section = Array.from(child.children ?? []).every((kid) => {
        if (++seen > MAX_CHILDREN) return true;
        if (!isUnit(kid)) return kid.type === 'text';
        return (inside += 1);
      });
      if (section) units += inside;
      else other += 1;
    } else if (child.type !== 'text') other += 1;
  }
  reading.layers += seen;
  return { units, other, cut: seen > MAX_CHILDREN };
}

/** The entry of a top layer, or of the page for a loose unit, added to `tops` when first seen. */
function entryOf(top, loose, tops) {
  const { entries } = reading;
  let id = entries.get(top.id);
  if (id) return id;
  const { page } = findShapeAnywhere(top.id);
  id = loose ? page.id : top.id;
  if (!entries.has(id)) {
    const layer = loose ? page : top;
    tops.push({ id, name: layer.name, type: loose ? 'page' : top.type, pageId: page.id, ...count((loose ? page.root : top).children) });
  }
  entries.set(id, id).set(top.id, id);
  return id;
}

function itemOf(c, tops) {
  const item = { id: c.id, name: c.name, path: c.path };
  try {
    const main = c.mainInstance();
    const { unit, top } = climb(main);
    Object.assign(item, { main: main.id, unit: unit.id, top: entryOf(top, unit.id === top.id, tops) });
  } catch {
    item.noMain = true;
  }
  return item;
}

function places({ from, workMs = 12 }) {
  if (!from || !reading) reading = { all: allComponents(pp().library.local), entries: new Map(), layers: 0 };
  const { all } = reading;
  const items = [];
  const tops = [];
  const start = Date.now();
  let next = from || 0;
  while (next < all.length && (!items.length || Date.now() - start < workMs)) items.push(itemOf(all[next++], tops));
  const payload = { items, tops, next: next < all.length ? next : null, layers: reading.layers };
  if (payload.next === null) reading = null;
  return ok('', payload);
}

const boardsOf = (page) => Array.from(page.root.children ?? [])
  .filter((s) => s.type === 'board')
  .slice(0, MAX_BOARDS)
  .map((s) => ({ id: s.id, name: s.name }));

const home = () => ok('', {
  file: { id: pp().currentFile.id },
  openPageId: pp().currentPage.id,
  stored: pp().currentFile.getSharedPluginData(SKILLS_NAMESPACE, DS_HOME_KEY),
  pages: pagesOf().slice(0, MAX_PAGES).map((p) => ({ id: p.id, name: p.name, boards: boardsOf(p) })),
});

/** The top-level layer of a layer (null when it is directly on its page) and its page; {} when it is not found. */
function where({ id }) {
  const found = findShapeAnywhere(id);
  if (!found) return ok('', {});
  const { top } = climb(found.shape);
  return ok('', { top: top.id === id ? null : { id: top.id, name: top.name }, pageId: found.page.id });
}

const PARTS = { home, places, where };

// only the panel sends this: a missing file or part throws, and the gate answers with the error
export const handleReadDs = (payload) => PARTS[payload.part](payload);
