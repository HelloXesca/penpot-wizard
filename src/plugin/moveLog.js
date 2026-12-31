// E2E-only (SRS-25 section 7.3, LOG-1 to LOG-5): what a unit of a move looked like at each step, sent to the panel.
// A user build drops it, so it has no top-level side effects. It only reads, and an error of a read becomes an entry.
// Modes: 'off'; 'waits' (waits, failed check); 'places' (also the layers around each wait); 'late' (also later).
import { withNaturalOrder } from './beautyTree';
import { cellOf, unitState } from './dsReads';
import { errorKeys } from './moveKind';
import { layoutOf } from './replaceKind';

export const MOVE_LOG = 'E2E_MOVE_LOG';
const LATE_MS = [100, 500, 2000];
const LAYER = { size: 'main', home: 'main', changed: 'main', box: 'copy', copy: 'copy', cells: 'copy', order: 'copy', constraints: 'copy', layout: 'copy', board: 'home', outside: 'main', rest: 'neighbour', tracks: 'parent' };

let config = { mode: 'off' };
let units = 0;

export function configureMoveLog({ mode = 'off', arm = null, now, setTimeout } = {}) {
  config = { mode, arm, now, setTimeout };
}
export const moveLogMode = () => config.mode;
export function resetMoveLog() {
  config = { mode: 'off' };
  units = 0;
}

const now = () => (config.now ?? Date.now)();

export const row = (s) => (s ? {
  id: s.id, p: s.parent?.id ?? null, i: s.parentIndex, x: s.x, y: s.y, w: s.width, h: s.height,
  cell: s.layoutCell?.row ? cellOf(s.layoutCell) : null,
} : null);

const pageOf = (pp, id) => (id && Array.from(pp.currentFile.pages).find((p) => p.id === id)) || pp.currentPage;
const layerOn = (page, id) => (id ? (id === page.root?.id ? page.root : page.getShapeById(id)) : null);

/** The main, the copy, the old parent with its other children and the home, on the page of the move. */
export function places(pp, { target, expects, made = {}, t0 = 0 }) {
  const start = now();
  const out = withNaturalOrder(pp, () => {
    const page = pageOf(pp, made.page);
    const get = (id) => layerOn(page, id);
    const main = get(target.id);
    const copyId = made.copyId ?? expects.copyId;
    const parent = made.unit ? get(made.unit.parentId) : main?.parent;
    const others = Array.from(parent?.children ?? []).filter((c) => c.id !== target.id && c.id !== copyId).slice(0, 12);
    return { main: row(main), copy: row(get(copyId)), parent: row(parent), others: others.map(row), home: row(get(expects.homeId)) };
  });
  return { t: start - t0, ms: now() - start, page: pp.currentPage.id, ...out };
}

function emit(st, entry) {
  try {
    st.pp.ui.sendMessage({ type: MOVE_LOG, payload: { u: st.target.id, n: st.n, name: st.name, t: now() - st.t0, ...entry } });
  } catch {
    // an entry that cannot be sent is lost; the move goes on
  }
}

function safe(st, at, body) {
  try {
    body();
  } catch (e) {
    emit(st, { at, error: String(e?.message ?? e) });
  }
}

const snap = (st, at, extra) => safe(st, at, () => emit(st, { at, ...places(st.pp, st), ...extra }));

/** The layer and the values of one failed check, of the kind that the layers around it do not show (LOG-3). */
function detail(st, check) {
  const { pp, target, made } = st;
  const { unit: was, copyId, settings, constraints, rest, home, copies = [] } = made;
  const name = check.split(' ')[0];
  return withNaturalOrder(pp, () => {
    const page = pageOf(pp, made.page);
    const main = layerOn(page, target.id);
    const copy = layerOn(page, copyId);
    if (name === 'constraints') return { expected: constraints, measured: copy && [copy.constraintsHorizontal, copy.constraintsVertical] };
    if (name === 'layout') return { expected: settings, measured: copy && layoutOf(copy) };
    if (name === 'changed') return { expected: was?.all, measured: main && unitState(main, page.id).all };
    if (name === 'board') return { measured: (home?.children ?? []).map((c) => row(layerOn(page, c.id))) };
    if (name === 'copies') {
      return {
        measured: copies.map((c) => {
          const found = layerOn(pageOf(pp, c.pageId), c.id);
          return { ...c, now: found?.component?.()?.id ?? null };
        }).filter((c) => c.now !== c.componentId),
      };
    }
    if (name === 'error') return { measured: errorKeys(pp).filter((key) => !st.errors?.has(key)) };
    if (name === 'cells') return { expected: was?.cell, measured: copy && row(copy).cell };
    // the layers of the old parent against what the lock read at rest
    if (name === 'rest' || name === 'tracks') {
      const parent = was && (was.parentId === page.root?.id ? page.root : layerOn(page, was.parentId));
      return { expected: rest, measured: Array.from(parent?.children ?? [], row), grid: parent?.grid && [parent.grid.rows.length, parent.grid.columns.length] };
    }
    return null;
  });
}

/** `made.why` is set by a check before anything is put back: the layers are read at that moment (LOG-3). */
function watchWhy(st, made) {
  let why = made.why;
  Object.defineProperty(made, 'why', {
    configurable: true,
    enumerable: true,
    get: () => why,
    set: (value) => {
      why = value;
      if (!value) return;
      safe(st, 'check', () => {
        const { box, unit, home } = made;
        let seen;
        try {
          seen = detail(st, String(value));
        } catch (e) {
          seen = { error: String(e?.message ?? e) };
        }
        emit(st, {
          at: 'check', phase: st.phase, check: value, layer: seen?.layer ?? LAYER[String(value).split(' ')[0]] ?? null,
          expected: { box, index: unit?.index, cell: unit?.cell, home },
          measured: places(st.pp, st),
          detail: seen,
        });
      });
    },
  });
}

/** What the tester armed for the first wait of one unit: another page, or a pause before or after it. */
async function act(st, arm) {
  emit(st, { at: 'arm', do: arm.do, when: arm.at, ms: arm.ms });
  if (arm.do === 'open-page') {
    const open = () => safe(st, 'arm', () => {
      const page = Array.from(st.pp.currentFile.pages).find((p) => p.id === arm.pageId);
      Promise.resolve(st.pp.openPage(page, false)).catch((e) => emit(st, { at: 'arm', error: String(e?.message ?? e) }));
    });
    if (arm.ms) config.setTimeout(open, arm.ms);
    else open();
  } else if (arm.do === 'hold') {
    await new Promise((resolve) => { config.setTimeout(resolve, arm.ms); });
    snap(st, 'hold');
  }
}

/**
 * The kind and the wait of one unit of a move, with the log around them. 'off' gives back the very same two objects,
 * so that the test build runs what a user build runs (LOG-5). No layer is read before a check in 'waits'.
 */
export function logged(kind, wait, pp, target, expects) {
  const { mode, arm } = config;
  if (mode === 'off') return [kind, wait];
  units += 1;
  const seeing = mode !== 'waits';
  const st = { pp, target, expects, n: units, t0: now(), made: {}, name: null, phase: 'wrote', waits: 0 };
  const armed = () => (arm && arm.unit === st.name ? arm : null);
  // the sink of the panel posts its signal on this entry
  const mark = (when) => (armed()?.at === when && (arm.do === 'signal' || arm.signal) ? { signal: true } : {});

  // a step that throws leaves its trace, and the move gets the very same error
  const traced = (name, body) => {
    try {
      return body();
    } catch (error) {
      safe(st, name, () => emit(st, { at: name, error: String(error?.message ?? error) }));
      throw error;
    }
  };

  const wrapped = {
    ...kind,
    read(...a) {
      const out = kind.read(...a);
      st.name = out?.path ? `${out.path} / ${out.name}` : out?.name ?? null;
      return out;
    },
    write(...a) {
      const made = a[4];
      st.made = made;
      watchWhy(st, made);
      if (seeing) snap(st, 'before');
      traced('write', () => kind.write(...a));
      if (seeing) snap(st, 'written', mark('written'));
    },
    wrote(...a) {
      st.phase = 'wrote';
      return traced('wrote', () => kind.wrote(...a));
    },
    settle(...a) {
      st.phase = 'settle';
      st.errors = a[2]?.errors;
      const out = traced('settle', () => kind.settle(...a));
      st.done = out !== 'again';
      // what "as before" saw
      if (out === 'failed' || out === 'unknown') snap(st, 'back');
      return out;
    },
  };

  const loggedWait = async () => {
    const k = (st.waits += 1);
    let mine = k === 1 && armed()?.at !== 'placed' ? armed() : null;
    // 'placed': before the layout that follows the copy, the second one in a grid
    if (!st.placed && st.made.phase === 'placed' && armed()?.at === 'placed') [st.placed, mine] = [true, armed()];
    if (mine?.at === 'written' || mine?.at === 'placed') await act(st, mine);
    const start = now();
    const result = await wait();
    const ms = now() - start;
    safe(st, 'wait', () => emit(st, { at: 'wait', k, result, ms, page: pp.currentPage.id }));
    if (seeing) snap(st, `wait${k}`, k === 1 ? mark('waited') : {});
    if (mine?.at === 'waited') await act(st, mine);
    // not awaited: the move does not wait for the log. After the last layout of the unit
    if (mode === 'late' && st.done) LATE_MS.forEach((after) => config.setTimeout(() => snap(st, 'late', { after }), after));
    return result;
  };

  return [wrapped, loggedWait];
}
