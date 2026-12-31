// E2E-only (trials of SRS-25 section 7.1 and SRS-26 section 7). The few steps an ad-hoc script may not
// do: pages, plugin data, versions, building a large test library and timed reads of it. Production
// builds drop this whole module, so it has no top-level side effects. It imports the code the product runs:
// the checked write, the token writes and the baseline of the design system check.
//
// It writes only what an op names. Replies hold ids, counts, times and error codes.

import { runCheckedWrites } from './checkedWrite';
import { FIX_KINDS } from './fixKinds';
import { handleReadDs, takeDsBaseline } from './dsReads';
import { addSetCompat, addTokenCompat } from './drawHandlers/tokenHandlers';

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

const OPS = {
  'ds-baseline': dsBaseline,
  'ds-fixture': dsFixture,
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
    return await OPS[op](args, pp, now, pause);
  } catch (e) {
    return { success: false, message: e instanceof Error ? e.message : String(e) };
  }
}
