// E2E-only (SRS-36 section 5, T-9, plan part 6.10): variants of a unit of a move, to find what keeps a grid in place.
// A user build drops it, so it has no top-level side effects. All switches off gives back the very same kind and wait.
import { withNaturalOrder } from './beautyTree';
import { cellOf } from './dsReads';
import { savedByPenpot, waitForLayout } from './layoutWait';
import { row } from './moveLog';
import { appendToCell } from './utils';

const POLL_MS = 50;
const STILL_MS = 2000;
const REPEAT_MS = 100;
// not known: whether setRow and setColumn count from 0; a track that changes at a try says it does not
const TRACK_BASE = 0;
const SPANS = ['row', 'column', 'rowSpan', 'columnSpan'];

let config = { v: null };
let notes = [];

export function configureMoveTry({ v = {}, setTimeout, now } = {}) {
  const { wait = 'A', kick = null, order = null, place = false, save = false } = v;
  const known = ['A', 'B', 'B0', 'C', 'D', 'E'].includes(wait) && [null, 'cells', 'track', 'seat', 'gap'].includes(kick)
    && [null, 'copy-first', 'park'].includes(order);
  if (!known) throw new Error('unknown variant');
  const on = wait !== 'A' || kick || order || place || save;
  config = { v: on ? { wait, kick, order, place: !!place, save: !!save } : null, setTimeout, now };
  notes = [];
}
export function resetMoveTry() {
  config = { v: null };
  notes = [];
}
/** Per unit since the variant was set: polls, repeats, raw wait results, time of the save, errors, what did not apply. */
export const moveTryNotes = () => notes;

const celled = (parent) => Array.from(parent.children ?? []).filter((c) => c.layoutCell?.row && !c.layoutChild?.absolute);

/** The first area of this size that no child covers, or null. */
export function freeCell(parent, rowSpan = 1, columnSpan = 1) {
  const taken = new Set();
  for (const child of celled(parent)) {
    const at = child.layoutCell;
    for (let r = 0; r < (at.rowSpan ?? 1); r += 1) for (let c = 0; c < (at.columnSpan ?? 1); c += 1) taken.add(`${at.row + r},${at.column + c}`);
  }
  const free = (r, c) => Array.from({ length: rowSpan * columnSpan }, (_, i) => `${r + Math.floor(i / columnSpan)},${c + (i % columnSpan)}`)
    .every((key) => !taken.has(key));
  for (let r = 1; r + rowSpan - 1 <= (parent.grid.rows?.length ?? 0); r += 1) {
    for (let c = 1; c + columnSpan - 1 <= (parent.grid.columns?.length ?? 0); c += 1) if (free(r, c)) return { row: r, column: c };
  }
  return null;
}

function setIndex(shape, index) {
  if (shape.parentIndex === index) return;
  shape.setParentIndex(index);
  if (shape.parentIndex < index) shape.setParentIndex(index + 1);
}

/** Writes that leave a grid as it was, from the most harmless. `skip` is a child that is not seated again. */
export const KICKS = {
  cells(parent) {
    // without the "skip if equal" test of the move
    for (const child of celled(parent)) {
      for (const key of SPANS) {
        const value = child.layoutCell[key];
        if (value != null) child.layoutCell[key] = value;
      }
    }
  },
  track(parent) {
    const { grid } = parent;
    Array.from(grid.rows).forEach((t, i) => grid.setRow(i + TRACK_BASE, t.type, t.value));
    Array.from(grid.columns).forEach((t, i) => grid.setColumn(i + TRACK_BASE, t.type, t.value));
  },
  seat(parent, skip) {
    const order = Array.from(parent.children).sort((a, b) => a.parentIndex - b.parentIndex);
    const cells = celled(parent).map((child) => [child, cellOf(child.layoutCell)]);
    const write = (child, cell) => SPANS.forEach((key) => {
      if (cell[key] && child.layoutCell[key] !== cell[key]) child.layoutCell[key] = cell[key];
    });
    for (const [child, cell] of cells) {
      if (child.id === skip) continue;
      parent.grid.appendChild(child, cell.row, cell.column);
      write(child, cell);
    }
    // a seat can have pushed another one on
    cells.forEach(([child, cell]) => write(child, cell));
    order.forEach(setIndex);
  },
  gap(parent) {
    const { grid } = parent;
    const gap = grid.rowGap ?? 0;
    grid.rowGap = gap + 1;
    grid.rowGap = gap;
  },
};

const get = (pp, id, pageId) => {
  const page = (pageId && Array.from(pp.currentFile.pages).find((p) => p.id === pageId)) || pp.currentPage;
  return id === page.root?.id ? page.root : page.getShapeById(id);
};

const pause = (ms) => new Promise((resolve) => { config.setTimeout(resolve, ms); });
const now = () => (config.now ?? Date.now)();

/** C and D: until two readings of the screen's children are equal, at most 2 s. */
async function still(pp, made, note) {
  const read = () => withNaturalOrder(pp, () => JSON.stringify(Array.from(get(pp, made.unit.parentId, made.page).children ?? [], row)));
  const start = now();
  let last = read();
  while (now() - start < STILL_MS) {
    await pause(POLL_MS);
    const next = read();
    note.polls += 1;
    if (next === last) return;
    last = next;
  }
}

function inPlace(pp, { copyId, box, page }) {
  const copy = copyId && get(pp, copyId, page);
  return !copy || ['x', 'y', 'width', 'height'].every((k) => Math.abs(copy[k] - box[k]) <= 0.5);
}

/** G: the steps before and after the unchanged write. What it returns runs after it, also when it threw. */
function around(order, pp, target, expects, made, note) {
  const unit = get(pp, target.id);
  const parent = unit?.parent;
  if (!order || !parent?.grid) return { expects, after: () => {} };
  const none = () => {
    note.na.push(order);
    return { expects, after: () => {} };
  };
  if (order === 'copy-first') {
    const component = !unit.isVariantContainer?.() && unit.component?.();
    const free = freeCell(parent);
    if (!component || !free) return none();
    const index = unit.parentIndex;
    const copy = component.instance();
    appendToCell(parent.grid, copy, free.row, free.column);
    return {
      expects: { ...expects, copyId: copy.id },
      after(done) {
        if (!done) {
          // the put-back takes the copy away; without it nothing would
          if (made.unit) made.copyId ??= copy.id;
          else copy.remove();
        }
        // the plan's index was read before the copy came
        if (made.unit) made.unit.index = index;
        if (done) setIndex(copy, index);
      },
    };
  }
  const old = unit.layoutCell?.row && cellOf(unit.layoutCell);
  const free = old && freeCell(parent, old.rowSpan ?? 1, old.columnSpan ?? 1);
  if (!free) return none();
  const write = (shape, cell) => {
    if (shape.layoutCell.row !== cell.row) shape.layoutCell.row = cell.row;
    if (shape.layoutCell.column !== cell.column) shape.layoutCell.column = cell.column;
  };
  // Penpot may move a neighbour at a cell write: they are read before the first one and written back
  const others = celled(parent).filter((c) => c.id !== unit.id).map((c) => [c, cellOf(c.layoutCell)]);
  const putOthers = () => others.forEach(([shape, cell]) => write(shape, cell));
  write(unit, free);
  putOthers();
  return {
    expects,
    after(done) {
      if (made.unit) made.unit.cell = old;
      // a variant set leaves no copy
      if (done && made.copyId) write(get(pp, made.copyId), old);
      else if (!made.unit) write(unit, old);
      putOthers();
    },
  };
}

/** The kind and the wait of one unit of a move under the variant of `configureMoveTry`. */
export function tried(kind, wait, pp) {
  const { v } = config;
  if (!v) return [kind, wait];
  const note = { unit: null, polls: 0, repeats: 0, results: [], saveMs: null, errors: [], na: [] };
  notes.push(note);
  let made = null;
  let waits = 0;
  let timedOut = false;
  const failed = (where, e) => note.errors.push(`${where}: ${String(e?.message ?? e)}`);
  const attempt = async (where, body) => {
    try {
      await body();
    } catch (e) {
      failed(where, e);
    }
  };

  const wrapped = {
    ...kind,
    write(target, page, args, expects, own) {
      made = own;
      note.unit = target.id;
      withNaturalOrder(pp, () => {
        let step = { expects, after: () => {} };
        try {
          step = around(v.order, pp, target, expects, own, note);
        } catch (e) {
          failed('order', e);
        }
        let done = false;
        try {
          kind.write(target, page, args, step.expects, own);
          done = true;
        } finally {
          try {
            step.after(done);
          } catch (e) {
            failed('order', e);
          }
        }
        // question 4: the plugin writes the place itself also where a layout places the copy
        if (v.place && own.copyId && own.settings && !own.settings.absolute) {
          try {
            const copy = get(pp, own.copyId);
            copy.x = own.box.x;
            copy.y = own.box.y;
          } catch (e) {
            failed('place', e);
          }
        }
      });
    },
    // B: a wait that ran out of time twice is a reason to put back
    settle: (target, page, args, expects, own, go) => kind.settle(target, page, args, expects, own, go && !timedOut),
  };

  const raw = async (body = wait) => {
    const result = await body();
    note.results.push(result);
    return result;
  };

  const variantWait = async () => {
    const k = (waits += 1);
    let result = await raw(k === 1 && v.wait === 'B0' ? () => waitForLayout(0, pp) : wait);
    if (k === 1 && (v.wait === 'B' || v.wait === 'B0') && result !== 'ok') {
      note.repeats += 1;
      result = await raw();
      timedOut = result !== 'ok';
    }
    if (made?.unit && ((k === 1 && v.wait === 'C') || v.wait === 'D')) await attempt('still', () => still(pp, made, note));
    if (k === 1 && v.wait === 'E' && made?.box) {
      await attempt('repeat', async () => {
        while (note.repeats < 3 && !inPlace(pp, made)) {
          note.repeats += 1;
          await pause(REPEAT_MS);
          await raw();
        }
      });
    }
    if (k === 1 && v.kick && made?.unit && pp.currentPage.id === made.page) {
      await attempt(`kick ${v.kick}`, async () => {
        const parent = get(pp, made.unit.parentId);
        if (!parent?.grid) return;
        try {
          withNaturalOrder(pp, () => KICKS[v.kick](parent, made.copyId));
        } finally {
          await raw();
        }
      });
    }
    // I: measured only
    if (k === 2 && v.save) {
      await attempt('save', async () => {
        const start = now();
        await savedByPenpot(5000, pp);
        note.saveMs = now() - start;
      });
    }
    return result;
  };

  return [wrapped, variantWait];
}
