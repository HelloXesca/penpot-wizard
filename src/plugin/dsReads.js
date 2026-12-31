// SRS-25 FR-1: what the panel needs to say where the components belong. Reads only, and nothing is decided
// here but what kind each child is: the rule of §4 runs in the panel. The components are read in short steps
// that the panel asks for, so the plugin needs no timer.
import { fail, findShapeAnywhere, ok, pagesOf, pp } from './api10/common';
import { allComponents } from './api10/components';
import { DS_HOME_KEY, SKILLS_NAMESPACE } from './skillHandlers';

const MAX_PAGES = 100;
const MAX_BOARDS = 200;
const MAX_CHILDREN = 2000;
const MAX_IDS = 20;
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

/** Of the direct children: the units, also those in a section, and the layers that make it a screen. */
function count(children) {
  const out = { units: 0, other: 0, cut: false };
  let room = MAX_CHILDREN;
  const take = () => (room-- > 0 ? true : !(out.cut = true));
  for (const child of children ?? []) {
    if (!take()) break;
    reading.layers += 1;
    if (isUnit(child)) out.units += 1;
    else if (child.type === 'board' || child.type === 'group') {
      let units = 0;
      let section = true;
      for (const kid of child.children ?? []) {
        if (!take()) break;
        reading.layers += 1;
        if (isUnit(kid)) units += 1;
        else if (kid.type !== 'text') {
          section = false;
          break;
        }
      }
      if (section) out.units += units;
      else out.other += 1;
    } else if (child.type !== 'text') out.other += 1;
  }
  return out;
}

/** The entry of a top layer, or of the page for a loose unit, added to `tops` when first seen. */
function entryOf(top, loose, tops) {
  if (reading.entries.has(top.id)) return reading.entries.get(top.id);
  const page = findShapeAnywhere(top.id)?.page;
  if (!page) return null;
  const id = loose ? page.id : top.id;
  reading.entries.set(top.id, id);
  if (!reading.sent.has(id)) {
    reading.sent.add(id);
    tops.push({
      id,
      name: String(loose ? page.name : top.name),
      type: loose ? 'page' : top.type,
      pageId: page.id,
      pageName: String(page.name),
      loose,
      ...count((loose ? page.root : top).children),
    });
  }
  return id;
}

function itemOf(c, tops) {
  const item = { id: c.id, name: String(c.name), path: String(c.path ?? '') };
  try {
    const main = c.mainInstance();
    if (main) {
      const { unit, top } = climb(main);
      const entry = entryOf(top, unit.id === top.id, tops);
      if (entry) return { ...item, main: main.id, unit: unit.id, top: entry };
    }
  } catch {
    // told as a component without a main
  }
  return { ...item, noMain: true };
}

function places({ from = 0, workMs = 12 }) {
  if (!from || !reading) reading = { all: allComponents(pp().library.local), entries: new Map(), sent: new Set(), layers: 0 };
  const { all } = reading;
  const items = [];
  const tops = [];
  const start = Date.now();
  let next = from;
  while (next < all.length && (!items.length || Date.now() - start < workMs)) items.push(itemOf(all[next++], tops));
  const payload = { items, tops, next: next < all.length ? next : null, total: all.length, layers: reading.layers };
  if (payload.next === null) reading = null;
  return ok('Places', payload);
}

const boardsOf = (page) => Array.from(page.root?.children ?? [])
  .filter((s) => s.type === 'board')
  .slice(0, MAX_BOARDS)
  .map((s) => ({ id: s.id, name: String(s.name) }));

function home() {
  const file = pp().currentFile;
  return ok('Home', {
    file: { id: file.id },
    openPageId: pp().currentPage?.id ?? '',
    stored: file.getSharedPluginData(SKILLS_NAMESPACE, DS_HOME_KEY) ?? '',
    pages: pagesOf().slice(0, MAX_PAGES).map((p) => ({ id: p.id, name: String(p.name), boards: boardsOf(p) })),
  });
}

/** The top-level layer of each id; `top` is null for a layer directly on its page. Unknown ids are left out. */
function where({ ids }) {
  const out = [];
  for (const id of (ids ?? []).slice(0, MAX_IDS)) {
    const found = findShapeAnywhere(id);
    if (!found) continue;
    const { top } = climb(found.shape);
    out.push({ id, top: top.id === id ? null : { id: top.id, name: String(top.name) }, pageId: found.page.id });
  }
  return ok('Where', { layers: out });
}

const PARTS = { home, places, where };

export function handleReadDs(payload) {
  if (!pp().currentFile) return fail('No file is open.');
  const part = PARTS[payload?.part];
  return part ? part(payload) : fail(`Unknown part: ${payload?.part}`);
}
