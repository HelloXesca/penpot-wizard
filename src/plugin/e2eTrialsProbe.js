// E2E-only (trials of SRS-25 section 7.1 and SRS-26 section 7). The few steps an ad-hoc script may not
// do: pages, plugin data, versions, building a large test library and timed reads of it. Production
// builds drop this whole module, so it has no top-level side effects. It imports the code the product runs: the
// names of the record of a move.
//
// It writes only what an op names. Replies hold ids, counts, times and error codes.

import { withNaturalOrder } from './beautyTree';
import { DS_HOME_KEY, DS_MOVE_KEY, SKILLS_NAMESPACE } from './skillHandlers';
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
  if (!String(page.name).startsWith('E2E')) throw new Error('open an E2E page');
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
    for (const s of shapes) typography.applyToText(s);
    out.applyMs = now() - t0;
    out.atOnce = snapshot();
  });
  out.layoutMs = now() - t0;
  await pause(waitMs);
  out.longestBlockMs = await stop();
  out.after = snapshot();
  return ok(out);
}

/** The trials of SRS-25 T-5 run on test files only. */
function testFileOnly(pp) {
  if (!String(pp.currentFile?.name ?? '').startsWith('E2E')) throw new Error('only on a file whose name starts with "E2E"');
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

const OPS = {
  'ds-move-screen': moveScreen,
  'ds-move-kick': moveKick,
  'ds-move-save': moveSave,
  'ds-move-log': moveLog,
  'ds-move-state': moveState,
  'ds-testfile': (p, pp) => { testFileOnly(pp); return ok({}); },
  // on for a test file only; `was` puts it back
  'ds-move-switch': ({ on }, pp) => { if (on) testFileOnly(pp); return ok({ was: switchRelocation(on) }); },
  'ds-move-fixture': moveFixture,
  'ds-record': moveRecord,
  'ds-measure': measure,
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
  'text-style': textStyle,
  build,
  validate,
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
