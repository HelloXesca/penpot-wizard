// E2E-only (trials of SRS-25 section 7.1 and SRS-26 section 7). The few steps an ad-hoc script may not
// do: pages, plugin data, versions, building a large test library and timed reads of it. Production
// builds drop this whole module, so it has no top-level side effects. It imports the code the product runs: the
// checked write, the token writes, the baseline of the design system check and the names of the record of a move.
//
// It writes only what an op names. Replies hold ids, counts, times and error codes.

import { withNaturalOrder } from './beautyTree';
import { runCheckedWrites } from './checkedWrite';
import { FIX_KINDS } from './fixKinds';
import { DS_HOME_KEY, DS_MOVE_KEY, SKILLS_NAMESPACE } from './skillHandlers';
import { readLibraryParts } from './projectAssets';
import { handleReadDs, takeDsBaseline } from './dsReads';
import { addSetCompat, addTokenCompat } from './drawHandlers/tokenHandlers';
import { switchRelocation } from '../e2e/relocationOp.js';
import { findShapeAnywhere } from './api10/common';
import { landing } from './dsLanding';
import { waitForLayout, savedByPenpot } from './layoutWait';
import { parseLock } from '../utils/moveLock';
import { buildLock, writeLock } from './moveLockFile';
import { configureMoveLog, row } from './moveLog';
import { KICKS } from './moveTry';

export const TRIALS_PROBE = 'E2E_TRIALS';
export const RECORD_KEY = 'e2e-trials-record';

const ok = (payload) => ({ success: true, message: 'ok', payload });
const list = (x) => Array.from(x ?? []);

function inBlock(pp, on, body) {
  if (!on) return body();
  const id = pp.history.undoBlockBegin();
  try {
    return body();
  } finally {
    pp.history.undoBlockFinish(id);
  }
}

/** Every component of a library: `components` lists one per variant set. */
export function allComponents(library) {
  const seen = new Map();
  for (const c of list(library.components)) {
    if (!seen.has(c.id)) seen.set(c.id, c);
    if (c.isVariant?.() && c.variants) for (const v of list(c.variants.variantComponents())) if (!seen.has(v.id)) seen.set(v.id, v);
  }
  return [...seen.values()];
}

function libraryOf(pp, id) {
  const lib = id && id !== 'local' ? list(pp.library.connected).find((l) => l.id === id) : pp.library.local;
  if (!lib) throw new Error('library not found');
  return lib;
}

/**
 * Leaves a copy where the main was, writes the record and moves the main to the home, with no wait between.
 * `hold`: the undo block stays open until Penpot has laid out the page. `stopAfterCopy`: the run ends there.
 */
async function move({ componentId, unitId, homeId, copy = true, record = false, hold = false, stopAfterCopy = false }, pp, now, pause) {
  const page = pp.currentPage;
  const component = allComponents(pp.library.local).find((c) => c.id === componentId);
  const unit = page.getShapeById(unitId);
  const home = page.getShapeById(homeId);
  if (!component || !unit || !home) throw new Error('component, unit or home not found on the open page');
  const out = { from: unit.parent?.id ?? null };
  const t0 = now();
  const block = pp.history.undoBlockBegin();
  try {
    if (copy) {
      const parent = unit.parent;
      const index = list(parent.children).findIndex((c) => c.id === unitId);
      const { x, y } = unit;
      const cell = parent.grid && unit.layoutCell ? [unit.layoutCell.row, unit.layoutCell.column] : null;
      const inst = component.instance();
      if (cell) parent.grid.appendChild(inst, ...cell);
      else parent.insertChild(index, inst);
      if (unit.layoutChild && inst.layoutChild) {
        for (const k of ['absolute', 'horizontalSizing', 'verticalSizing', 'alignSelf', 'zIndex']) {
          if (unit.layoutChild[k] !== 'auto') inst.layoutChild[k] = unit.layoutChild[k];
        }
      } else {
        inst.x = x;
        inst.y = y;
      }
      out.copyId = inst.id;
    }
    if (record) pp.currentFile.setPluginData(RECORD_KEY, JSON.stringify({ component: componentId, copy: out.copyId ?? null }));
    if (!stopAfterCopy) home.appendChild(unit);
    out.ms = now() - t0;
    if (hold) {
      await pp.waitForLayoutUpdate(3000);
      await pause(100);
    }
  } finally {
    pp.history.undoBlockFinish(block);
  }
  out.parentAfter = page.getShapeById(unitId)?.parent?.id ?? null;
  out.recordAfter = pp.currentFile.getPluginData(RECORD_KEY) || null;
  return ok(out);
}

/** Makes `count` components on the open page: a board with a rectangle, an ellipse and a path. */
async function build({ count = 100, start = 0, prefix = 'Gen', sliceMs = 200 }, pp, now, pause) {
  const t0 = now();
  let made = 0;
  let longest = 0;
  while (made < count) {
    const s0 = now();
    inBlock(pp, true, () => {
      while (made < count && now() - s0 < sliceMs) {
        const n = start + made;
        const board = pp.createBoard();
        board.name = `${prefix} / group ${n % 40} / item ${n}`;
        board.resize(80, 40);
        board.x = (n % 50) * 100;
        board.y = Math.floor(n / 50) * 60;
        const rect = pp.createRectangle();
        rect.resize(30, 20);
        rect.fills = [{ fillColor: `#${(n * 997 + 4096).toString(16).padStart(6, '0').slice(-6)}`, fillOpacity: 1 }];
        const oval = pp.createEllipse();
        oval.resize(12, 12);
        const path = pp.createPath();
        path.d = 'M0 0 L10 0 L5 9 Z';
        for (const [i, child] of [rect, oval, path].entries()) {
          board.appendChild(child);
          child.x = board.x + 4 + i * 24;
          child.y = board.y + 8;
        }
        pp.library.local.createComponent([board]);
        made += 1;
      }
    });
    longest = Math.max(longest, now() - s0);
    await pause(20);
  }
  return ok({ made, ms: now() - t0, longestSliceMs: longest, total: list(pp.library.local.components).length });
}

/** Reads layers, fills and paths inside every main, in steps of at most `stepMs` where one main allows it. */
async function readMains({ library, stepMs = 50, max = Infinity }, pp, now, pause) {
  const t0 = now();
  const components = allComponents(libraryOf(pp, library)).slice(0, max);
  const out = { components: components.length, listMs: now() - t0, layers: 0, fills: 0, paths: 0, pathChars: 0, noMain: 0, errors: 0, firstError: null, steps: 0, longestStepMs: 0, workMs: 0, slowestMainMs: 0 };
  const visit = (shape) => {
    out.layers += 1;
    if (Array.isArray(shape.fills)) out.fills += shape.fills.length;
    if (shape.type === 'path') {
      out.paths += 1;
      out.pathChars += String(shape.d ?? '').length;
    }
    for (const child of list(shape.children)) visit(child);
  };
  let i = 0;
  while (i < components.length) {
    const s0 = now();
    // stop a little early, so that the last main of a step still fits
    while (i < components.length && now() - s0 < stepMs * 0.6) {
      const m0 = now();
      try {
        const main = components[i].mainInstance();
        if (main) visit(main);
        else out.noMain += 1;
      } catch (e) {
        out.errors += 1;
        out.firstError ??= e instanceof Error ? e.message : String(e);
      }
      out.slowestMainMs = Math.max(out.slowestMainMs, now() - m0);
      i += 1;
    }
    const took = now() - s0;
    out.workMs += took;
    out.longestStepMs = Math.max(out.longestStepMs, took);
    out.steps += 1;
    await pause(0);
  }
  out.ms = now() - t0;
  return ok(out);
}

function validate({ runs = 1 }, pp, now) {
  const times = [];
  let errors = [];
  for (let i = 0; i < runs; i += 1) {
    const t0 = now();
    errors = list(pp.currentFile.validate());
    times.push(now() - t0);
  }
  const codes = {};
  for (const e of errors) codes[e.code] = (codes[e.code] ?? 0) + 1;
  return ok({ times, errors: errors.length, codes });
}

/** Applies a token of this file to many layers in one block closed at once, and says when it can be read. */
async function applyToken({ shapeIds, tokenName, property = 'fill', waitMs = 5000 }, pp, now, pause) {
  const page = pp.currentPage;
  const token = list(pp.library.local.tokens.sets).flatMap((s) => list(s.tokens)).find((t) => t.name === tokenName);
  const shapes = shapeIds.map((id) => page.getShapeById(id)).filter(Boolean);
  if (!token || !shapes.length) throw new Error('token or layers not found');
  const readable = () => shapes.filter((s) => s.tokens?.[property] === tokenName).length;
  const t0 = now();
  inBlock(pp, true, () => { for (const s of shapes) s.applyToken(token, [property]); });
  const out = { layers: shapes.length, applyMs: now() - t0, readableAtOnce: readable() };
  while (readable() < shapes.length && now() - t0 < waitMs) await pause(5);
  return ok({ ...out, readable: readable(), readableAfterMs: now() - t0 });
}

/** Watches the tab from now on; the returned call stops and gives its longest block in ms. */
function watchTab(now, pause) {
  let longest = 0;
  let last = now();
  let on = true;
  const loop = (async () => {
    while (on) {
      await pause(5);
      const t = now();
      longest = Math.max(longest, t - last);
      last = t;
    }
  })();
  return async () => {
    on = false;
    await loop;
    return longest;
  };
}

/** The open page (an "E2E" one) and its layers of these ids. */
function trialShapes(pp, shapeIds) {
  const page = pp.currentPage;
  if (!String(page.name).startsWith('E2E')) throw new Error('open a page whose name starts with E2E');
  const shapes = shapeIds.map((id) => page.getShapeById(id)).filter(Boolean);
  if (!shapes.length || shapes.length < shapeIds.length) throw new Error('layers not found');
  return shapes;
}

/** Runs `write` in one undo block; with `hold` the block stays open until Penpot has laid out the page. */
async function inHeldBlock(pp, hold, write) {
  const block = pp.history.undoBlockBegin();
  try {
    write();
    if (hold) await waitForLayout(3000, pp);
  } finally {
    pp.history.undoBlockFinish(block);
  }
}

const LAYOUT_KEYS = { rowGap: 'rowGap', columnGap: 'columnGap', paddingTop: 'topPadding', paddingRight: 'rightPadding', paddingBottom: 'bottomPadding', paddingLeft: 'leftPadding' };

function valueOf(shape, property) {
  if (LAYOUT_KEYS[property]) return (shape.flex ?? shape.grid)?.[LAYOUT_KEYS[property]] ?? null;
  if (property === 'strokeWidth') return shape.strokes?.[0]?.strokeWidth ?? null;
  if (property === 'fill') return shape.fills?.[0]?.fillColor ?? null;
  return shape[property] ?? null;
}

/**
 * SRS-26 TR-1: applies a token of this file in one held undo block and says when it can be read, and what else of the
 * layer changed. `property` may be a list (the four corners). `again` applies it a second time, which takes it off (U-7).
 */
async function useToken({ shapeIds, tokenName, property, again = false, hold = true, waitMs = 5000 }, pp, now, pause) {
  const shapes = trialShapes(pp, shapeIds);
  const sets = list(pp.library.local.tokens.sets);
  const token = [...sets.filter((x) => x.active), ...sets].flatMap((x) => list(x.tokens)).find((t) => t.name === tokenName);
  if (!token) throw new Error('token not found');
  const properties = [property].flat();
  const snapshot = () => shapes.map((s) => ({
    values: Object.fromEntries(properties.map((p) => [p, valueOf(s, p)])),
    tokens: { ...(s.tokens ?? {}) },
  }));
  const readable = () => shapes.filter((s) => properties.every((p) => s.tokens?.[p] === tokenName)).length;
  const apply = async (want) => {
    const stop = watchTab(now, pause);
    const t0 = now();
    let atOnce = 0;
    await inHeldBlock(pp, hold, () => {
      for (const s of shapes) s.applyToken(token, properties);
      atOnce = readable();
    });
    while (readable() !== want && now() - t0 < waitMs) await pause(5);
    return { readableAtOnce: atOnce, readable: readable(), readableAfterMs: now() - t0, longestBlockMs: await stop(), after: snapshot() };
  };
  const out = { layers: shapes.length, before: snapshot() };
  Object.assign(out, await apply(shapes.length));
  if (again) out.again = await apply(0);
  return ok(out);
}

const FONT_VALUES = ['fontFamily', 'fontStyle', 'fontWeight', 'fontSize', 'lineHeight', 'letterSpacing', 'textTransform'];
const TEXT_KEPT = ['characters', 'fills', 'align', 'verticalAlign', 'x', 'y', 'width', 'height'];

/** SRS-26 TR-2: applies a library typography to texts in one held undo block, and reads them before, at once and after. */
async function textStyle({ shapeIds, typographyId, libraryId, waitMs = 1000 }, pp, now, pause) {
  const shapes = trialShapes(pp, shapeIds);
  const typography = list(libraryOf(pp, libraryId).typographies).find((t) => t.id === typographyId);
  if (!typography) throw new Error('typography not found');
  const snapshot = () => shapes.map((s) => Object.fromEntries([...FONT_VALUES, ...TEXT_KEPT].map((k) => [k, k === 'fills' && Array.isArray(s.fills) ? list(s.fills) : s[k] ?? null])));
  const out = { layers: shapes.length, style: Object.fromEntries(FONT_VALUES.map((k) => [k, typography[k] ?? null])), before: snapshot() };
  const stop = watchTab(now, pause);
  const t0 = now();
  await inHeldBlock(pp, true, () => {
    for (const s of shapes) s.applyTypography(typography);
    out.applyMs = now() - t0;
    out.atOnce = snapshot();
  });
  out.layoutMs = now() - t0;
  await pause(waitMs);
  out.longestBlockMs = await stop();
  out.after = snapshot();
  return ok(out);
}

/** The reads a baseline of the health rules needs (SRS-25 FR-6.7), one after the other, `runs` times. */
function baseline({ runs = 3 }, pp, now) {
  const library = pp.library.local;
  const out = { runs: [] };
  for (let i = 0; i < runs; i += 1) {
    const t = {};
    let t0 = now();
    const lap = (name) => {
      t[name] = now() - t0;
      t0 = now();
    };
    const components = allComponents(library);
    for (const c of components) void [c.id, c.name, c.path];
    lap('names');
    const mains = components.map((c) => c.mainInstance());
    for (const m of mains) void m?.id;
    lap('mains');
    const homes = new Set();
    for (const m of mains) {
      let top = m;
      for (let up = m?.parent; up && up.parent; up = up.parent) top = up;
      if (top) homes.add(top.id);
    }
    lap('homes');
    out.errors = list(pp.currentFile.validate()).length;
    lap('validate');
    out.runs.push(t);
    out.components = components.length;
    out.boards = homes.size;
  }
  return ok(out);
}

// one blue pixel
const PNG = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0, 144, 119, 83, 222, 0, 0, 0, 12, 73, 68, 65, 84, 120, 156, 99, 80, 10, 253, 15, 0, 2, 19, 1, 119, 245, 89, 121, 235, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130];

async function imageFill({ shapeId }, pp) {
  const image = await pp.uploadMediaData('e2e-pixel', new Uint8Array(PNG), 'image/png');
  const shape = pp.currentPage.getShapeById(shapeId);
  shape.fills = [{ fillOpacity: 1, fillImage: image }];
  return ok({ image: shape.fills[0]?.fillImage?.id ?? null });
}

const threads = async (pp) => list(await pp.currentPage.findCommentThreads()).map((t) => ({ seq: t.seqNumber, board: t.board?.id ?? null, x: t.position?.x, y: t.position?.y }));

async function comment({ x, y }, pp) {
  await pp.currentPage.addCommentThread('E2E comment', { x, y });
  return ok({ threads: await threads(pp) });
}

/** SRS-26 U-7: the token names of one layer, by the property names Penpot uses. */
const tokensOf = ({ shapeId }, pp) => {
  const shape = pp.currentPage.getShapeById(shapeId);
  if (!shape) throw new Error('layer not found');
  return ok({ tokens: { ...(shape.tokens ?? {}) } });
};

const strokeOf = (shape) => {
  const s = shape.strokes?.[0] ?? {};
  return { width: s.strokeWidth, alignment: s.strokeAlignment, style: s.strokeStyle, color: s.strokeColor, ref: s.strokeColorRefId ?? null };
};

/**
 * SRS-26 U-3: makes `count` layers with an unlinked stroke of a library colour, then links them in one undo block
 * through the `link-colour` kind. One undo must take the links back and nothing else.
 */
async function linkStroke({ count = 1, colorId }, pp, now, pause) {
  const page = pp.currentPage;
  if (!String(page.name).startsWith('E2E')) throw new Error('open a page whose name starts with E2E');
  let colour = list(pp.library.local.colors).find((c) => c.id === colorId);
  if (colorId && !colour) throw new Error('library colour not found');
  const shapes = inBlock(pp, true, () => {
    if (!colour) {
      colour = pp.library.local.createColor();
      colour.name = 'E2E stroke';
      colour.color = '#d92d20';
    }
    return Array.from({ length: count }, (_, i) => {
      const r = pp.createRectangle();
      r.name = `E2E stroke ${i}`;
      r.x = (i % 10) * 120;
      r.y = Math.floor(i / 10) * 80;
      r.strokes = [{ strokeColor: colour.color, strokeOpacity: 1, strokeWidth: 4, strokeStyle: 'dashed', strokeAlignment: 'outer' }];
      return r;
    });
  });
  await pause(100);
  const before = shapes.map(strokeOf);
  const expects = shapes.map(() => [{ property: 'stroke', index: 0, color: colour.color, opacity: 1 }]);
  const t0 = now();
  const block = pp.history.undoBlockBegin();
  let result;
  try {
    const targets = shapes.map((r) => ({ type: 'layer', id: r.id }));
    result = await runCheckedWrites(pp, FIX_KINDS['link-colour'], { targets, expects, args: { colour } });
  } finally {
    pp.history.undoBlockFinish(block);
  }
  const ms = now() - t0;
  const after = shapes.map(strokeOf);
  return ok({ colorId: colour.id, ids: shapes.map((r) => r.id), ...result, linked: after.filter((a) => a.ref === colour.id).length, before, after, ms });
}

/** The trials of SRS-25 T-5 run on test files only. */
function testFileOnly(pp) {
  if (!String(pp.currentFile?.name ?? '').startsWith('E2E')) throw new Error('only on a file whose name starts with "E2E"');
}

/** SRS-25 T-5: the baseline with no time limit, by part, and whether the 300 ms of a turn would hold it. */
function dsBaseline(p, pp) {
  testFileOnly(pp);
  const parts = {};
  takeDsBaseline(Infinity, (name, ms) => { parts[name] = ms; });
  const { ms, complete } = handleReadDs({ part: 'baseline' }).payload;
  const beforeValidate = (parts.names ?? 0) + (parts.tokens ?? 0) + (parts.extras ?? 0);
  // validate() does not start with less than 150 ms left of the 300
  return ok({ parts, ms, complete: !!complete, within300: !!complete && ms <= 300 && beforeValidate <= 150 });
}

const DS_COMPONENTS = {
  home: ['Component 1', 'button / Primary', 'Button / Secondary', 'Card / Product'],
  screen: ['Badge / New', 'Avatar / Small'],
  other: ['Tag / Sale'],
};
const DS_COLOURS = [
  ['Brand / Primary 500', '#2563eb'], ['Brand / Primary 500', '#1d4ed8'], ['Brand / Blue', '#2563eb'],
  ['Text / Primary', '#111827'], ['Border / Strong', '#111827'],
];
const DS_SETS = {
  primitives: [
    ['color.brand.500', '#2563eb'], ['color.grey.900', '#111111'], ['color.grey.600', '#4b5563'], ['color.white', '#ffffff'],
    ['color.action.primary', '{color.brand.550}'], ['color.a', '{color.b}'], ['color.b', '{color.a}'],
    ['color.formula', '{color.brand.500} * 2'],
  ],
  light: [['color.surface.default', '{color.white}'], ['color.text.secondary', '{color.grey.600}']],
  // 2.4 to 1
  dark: [['color.surface.default', '{color.grey.900}'], ['color.text.secondary', '#525252']],
};

/** SRS-25 §7 item 1: what code can make of the file "E2E health". What Penpot refuses is named, to do by hand. */
async function dsFixture(p, pp, now, pause) {
  testFileOnly(pp);
  if (list(pp.library.local.components).length) throw new Error('the file already has components');
  const made = { components: 0, colours: 0, textStyles: 0, tokens: 0, themes: 0 };
  const failed = [];
  const attempt = (what, body) => {
    try {
      return body();
    } catch (e) {
      failed.push(`${what}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 160));
      return null;
    }
  };
  const board = (name, x, y, width, height) => {
    const b = pp.createBoard();
    b.name = name;
    b.x = x;
    b.y = y;
    b.resize(width, height);
    return b;
  };
  const components = (parent, names) => names.forEach((name, i) => attempt(name, () => {
    const b = board(name, parent.x + 20 + i * 100, parent.y + 20, 80, 40);
    parent.appendChild(b);
    pp.library.local.createComponent([b]);
    made.components += 1;
  }));

  const first = pp.currentPage;
  components(board('COMPONENTS', 0, 0, 440, 100), DS_COMPONENTS.home);
  components(board('Checkout', 0, 200, 440, 300), DS_COMPONENTS.screen);
  const other = pp.createPage();
  other.name = 'Other';
  await pp.openPage(other, false);
  await pause(300);
  components(board('Promo', 0, 0, 240, 200), DS_COMPONENTS.other);
  await pp.openPage(first, false);
  await pause(300);

  for (const [name, color] of DS_COLOURS) {
    attempt(name, () => {
      Object.assign(pp.library.local.createColor(), { name, color });
      made.colours += 1;
    });
  }
  for (const name of ['Body / Regular', 'Heading / H1']) {
    attempt(name, () => {
      pp.library.local.createTypography().name = name;
      made.textStyles += 1;
    });
  }
  const catalog = pp.library.local.tokens;
  const sets = {};
  for (const [setName, tokens] of Object.entries(DS_SETS)) {
    sets[setName] = attempt(setName, () => addSetCompat(catalog, setName, setName !== 'dark'));
    if (!sets[setName]) continue;
    for (const [name, value] of tokens) {
      attempt(`${setName} ${name}`, () => {
        addTokenCompat(sets[setName], 'color', name, value);
        made.tokens += 1;
      });
    }
  }
  for (const name of ['light', 'dark']) {
    attempt(`theme ${name}`, () => {
      const theme = catalog.addTheme({ group: 'mode', name });
      theme.addSet(sets.primitives);
      theme.addSet(sets[name]);
      if (name === 'light') theme.toggleActive();
      made.themes += 1;
    });
  }
  return ok({ ...made, failed, byHand: 'Delete the main of one component on the canvas and note what Penpot keeps.' });
}

// ---------- SRS-25 part 3: a file to move, the record of a half-done move, and boxes to compare ----------

function newBoard(pp, name, x, y, width, height) {
  const board = pp.createBoard();
  board.name = name;
  board.resize(width, height);
  board.x = x;
  board.y = y;
  return board;
}

/** A main at this spot of the page, with one layer, not yet in any board. */
function newMain(pp, name, x, y) {
  const board = newBoard(pp, name, x, y, 120, 40);
  const layer = pp.createRectangle();
  layer.resize(100, 24);
  layer.x = x + 10;
  layer.y = y + 8;
  board.appendChild(layer);
  pp.library.local.createComponent([board]);
  return board;
}

async function newPage(pp, name) {
  const page = pp.createPage();
  page.name = name;
  await pp.openPage(page, false);
  return page;
}

/** A copy of each component on the open page, in a row. */
const copiesHere = (components) => components.forEach((component, i) => {
  const copy = component.instance();
  copy.x = (i % 6) * 160;
  copy.y = 600 + Math.floor(i / 6) * 80;
});

/** The file of plan 5.4: units at home on one page, five mains in screens on another, copies on a third. */
async function pagesFixture(pp, home, componentsOf) {
  const units = ['Button / Primary', 'Button / Secondary', 'Button / Ghost'].map((name, i) => {
    const main = newMain(pp, name, -780, 20 + i * 60);
    home.appendChild(main);
    return main;
  });
  await newPage(pp, 'Screens');
  const screen = newBoard(pp, 'Checkout', 0, 0, 600, 500);
  for (let i = 0; i < 5; i += 1) {
    const main = newMain(pp, `Card / Item ${i + 1}`, 20, 20 + i * 70);
    screen.appendChild(main);
    units.push(main);
  }
  const components = units.map(componentsOf);
  await newPage(pp, 'Uses');
  copiesHere(components);
  return units.length;
}

/** 12 strays in a plain, a flex and a grid screen and loose on the page, with copies on three pages. */
async function strayFixture(pp, componentsOf) {
  const plain = newBoard(pp, 'Screen plain', 0, 0, 600, 500);
  const flex = newBoard(pp, 'Screen flex', 700, 0, 700, 200);
  flex.addFlexLayout().dir = 'row';
  const gridBoard = newBoard(pp, 'Screen grid', 1500, 0, 600, 300);
  const grid = gridBoard.addGridLayout();
  for (let i = 0; i < 2; i += 1) {
    grid.addRow('flex', 1);
    grid.addColumn('flex', 1);
  }
  const units = [];
  const unit = (name, x, y) => {
    const main = newMain(pp, name, x, y);
    units.push(main);
    return main;
  };
  const variants = Array.from({ length: 6 }, (_, i) => newMain(pp, `Chip / State ${i + 1}`, 20 + (i % 3) * 140, 300 + Math.floor(i / 3) * 60));
  const set = pp.createVariantFromComponents(variants);
  plain.appendChild(set);
  units.push(set);
  for (const [i, name] of ['Card / Base', 'Card / Locked', 'Input / Text'].entries()) plain.appendChild(unit(name, 20, 20 + i * 70));
  units[2].blocked = true;
  const buttons = ['Primary', 'Secondary', 'Ghost', 'Linked'].map((name, i) => unit(`Button / ${name}`, 720 + i * 140, 20));
  for (const button of buttons) flex.appendChild(button);
  buttons[3].addInteraction('click', { type: 'navigate-to', destination: plain });
  for (const [i, name] of ['Avatar / Small', 'Avatar / Large', 'Badge / New'].entries()) {
    grid.appendChild(unit(name, 1500, 0), 1 + Math.floor(i / 2), 1 + (i % 2));
  }
  unit('Icon / Loose', 0, 800);
  const components = units.map(componentsOf);
  copiesHere(components);
  for (const name of ['Copies A', 'Copies B']) {
    await newPage(pp, name);
    copiesHere(components);
  }
  return units.length;
}

// SRS-36 section 5: one screen per shape. A grid is [rows, columns], a main or a box [row, column, spans].
const G22 = [[1, 1], [1, 2], [2, 1]];
export const TRY_SHAPES = {
  g22: { grid: [2, 2], mains: G22 },
  g22full: { grid: [2, 2], mains: G22, boxes: [[2, 2]] },
  g13: { grid: [1, 3], mains: [[1, 1], [1, 2], [1, 3]] },
  g33: { grid: [3, 3], mains: [[1, 1], [2, 2], [3, 1]], boxes: [[1, 3]] },
  gspan: { grid: [2, 3], mains: [[1, 1, { columnSpan: 2 }], [1, 3], [2, 1]], boxes: [[2, 2, { columnSpan: 2 }]] },
  flexfill: { flex: 3, fill: true },
  flextext: { flex: 3, text: true },
  plain: { plain: 2 },
};

async function shapesFixture(pp, shapes, componentsOf) {
  const units = [];
  const screens = shapes.map((shape, i) => {
    const spec = TRY_SHAPES[shape];
    if (!spec) throw new Error(`unknown shape ${shape}`);
    const id = `S${String(i + 1).padStart(2, '0')}`;
    const screen = newBoard(pp, `${id} ${shape}`, 1500, i * 400, spec.flex ? 700 : 600, spec.plain ? 200 : 300);
    const names = [];
    const main = (x, y) => {
      names.push(`${id} / ${'abc'[names.length]}`);
      const unit = newMain(pp, names.at(-1), x, y);
      units.push(unit);
      return unit;
    };
    const box = (name) => {
      const rect = pp.createRectangle();
      rect.name = name;
      rect.resize(100, 24);
      return rect;
    };
    if (spec.grid) {
      const grid = screen.addGridLayout();
      for (let n = 0; n < spec.grid[0]; n += 1) grid.addRow('flex', 1);
      for (let n = 0; n < spec.grid[1]; n += 1) grid.addColumn('flex', 1);
      const seat = (shaped, [r, c, spans]) => {
        grid.appendChild(shaped, r, c);
        if (spans) Object.assign(shaped.layoutCell, spans);
      };
      // in cell order, so that a span is set before the next cell is taken
      const cells = [...spec.mains.map((cell) => ({ cell })), ...(spec.boxes ?? []).map((cell) => ({ cell, box: true }))]
        .sort((a, b) => a.cell[0] - b.cell[0] || a.cell[1] - b.cell[1]);
      for (const { cell, box: isBox } of cells) seat(isBox ? box('box') : main(1500, i * 400), cell);
    } else if (spec.flex) {
      screen.addFlexLayout().dir = 'row';
      for (let n = 0; n < spec.flex; n += 1) {
        const unit = main(1520 + n * 140, i * 400 + 20);
        if (spec.text) {
          const text = pp.createText(`Label ${n + 1}`);
          text.growType = 'auto-width';
          text.x = unit.x + 10;
          text.y = unit.y + 8;
          unit.appendChild(text);
        }
        screen.appendChild(unit);
        if (spec.fill && n === 1) unit.layoutChild.horizontalSizing = 'fill';
      }
      if (spec.fill) {
        const fill = box('fill');
        screen.appendChild(fill);
        fill.layoutChild.horizontalSizing = 'fill';
      }
    } else {
      for (let n = 0; n < spec.plain; n += 1) screen.appendChild(main(1520, i * 400 + 20 + n * 70));
    }
    return { id: screen.id, name: screen.name, shape, mains: names };
  });
  const components = units.map(componentsOf);
  await newPage(pp, 'Copies A');
  copiesHere(components);
  return { units: units.length, screens };
}

async function moveFixture({ plain = false, pages = false, shapes }, pp) {
  testFileOnly(pp);
  const first = pp.currentPage;
  first.name = pages ? 'Design system' : 'E2E move';
  const size = shapes ? 1200 : 600;
  const home = newBoard(pp, 'COMPONENTS', -800, 0, size, size);
  if (!plain) {
    const flex = home.addFlexLayout();
    flex.dir = 'row';
    flex.wrap = 'wrap';
  }
  // the home is this board by choice: the screens with mains would else count as the file's own structure
  pp.currentFile.setSharedPluginData(SKILLS_NAMESPACE, DS_HOME_KEY, JSON.stringify({ v: 1, home: { pageId: first.id, boardId: home.id } }));
  // the component of a main, or of the first variant of a set: instance() places a copy of it
  const componentsOf = (main) => (main.isVariantContainer?.() ? main.variants.variantComponents()[0] : main.component());
  const built = shapes ? await shapesFixture(pp, shapes, componentsOf)
    : { units: pages ? await pagesFixture(pp, home, componentsOf) : await strayFixture(pp, componentsOf) };
  await pp.openPage(first, false);
  return ok({ ...built, homeId: home.id, pageId: first.id });
}

/** The state a put-back that failed leaves: a copy beside its main, and the lock. */
function moveRecord({ unitId, other = false }, pp) {
  testFileOnly(pp);
  const main = pp.currentPage.getShapeById(unitId);
  const component = main?.component?.();
  if (!component) throw new Error('main not found on the open page');
  const copy = component.instance();
  main.parent.appendChild(copy);
  const by = other ? 'someone-else' : pp.currentUser.sessionId;
  const lock = buildLock(pp, { run: `move-${Date.now()}`, ver: null, units: [{ id: unitId, homeId: null }] });
  lock.by = by;
  lock.units[0].copy = copy.id;
  writeLock(pp, lock);
  return ok({ copyId: copy.id });
}

/** The box of every layer of a page (the open one when none is named). */
function measure({ pageId }, pp) {
  const page = pageId ? list(pp.currentFile.pages).find((x) => x.id === pageId) : pp.currentPage;
  if (!page) throw new Error('page not found');
  const boxes = [];
  const visit = (shape) => {
    boxes.push({ id: shape.id, name: shape.name, parent: shape.parent?.id ?? null, x: shape.x, y: shape.y, w: shape.width, h: shape.height });
    for (const child of list(shape.children)) visit(child);
  };
  for (const child of list(page.root.children)) visit(child);
  return ok({ pageId: page.id, boxes });
}

/** SRS-25 section 7.3: how the plugin logs the next moves; the page of an armed `open-page` by its name. */
function moveLog({ mode, arm }, pp, now, pause, timers) {
  testFileOnly(pp);
  let armed = arm ?? null;
  if (armed?.pageName) {
    const page = list(pp.currentFile.pages).find((x) => x.name === armed.pageName);
    if (!page) throw new Error('page not found');
    armed = { ...armed, pageId: page.id };
  }
  configureMoveLog({ mode, arm: armed, now, setTimeout: timers.setTimeout });
  return ok({ mode: mode ?? 'off' });
}

/** SRS-25 LOG-4: the record of a move and where its layers are, on any page. Or the layers of `ids`. Reads only. */
function moveState({ ids }, pp) {
  testFileOnly(pp);
  const record = pp.currentFile.getSharedPluginData(SKILLS_NAMESPACE, DS_MOVE_KEY) || null;
  const seen = (id) => {
    const found = findShapeAnywhere(id);
    return found ? { pageId: found.page.id, page: found.page.name, ...row(found.shape) } : null;
  };
  if (ids) return ok({ record, open: pp.currentPage.id, layers: ids.map((id) => ({ id, at: seen(id) })) });
  if (!record) return ok({ record, open: pp.currentPage.id });
  const units = parseLock(record)?.units ?? [];
  const { c, copy, s } = units.find((u) => u.st === 'moving') ?? units[0] ?? {};
  const main = allComponents(pp.library.local).find((x) => x.id === c)?.mainInstance();
  const screen = s ? findShapeAnywhere(s)?.shape : null;
  return ok({
    record,
    open: pp.currentPage.id,
    copy: seen(copy),
    main: main ? seen(main.id) : null,
    screen: s ? seen(s) : null,
    children: list(screen?.children).map((x) => seen(x.id)),
  });
}

// ---------- SRS-36 section 5 (T-9): the reading of a screen, the variants, the kicks and the save of the lock ----------

const seen = (s) => {
  if (!s) return null;
  const component = s.component?.();
  return {
    ...row(s),
    name: component ? [component.path, component.name].filter(Boolean).join(' / ') : s.name,
    main: !!component && !!s.isComponentMainInstance(),
    position: s.layoutCell?.position ?? null,
  };
};

/** A screen (by id, or by its name or the first word of it) and the home, with their children. Reads only. */
function moveScreen({ id, name }, pp) {
  testFileOnly(pp);
  const { home } = JSON.parse(pp.currentFile.getSharedPluginData(SKILLS_NAMESPACE, DS_HOME_KEY));
  const page = list(pp.currentFile.pages).find((x) => x.id === home.pageId);
  const screen = id ? page.getShapeById(id)
    : list(page.root.children).find((c) => c.name === name || c.name.startsWith(`${name} `));
  if (!screen) throw new Error('screen not found');
  const board = page.getShapeById(home.boardId);
  return ok({
    pageId: page.id,
    screen: seen(screen),
    children: list(screen.children).map(seen),
    home: seen(board),
    homeChildren: list(board?.children).map(seen),
  });
}

/** One kick on one of the two boards after a fault; `child` is the main in the home or the copy in the screen. */
function kickBoard(kick, parent, child, isHome, box) {
  if (kick === 'same') {
    const { dir } = parent.flex ?? {};
    if (parent.flex) parent.flex.dir = dir;
    else if (parent.grid) KICKS.track(parent);
  } else if (kick === 'cells') {
    if (parent.grid) KICKS.cells(parent);
  } else if (kick === 'gap') {
    if (parent.grid) KICKS.gap(parent);
    else if (parent.flex) {
      const gap = parent.flex.rowGap ?? 0;
      parent.flex.rowGap = gap + 1;
      parent.flex.rowGap = gap;
    }
  } else if (kick === 'seat') {
    if (parent.grid) return KICKS.seat(parent);
    if (!child) return;
    const index = child.parentIndex;
    parent.appendChild(child);
    if (child.parentIndex !== index) child.setParentIndex(index);
    if (child.parentIndex < index) child.setParentIndex(index + 1);
  } else if (kick === 'place' && child) {
    if (!isHome) {
      child.x = box.x;
      child.y = box.y;
    } else if (!parent.flex && !parent.grid) {
      const others = list(parent.children).filter((c) => c.id !== child.id);
      const spot = landing(parent, others, child, new Set());
      if (spot.grow) parent.resize(spot.grow.width, spot.grow.height);
      child.x = spot.x;
      child.y = spot.y;
    }
  }
}

/** D-B and D-C (try H): one kick on the home and on the screen, in one undo step, then the layout. */
async function moveKick({ kick, unitId, copyId, homeId, screenId, box }, pp) {
  testFileOnly(pp);
  if (!['wait', 'same', 'cells', 'seat', 'place', 'gap'].includes(kick)) throw new Error('unknown kick');
  const page = pp.currentPage;
  const at = (id) => (id ? page.getShapeById(id) : null);
  const errors = [];
  withNaturalOrder(pp, () => inBlock(pp, true, () => {
    for (const [boardId, childId, isHome] of [[homeId, unitId, true], [screenId, copyId, false]]) {
      try {
        const parent = at(boardId);
        const child = at(childId);
        if (parent) kickBoard(kick, parent, child?.parent?.id === boardId ? child : null, isHome, box);
      } catch (e) {
        errors.push(`${isHome ? 'home' : 'screen'}: ${String(e?.message ?? e)}`);
      }
    }
  }));
  const layout = await waitForLayout(2000, pp);
  return ok({
    errors,
    layout,
    main: seen(at(unitId)),
    copy: seen(at(copyId)),
    homeChildren: list(at(homeId)?.children).map(seen),
    children: list(at(screenId)?.children).map(seen),
  });
}

const SAVE_KEY = 'e2e.save';

/** FR-1.2 (try I): how long Penpot takes to say that a lock of about 1 KB is saved. */
async function moveSave({ n = 5 }, pp, now) {
  testFileOnly(pp);
  const write = (i) => pp.currentFile.setSharedPluginData(SKILLS_NAMESPACE, SAVE_KEY, `${now()}-${i}-${'x'.repeat(1000)}`);
  const timed = async (wait) => {
    const t = now();
    let result = 'ok';
    try {
      if (typeof pp.waitForSave !== 'function') result = 'missing';
      else await wait();
    } catch (e) {
      result = String(e?.code ?? e?.message ?? e).slice(0, 80);
    }
    return { ms: now() - t, result };
  };
  const raw = () => timed(() => pp.waitForSave(5000));
  const rounds = [];
  const layer = list(pp.currentPage.root.children)[0];
  const name = layer?.name;
  try {
    for (let i = 0; i < n; i += 1) {
      write(i);
      rounds.push(await raw());
    }
    const idle = await raw();
    let afterLayer = null;
    if (layer) {
      layer.name = `${name} .`;
      afterLayer = await raw();
      layer.name = name;
    }
    write(n);
    const saved = await timed(async () => {
      if (!await savedByPenpot(5000, pp)) throw new Error('rolled back');
    });
    return ok({ rounds, idle, afterLayer, saved });
  } finally {
    pp.currentFile.setSharedPluginData(SKILLS_NAMESPACE, SAVE_KEY, '');
  }
}

// ---------- SRS-25 later items: trials U-9, T-4a, T-7 and TR-U ----------

const KINDS = { component: allComponents, colour: (l) => list(l.colors), typography: (l) => list(l.typographies) };

/** U-9, T-4a: writes `name` or `path` of assets (`id` may be a list) in one undo block. With neither it only reads. */
async function assetEdit({ assetType, id, name, path, shapeIds = [], waitMs = 500 }, pp, now, pause) {
  testFileOnly(pp);
  const ids = [id].flat();
  const find = () => ids.map((i) => {
    const a = KINDS[assetType](pp.library.local).find((x) => x.id === i);
    if (!a) throw new Error('asset not found');
    return a;
  });
  const read = () => find().map((a) => ({
    id: a.id, name: a.name, path: a.path,
    ...(a.isVariant?.() ? { set: a.variants.id, props: { ...a.variantProps }, siblings: list(a.variants.variantComponents()).map((c) => [c.id, c.path, c.name]) } : {}),
  }));
  // the layers that use them, on any page
  const uses = () => shapeIds.map((i) => {
    const s = findShapeAnywhere(i)?.shape;
    return s && { name: s.name, component: s.component?.()?.id, copy: s.isComponentCopyInstance?.(), fill: s.fills?.[0]?.fillColor, ref: s.fills?.[0]?.fillColorRefId, style: s.typographyRefId, font: s.fontSize };
  });
  const out = { before: read(), usesBefore: uses() };
  if (name !== undefined || path !== undefined) {
    const t0 = now();
    inBlock(pp, true, () => {
      for (const a of find()) {
        if (name !== undefined) a.name = name;
        if (path !== undefined) a.path = path;
      }
      out.atOnce = read();
    });
    out.ms = now() - t0;
    await pause(waitMs);
    out.after = read();
    out.usesAfter = uses();
  }
  return ok(out);
}

/** T-7: what a connected library lets the plugin read, as counts. Without an id it lists the libraries. */
function libraryRead({ libraryId }, pp, now) {
  if (!libraryId) return ok({ libraries: list(pp.library.connected).map((l) => l.id) });
  const lib = libraryOf(pp, libraryId);
  const t0 = now();
  const { parts, truncated } = readLibraryParts(lib);
  const out = { truncated };
  // per part: how many, and how many of them have each field filled
  for (const [part, { items, error }] of Object.entries(parts)) {
    const filled = {};
    for (const item of items ?? []) {
      for (const [k, v] of Object.entries(item)) if (v !== null && v !== '') filled[k] = (filled[k] ?? 0) + 1;
    }
    out[part] = error ?? { n: items.length, filled };
  }
  const count = (read) => {
    try {
      return list(read()).length;
    } catch (e) {
      return e.message;
    }
  };
  out.sets = count(() => lib.tokens.sets);
  out.themes = count(() => lib.tokens.themes);
  out.ms = now() - t0;
  return ok(out);
}

/** TR-U: every layer of every page in steps, reading what "Not used in this file" needs. */
async function usesRead({ workMs = 12 }, pp, now, pause) {
  const out = { layers: 0, steps: 0, longestStepMs: 0, components: 0, colours: 0, tokens: 0, mixed: 0, mixedRead: 0, failed: 0 };
  const found = { components: new Set(), colours: new Set(), tokens: new Set() };
  const stop = watchTab(now, pause);
  const t0 = now();
  const left = list(pp.currentFile.pages).map((p) => () => [p.root]);
  while (left.length) {
    const s0 = now();
    while (left.length && now() - s0 < workMs) {
      try {
        const next = left.pop();
        if (typeof next === 'function') {
          left.push(...list(next()[0].children));
          continue;
        }
        out.layers += 1;
        if (next.isComponentHead?.() && !next.isComponentMainInstance()) found.components.add(next.component()?.id);
        if (!Array.isArray(next.fills) && next.type === 'text') {
          out.mixed += 1;
          const ranged = next.getRange(0, 1).fills;
          if (Array.isArray(ranged)) out.mixedRead += 1;
        }
        for (const f of list(Array.isArray(next.fills) ? next.fills : [])) if (f.fillColorRefId) found.colours.add(f.fillColorRefId);
        for (const f of list(next.strokes)) if (f.strokeColorRefId) found.colours.add(f.strokeColorRefId);
        for (const name of Object.values(next.tokens ?? {})) found.tokens.add(name);
        left.push(...list(next.children));
      } catch (e) {
        out.failed += 1;
        out.error ??= e.message;
      }
    }
    out.longestStepMs = Math.max(out.longestStepMs, now() - s0);
    out.steps += 1;
    await pause(0);
  }
  out.ms = now() - t0;
  out.longestBlockMs = await stop();
  for (const k in found) out[k] = found[k].size;
  return ok(out);
}

const OPS = {
  'asset-edit': assetEdit,
  'library-read': libraryRead,
  'uses-read': usesRead,
  'ds-move-screen': moveScreen,
  'ds-move-kick': moveKick,
  'ds-move-save': moveSave,
  'ds-move-log': moveLog,
  'ds-move-state': moveState,
  'ds-baseline': dsBaseline,
  'ds-testfile': (p, pp) => { testFileOnly(pp); return ok({}); },
  // on for a test file only; `was` puts it back
  'ds-move-switch': ({ on }, pp) => { if (on) testFileOnly(pp); return ok({ was: switchRelocation(on) }); },
  'ds-fixture': dsFixture,
  'ds-move-fixture': moveFixture,
  'ds-record': moveRecord,
  'ds-measure': measure,
  'tokens-of': tokensOf,
  'link-stroke': linkStroke,
  file: (p, pp) => ok({ fileId: pp.currentFile?.id ?? null, revn: pp.currentFile?.revn ?? null, pageId: pp.currentPage?.id ?? null }),
  pages: (p, pp) => ok({ open: pp.currentPage.id, pages: list(pp.currentFile.pages).map((x) => ({ id: x.id, name: x.name })) }),
  'create-page': (p, pp) => {
    const page = pp.createPage();
    page.name = String(p.name ?? 'E2E page');
    return ok({ id: page.id });
  },
  'open-page': async (p, pp) => {
    const page = list(pp.currentFile.pages).find((x) => x.id === p.id);
    if (!page) throw new Error('page not found');
    await pp.openPage(page, false);
    return ok({ open: pp.currentPage.id });
  },
  move,
  'apply-token': applyToken,
  'use-token': useToken,
  'text-style': textStyle,
  build,
  'image-fill': imageFill,
  comment,
  comments: async (p, pp) => ok({ threads: await threads(pp) }),
  'read-mains': readMains,
  validate,
  baseline,
  'record-read': (p, pp) => ok({ record: pp.currentFile.getPluginData(RECORD_KEY) || null }),
  'record-write': (p, pp) => {
    pp.currentFile.setPluginData(RECORD_KEY, String(p.value ?? ''));
    return ok({ record: pp.currentFile.getPluginData(RECORD_KEY) || null });
  },
  'save-version': async (p, pp) => {
    const v = await pp.currentFile.saveVersion(String(p.label ?? 'E2E version'));
    return ok({ saved: !!v });
  },
  // Penpot reloads the file: the reply may never arrive
  'restore-version': async (p, pp) => {
    const v = list(await pp.currentFile.findVersions()).find((x) => x.label === p.label);
    if (!v) throw new Error('version not found');
    await v.restore();
    return ok({ restored: true });
  },
};

/** `timers` are plugin.js's private ones: hardening deletes the global timers. Never throws. */
export async function handleTrialsProbe(payload, pp, now, timers) {
  const { op, ...args } = payload ?? {};
  try {
    if (!Object.hasOwn(OPS, op)) return { success: false, message: `Unknown trial op ${op}` };
    const pause = (ms) => new Promise((resolve) => { timers.setTimeout(resolve, ms); });
    return await OPS[op](args, pp, now, pause, timers);
  } catch (e) {
    return { success: false, message: e instanceof Error ? e.message : String(e) };
  }
}
