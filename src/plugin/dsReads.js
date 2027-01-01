// SRS-25 FR-1: what the panel needs to say where the components belong. Reads only, and nothing is decided
// here but what kind each child is: the rule of §4 runs in the panel. The components are read in short steps
// that the panel asks for, so the plugin needs no timer.
import { connectedLibraries, errorText, fail, findShapeAnywhere, ok, pageById, pagesOf, pp } from './api10/common';
import { allComponents } from './api10/components';
import { handleGetTokensSets } from './drawHandlers/tokenHandlers';
import { readHead, readLibraryParts } from './projectAssets';
import { lockPart } from './moveLockPart';
import { DS_HOME_KEY, SKILLS_NAMESPACE } from './skillHandlers';
import { layers } from './utils';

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
  // a copy is marked: Change home must not offer it (SRS-37 FR-11.1)
  .map((s) => ({ id: s.id, name: s.name, ...(s.isComponentCopyInstance?.() && { copy: true }) }));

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

// ---------- SRS-25 FR-5: what a move needs ----------
export const cellOf = ({ row, column, rowSpan, columnSpan }) => ({ row, column, rowSpan, columnSpan });

/** FR-5.2: why a unit is left where it is, or null. */
function whyLeft(unit) {
  let nested = false;
  let locked = !!unit.blocked;
  let mask = null;
  for (let up = unit.parent; up?.parent; up = up.parent) {
    nested ||= !!up.isComponentHead?.();
    locked ||= !!up.blocked;
    mask ||= (up.type === 'boolean' && 'boolean') || (up.type === 'group' && up.isMask?.() && 'mask');
  }
  if (nested) return 'nested';
  if (locked) return 'locked';
  if (mask) return mask;
  return layers(unit).some((l) => l.interactions?.length) ? 'links' : null;
}

/** A main or a variant container as it is now. `all` is what FR-5.3 says a move may not change. */
export function unitState(unit, pageId) {
  const set = !!unit.isVariantContainer?.();
  const comps = set ? Array.from(unit.variants.variantComponents()) : [unit.component()];
  const { parent } = unit;
  const { top } = climb(unit);
  const loose = !parent.parent;
  return {
    id: unit.id,
    name: set ? unit.name : comps[0].name,
    path: comps[0].path,
    componentId: comps[0].id,
    componentIds: comps.map((c) => c.id),
    all: JSON.stringify(comps.map((c) => [c.id, c.name, c.path, c.annotation ?? null, c.mainInstance().id, c.variantProps ?? null])),
    parentId: parent.id,
    top: loose ? null : top.id,
    topName: loose ? null : top.name,
    pageId,
    index: unit.parentIndex,
    w: unit.width,
    h: unit.height,
    variants: set ? comps.length : 0,
    kind: set ? 'set' : loose ? 'loose' : 'plain',
    parent: parent.flex ? 'flex' : parent.grid ? 'grid' : 'none',
    cell: parent.grid && unit.layoutCell?.row ? cellOf(unit.layoutCell) : null,
    // Penpot may delete a group that its only child leaves, and a set leaves no copy
    why: whyLeft(unit) || (set && parent.type === 'group' && parent.children.length === 1 ? 'alone' : null),
  };
}

const stateOf = (id) => {
  const found = findShapeAnywhere(id);
  try {
    return found && unitState(found.shape, found.page.id);
  } catch {
    return null; // no component any more
  }
};

// in steps (NFR-1): the panel asks again from `next`. The boxes of `homeIds`, or of the top layers of `pageId`,
// come with the first
function units({ ids = [], homeIds = [], pageId, from = 0, workMs = 12 }) {
  const end = Date.now() + workMs;
  const states = [];
  let next = from;
  while (next < ids.length && (next === from || Date.now() < end)) {
    const state = stateOf(ids[next++]);
    if (state) states.push(state);
  }
  const boxed = () => (pageId
    ? Array.from(pageById(pageId)?.root.children ?? [])
    : homeIds.map((id) => findShapeAnywhere(id)?.shape).filter(Boolean));
  const home = (from ? [] : boxed()).map((s) => ({
    id: s.id, layout: s.flex ? 'flex' : s.grid ? 'grid' : 'none', box: { x: s.x, y: s.y, width: s.width, height: s.height },
  }));
  return ok('', { units: states, home, next: next < ids.length ? next : null });
}

// every layer of every page, in steps (FR-5.1: no limit of layers); the copies stay here, the panel gets counts
let scan = null;
let copies = new Map();
export const copiesOf = (componentId) => copies.get(componentId) ?? [];
export const forgetCopies = () => {
  scan = null;
  copies = new Map();
};

const unitAbove = (shape) => {
  for (let s = shape; s; s = s.parent) if (scan.units.has(s.id)) return s.id;
  return null;
};

function readLayer(s, pageId) {
  const component = s.isComponentHead?.() && s.component?.();
  if (component) {
    let main = scan.mains[component.id];
    if (main === undefined) {
      try {
        main = component.mainInstance()?.id ?? null;
      } catch {
        main = null;
      }
      scan.mains[component.id] = main;
    }
    if (s.id !== main) {
      if (!copies.has(component.id)) copies.set(component.id, []);
      copies.get(component.id).push({ id: s.id, pageId });
    }
  }
  for (const i of s.interactions ?? []) {
    const to = unitAbove(i.action?.destination);
    if (to) scan.linksTo.add(to);
  }
}

function readCopies({ start, units: ids = [], workMs = 12 }) {
  if (start) {
    forgetCopies();
    scan = { pages: pagesOf(), at: 0, left: null, mains: {}, layers: 0, units: new Set(ids), linksTo: new Set(), flows: new Set() };
  }
  if (!scan) return fail('The read was dropped.');
  const { pages } = scan;
  const end = Date.now() + workMs;
  let read = 0;
  let failed;
  while (scan.at < pages.length && (!read || Date.now() < end)) {
    const page = pages[scan.at];
    try {
      if (!scan.left) {
        scan.left = Array.from(page.root.children ?? []);
        for (const flow of page.flows ?? []) {
          const to = unitAbove(flow.startingBoard);
          if (to) scan.flows.add(to);
        }
      }
      const layer = scan.left.pop();
      if (!layer) {
        scan.at += 1;
        scan.left = null;
        continue;
      }
      read += 1;
      scan.layers += 1;
      readLayer(layer, page.id);
      for (const child of layer.children ?? []) scan.left.push(child);
    } catch (e) {
      failed = { pageName: page.name, error: errorText(e) };
      break;
    }
  }
  const done = !failed && scan.at >= pages.length;
  // the counts and the names go once, at the end
  const out = { page: { index: Math.min(scan.at + 1, pages.length), of: pages.length }, layers: scan.layers, done };
  if (failed) {
    out.failed = failed;
    forgetCopies();
  } else if (done) {
    out.counts = Object.fromEntries([...copies].map(([id, list]) => [id, list.length]));
    out.linksTo = [...scan.linksTo];
    out.flows = [...scan.flows];
    scan = null;
  }
  return ok('', out);
}

// SRS-25 H-7: what the layers of every page use, in steps; a page that cannot be read is named and left out
function uses({ start, workMs = 12, limit = Infinity }) {
  if (start) {
    readings.uses = { pages: pagesOf(), at: 0, left: null, layers: 0, failed: [], mixedTexts: 0, components: new Set(), colours: new Set(), tokens: new Set() };
  }
  const read = readings.uses;
  if (!read) return fail('The read was dropped.');
  const { pages, components, colours, tokens } = read;
  const end = Date.now() + workMs;
  let n = 0;
  while (read.at < pages.length && read.layers < limit && (!n || Date.now() < end)) {
    try {
      read.left ??= Array.from(pages[read.at].root.children ?? []);
      const s = read.left.pop();
      if (!s) {
        read.at += 1;
        read.left = null;
        continue;
      }
      n += 1;
      read.layers += 1;
      if (s.isComponentHead?.() && !s.isComponentMainInstance()) components.add(s.component()?.id);
      // the ranges of a text with mixed colours are not read
      if (s.type === 'text' && !Array.isArray(s.fills)) read.mixedTexts += 1;
      for (const f of Array.isArray(s.fills) ? s.fills : []) if (f.fillColorRefId) colours.add(f.fillColorRefId);
      for (const f of s.strokes ?? []) if (f.strokeColorRefId) colours.add(f.strokeColorRefId);
      // `refId` is the older name of the id of a library colour
      for (const { color } of s.shadows ?? []) for (const id of [color?.id, color?.refId]) if (id) colours.add(id);
      for (const name of Object.values(s.tokens ?? {})) tokens.add(name);
      for (const child of s.children ?? []) read.left.push(child);
    } catch {
      read.failed.push(pages[read.at].name);
      read.at += 1;
      read.left = null;
    }
  }
  const done = read.at >= pages.length || read.layers >= limit;
  const out = { page: { index: Math.min(read.at + 1, pages.length), of: pages.length }, layers: read.layers, done };
  if (done) {
    Object.assign(out, {
      components: [...components], colours: [...colours], tokens: [...tokens], mixedTexts: read.mixedTexts,
      failed: read.failed, capped: read.at < pages.length,
    });
    delete readings.uses;
  }
  return ok('', out);
}

// what the audit needs beyond the names (FR-6.2): variant errors, the fields of the text styles, the libraries
const extrasOf = (lib) => ({
  variantErrors: allComponents(lib).filter((c) => c.variantError).map((c) => ({ id: c.id, error: c.variantError })),
  typographies: Array.from(lib.typographies ?? [], (t) => ({
    id: t.id, fontWeight: t.fontWeight, fontStyle: t.fontStyle, lineHeight: t.lineHeight, letterSpacing: t.letterSpacing, textTransform: t.textTransform,
  })),
});
function extras() {
  const connected = connectedLibraries();
  return { ...extrasOf(pp().library.local), connected: connected.map((l) => l.name), libraryIds: connected.map((l) => l.id) };
}

// FR-4.1: what can be read of a connected library (T-7); its layers and its errors cannot
function library({ libraryId }) {
  const lib = connectedLibraries().find((l) => l.id === libraryId);
  if (!lib) return fail('The library is not connected.');
  return ok('', { ...readLibraryParts(lib), extras: extrasOf(lib), tokens: handleGetTokensSets(lib).payload });
}

// FR-6.7: what the system was before the agent's first asset write. One read in one go, cheapest first, and no
// part is started after the limit.
let baseline = null;
export const resetDsBaseline = () => { baseline = null; };

/** Another file: nothing that was read says anything about it. */
export function forgetDsReads() {
  Object.keys(readings).forEach((by) => delete readings[by]);
  resetDsBaseline();
  forgetCopies();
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

const PARTS = { home, open, places, where, release, units, uses, library, copies: readCopies, lock: (p) => ok('', lockPart(p)), extras: () => ok('', extras()), baseline: () => ok('', { taken: !!baseline, ...baseline }) };

// only the panel sends this: a missing file or component throws, and the gate answers with the error
export const handleReadDs = (payload) => PARTS[payload.part](payload);
