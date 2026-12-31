// SRS-25 FR-1: what the panel needs to say where the components belong. Reads only, and nothing is decided
// here but what kind each child is: the rule of §4 runs in the panel. The components are read in short steps
// that the panel asks for, so the plugin needs no timer.
import { connectedLibraries, findShapeAnywhere, ok, pagesOf, pp } from './api10/common';
import { allComponents } from './api10/components';
import { handleGetTokensSets } from './drawHandlers/tokenHandlers';
import { readHead, readLibraryParts } from './projectAssets';
import { DS_HOME_KEY, SKILLS_NAMESPACE } from './skillHandlers';

const MAX_PAGES = 100;
const MAX_BOARDS = 200;
const MAX_CHILDREN = 2000;
const NAMED = /^\s*(components|documentation|design system)\s*$/i;
let reading = null; // the list and the top layers already sent, kept between the steps
const readings = {}; // one per caller: the panel, the audit and the baseline can be between steps at once

// asked once per layer: its board and its page both count it
const isUnit = (s) => (reading.kinds[s.id] ??= !!(s.isVariantContainer?.() || s.isComponentMainInstance?.()));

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

/** The entry of a top layer, or of the page for a loose unit. A page and a top layer go to `tops` when first seen. */
function entryOf(top, loose, tops) {
  const { entries } = reading;
  const known = entries.get(top.id);
  if (known) return known;
  const { page } = findShapeAnywhere(top.id);
  const add = ({ id, name }, type, layer) => {
    if (entries.has(id)) return;
    entries.set(id, id);
    // `children` only for a new one: Penpot takes 143 ms to list 900 layers of a page
    tops.push({ id, name, type, pageId: page.id, ...count(layer.children) });
  };
  // the page too: it counts as a component place when its top level holds only units, texts and sections (§4)
  add(page, 'page', page.root);
  if (!loose) add(top, top.type, top);
  const id = loose ? page.id : top.id;
  entries.set(top.id, id);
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

function places({ from, workMs = 12, by, limit = Infinity }) {
  reading = (from && readings[by]) || { all: allComponents(pp().library.local), entries: new Map(), kinds: {}, layers: 0 };
  const { all } = reading;
  const items = [];
  const tops = [];
  const start = Date.now();
  let next = from || 0;
  // FR-4.5: the limit is a count of layers, tested after each component, so that no timing changes where a run ends
  while (next < all.length && (!items.length || (reading.layers < limit && Date.now() - start < workMs))) items.push(itemOf(all[next++], tops));
  const payload = { items, tops, next: next < all.length ? next : null, layers: reading.layers };
  readings[by] = payload.next === null || reading.layers >= limit ? null : reading;
  reading = null;
  return ok('', payload);
}

// past the limit, the boards of the design system and the chosen one are still sent
const boardsOf = (page, stored) => Array.from(page.root.children ?? [])
  .filter((s) => s.type === 'board')
  .filter((s, i) => i < MAX_BOARDS || NAMED.test(s.name) || stored.includes(s.id))
  .map(({ id, name }) => ({ id, name }));

// a step reads pages until its work time is used, at least one: a page is listed in one go
function home({ from = 0, workMs = 12 }) {
  readHead(pp()); // a write after this read is told to the panel again
  const file = pp().currentFile;
  const stored = file.getSharedPluginData(SKILLS_NAMESPACE, DS_HOME_KEY) ?? ''; // Penpot: null for no key
  const all = pagesOf().slice(0, MAX_PAGES);
  const pages = [];
  const start = Date.now();
  let next = from;
  while (next < all.length && (!pages.length || Date.now() - start < workMs)) {
    const p = all[next++];
    pages.push({ id: p.id, name: p.name, boards: boardsOf(p, stored) });
  }
  return ok('', { file: { id: file.id }, openPageId: pp().currentPage.id, stored, pages, total: all.length, next: next < all.length ? next : null });
}

// for the way back to the user's page (FR-1.6): no board is read
const open = () => ok('', { openPageId: pp().currentPage.id, pageIds: pagesOf().map((p) => p.id) });

// FR-1.6: where new components stand, so that their creation needs no read of the whole file
function where({ ids }) {
  readHead(pp());
  const all = pp().library.local.components;
  return ok('', { tops: ids.flatMap((id) => {
    const main = all.find((c) => c.id === id)?.mainInstance();
    if (!main) return []; // gone since: the others are still placed
    const { top } = climb(main);
    return { id: top.id, pageId: findShapeAnywhere(top.id).page.id };
  }) });
}

// what the audit needs beyond the names (FR-6.2): variant errors, the fields of the text styles, the libraries
function extras() {
  const lib = pp().library.local;
  return {
    variantErrors: allComponents(lib).filter((c) => c.variantError).map((c) => ({ id: c.id, error: c.variantError })),
    typographies: Array.from(lib.typographies, (t) => ({
      id: t.id, fontWeight: t.fontWeight, fontStyle: t.fontStyle, lineHeight: t.lineHeight, letterSpacing: t.letterSpacing, textTransform: t.textTransform,
    })),
    connected: connectedLibraries().map((l) => l.name),
  };
}

// FR-6.7: what the system was before the agent's first asset write. One read in one go, cheapest first, and no
// part is started after the limit.
let baseline = null;
export const resetDsBaseline = () => { baseline = null; };

/** Another file: nothing that was read says anything about it. */
export function forgetDsReads() {
  Object.keys(readings).forEach((by) => delete readings[by]);
  resetDsBaseline();
}

// Penpot's validate() reads the whole file in one call (418 ms the first time on a large one)
const VALIDATE_REST_MS = 150;

export function takeDsBaseline(maxMs = 300, onStep) {
  const start = Date.now();
  const b = {};
  const steps = [
    ['names', () => { b.names = readLibraryParts(pp().library.local); }],
    ['tokens', () => { b.tokens = handleGetTokensSets().payload; }],
    ['extras', () => { b.extras = extras(); }],
    // it cannot be cut, so it does not start with little time left
    ['validate', () => {
      if (maxMs - (Date.now() - start) < VALIDATE_REST_MS) return;
      b.errors = Array.from(pp().currentFile.validate() ?? [], ({ code, shapeId }) => ({ code, shapeId }));
    }],
    ['home', () => { b.home = home({ workMs: maxMs - (Date.now() - start) }).payload; }],
    ['places', () => {
      b.places = places({ workMs: maxMs - (Date.now() - start), by: 'baseline' }).payload;
      delete readings.baseline; // it is never continued
    }],
  ];
  try {
    for (const [name, step] of steps) {
      if (Date.now() - start >= maxMs) continue;
      const at = Date.now();
      step();
      onStep?.(name, Date.now() - at); // the T-5 trial of the test build
    }
    b.complete = !!b.errors && b.home?.next === null && b.places?.next === null && !b.names.truncated.length && !!b.tokens.sets
      && !Object.values(b.names.parts).some((p) => p.error);
    b.ms = Date.now() - start;
    baseline = b;
  } catch {
    baseline = null;
  }
}

// the audit was stopped between two steps
function release({ by }) {
  delete readings[by];
  return ok('', {});
}

const PARTS = { home, open, places, where, release, extras: () => ok('', extras()), baseline: () => ok('', { taken: !!baseline, ...baseline }) };

// only the panel sends this: a missing file or component throws, and the gate answers with the error
export const handleReadDs = (payload) => PARTS[payload.part](payload);
