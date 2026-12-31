// SRS-25 FR-5: the plan of a move and the run as a state machine. Pure: it works on what the plugin read.
import { MOVE_TEXTS as T } from '../assets/moveTexts';
import { homeText, placeKind, strayTarget } from './dsHome';

/** A record younger than this and of another session is somebody else's move (FR-5.16, a placeholder). */
export const OTHER_MS = 120000;

const full = ({ path, name }) => (path ? `${path} / ${name}` : name);
const by = (...keys) => (a, b) => {
  for (const key of keys) {
    const d = String(key(a)).localeCompare(String(key(b)));
    if (d) return d;
  }
  return 0;
};

/**
 * FR-5.1, FR-5.2: what would move and what is left alone. `units` are those of `unitsOf`, `states` what the plugin
 * read of the strays, `homes` the layout of the home boards. A unit that was not read is not listed.
 */
export function buildPlan({ id, home, units, states, counts = {}, linksTo = [], flows = [], homes = [], pages = [] }) {
  const stateOf = new Map(states.map((s) => [s.id, s]));
  const pageName = (pageId) => pages.find((p) => p.id === pageId)?.name ?? '';
  const create = new Map();
  const moves = [];
  const left = [];
  for (const unit of units) {
    const kind = placeKind(unit, home);
    const state = stateOf.get(unit.id);
    if (!kind || !state) continue;
    const from = { pageId: state.pageId, pageName: pageName(state.pageId), topName: state.topName, loose: !state.top };
    const to = strayTarget(unit, home, units);
    // FR-5.11: also in a home of several boards, the plugin cannot take a unit to another page
    const why = state.why
      ?? (linksTo.includes(unit.id) ? 'links' : null)
      ?? (flows.includes(unit.id) ? 'flow' : null)
      ?? (to.pageId !== state.pageId ? 'other-page' : null)
      ?? (kind === 'W-2' ? 'second-board' : null);
    if (why) {
      left.push({ id: unit.id, name: full(state), where: from, why });
      continue;
    }
    if (!to.boardId) create.set(to.pageId, { pageId: to.pageId, pageName: to.pageName, name: to.boardName });
    const board = homes.find((h) => h.id === to.boardId);
    moves.push({
      id: unit.id,
      componentIds: state.componentIds,
      name: full(state),
      family: unit.family,
      from,
      to: { pageId: to.pageId, pageName: to.pageName, boardId: to.boardId, boardName: to.boardName },
      copies: state.componentIds.reduce((n, c) => n + (counts[c] ?? 0), 0),
      kind: state.kind,
      lands: board?.layout === 'none' ? 'below' : 'flow',
      on: true,
      state,
    });
  }
  moves.sort(by((u) => u.from.pageName, (u) => u.from.pageId, (u) => u.family, (u) => u.name, (u) => u.id));
  left.sort(by((u) => u.where.pageName, (u) => u.name, (u) => u.id));
  return {
    id,
    homeText: homeText(home),
    create: [...create.values()],
    pages: [...new Map(moves.map((u) => [u.from.pageId, { pageId: u.from.pageId, pageName: u.from.pageName }])).values()],
    units: moves,
    left,
    readOk: true,
  };
}

export const chosen = (plan) => (plan?.units ?? []).filter((u) => u.on);

// another choice of units is another plan: an approval of the old one does not hold for it
export const toggleUnit = (plan, id) => ({ ...plan, id: `${plan.id}*`, units: plan.units.map((u) => (u.id === id ? { ...u, on: !u.on } : u)) });

export const leftText = (why) => T.left[why] ?? '';

const noteOf = (u) => {
  if (u.from.loose) return T.loose;
  return u.kind === 'set' ? T.losesSet(u.from.topName, u.state.variants) : T.copyStays(u.from.topName);
};

/** The texts of a plan, for the dialog and for the agent's tool. */
export function planLines(plan, openPageId = null) {
  const on = chosen(plan);
  const targets = [...new Map(on.map((u) => [u.to.boardId ?? u.to.pageId, u.to])).values()];
  return {
    title: (!plan.units.length && T.leftOnly)
      || (targets.length === 1 ? T.title(on.length, targets[0].boardName, targets[0].pageName) : T.titleSeveral(on.length)),
    home: plan.homeText,
    button: T.move(on.length),
    created: plan.create.map((c) => T.created(c.name, c.pageName)),
    opens: plan.pages.filter((p) => p.pageId !== openPageId).map((p) => T.opens(p.pageName)),
    units: plan.units.map((u) => ({
      id: u.id,
      on: u.on,
      name: u.name,
      lines: [T.fromTo(u.from, u.to.boardName, u.to.pageName), T.copies(u.copies), noteOf(u), T.lands[u.lands]],
    })),
    left: plan.left.map((u) => ({ id: u.id, name: u.name, reason: leftText(u.why) })),
    footer: [T.otherFiles, T.undoStep],
  };
}

export const INITIAL_MOVE = Object.freeze({
  state: 'idle', // 'idle' | 'reading' | 'planned' | 'approved' | 'running' | 'paused' | 'done' | 'failed'
  plan: null, approvedId: null, progress: null, run: null, notice: null, version: null,
});

const unapproved = (s) => ({ ...s, state: 'planned', approvedId: null });
const counted = (s, key) => ({ ...s, run: { ...s.run, [key]: s.run[key] + 1 } });
const halted = (s, reason) => {
  if (s.state === 'running') return { ...s, state: 'paused', approvedId: null, progress: null, run: { ...s.run, reason } };
  return s.state === 'approved' ? unapproved(s) : s;
};
const inRun = (s) => s.state === 'running' || s.state === 'paused';
// the unit in flight when an earlier one was rolled back still says what became of it
const counts = (s) => inRun(s) || !!s.run?.rollback;

/** The run as a pure machine: an event that does not fit the state changes nothing. */
export function runReducer(s, event) {
  switch (event.type) {
    case 'reading':
      return s.state === 'running' ? s : { ...INITIAL_MOVE, state: 'reading', notice: s.notice };
    case 'read-failed':
      return s.state === 'reading' ? { ...INITIAL_MOVE, notice: event.notice } : s;
    case 'planned':
      return s.state === 'reading' ? { ...INITIAL_MOVE, state: 'planned', plan: event.plan } : s;
    case 'toggle':
      return s.state === 'planned' || s.state === 'approved' ? { ...unapproved(s), plan: toggleUnit(s.plan, event.id) } : s;
    case 'approve':
      return s.state === 'planned' && chosen(s.plan).length ? { ...s, state: 'approved', approvedId: s.plan.id, notice: null } : s;
    case 'begin-ok': {
      if (s.state !== 'approved' || s.approvedId !== s.plan.id || event.planId !== s.plan.id) return s;
      // how many of the plan stay where they are, by reason
      const left = {};
      for (const { why } of s.plan.left) left[why] = (left[why] ?? 0) + 1;
      if (event.linked) left.links = (left.links ?? 0) + event.linked;
      return {
        ...s,
        state: 'running',
        version: event.version,
        run: {
          total: chosen(s.plan).length - (event.linked ?? 0), moved: 0, skipped: 0, bound: 0, name: null, reason: null, stuck: false,
          left,
        },
      };
    }
    case 'begin-failed':
      return s.state === 'approved' ? { ...unapproved(s), notice: event.notice } : s;
    case 'unit-start':
      return s.state === 'running'
        ? { ...s, progress: { index: event.index, total: s.run.total, name: event.name }, run: { ...s.run, name: event.name } }
        : s;
    // the unit in flight is counted after a stop too
    case 'unit-fixed':
      return counts(s) ? counted(s, 'moved') : s;
    case 'unit-skipped':
      return counts(s) ? counted(s, 'skipped') : s;
    case 'unit-bound':
      return counts(s) ? counted(s, 'bound') : s;
    case 'unit-failed':
    case 'unit-stuck':
      return inRun(s)
        ? { ...s, state: 'failed', approvedId: null, progress: null, run: { ...s.run, stuck: event.type === 'unit-stuck' } }
        : s;
    case 'rollback':
      return counts(s) || s.state === 'done'
        ? { ...s, state: 'failed', approvedId: null, progress: null, run: { ...s.run, moved: Math.max(0, s.run.moved - 1), name: event.name, stuck: false, rollback: true } }
        : s;
    case 'stop':
      return s.state === 'reading' ? INITIAL_MOVE : halted(s, 'stop');
    case 'page-changed':
      return halted(s, 'page');
    case 'turn':
      return halted(s, 'turn');
    case 'end':
      return s.state === 'running' ? { ...s, state: 'done', approvedId: null, progress: null } : s;
    case 'new-plan':
    case 'reload':
      return INITIAL_MOVE;
    default:
      return s;
  }
}

/** True when the run left something of its plan where it was. */
export const movable = (run) => run.moved < run.total || !!run.skipped || Object.keys(run.left).length > 0;

/** FR-5.15: the sentence for where the run or the plan stands, or null. */
export function resultText({ state, run, plan }) {
  if (state === 'planned') return plan.units.length || plan.left.length ? null : T.nothing;
  if (state === 'paused') return T.paused[run.reason](run.moved, run.total);
  if (state === 'failed') return run.stuck ? T.stuck(run.name) : T.failed(run.name, run.moved, run.total);
  if (state !== 'done') return null;
  if (!movable(run)) return T.done(run.moved);
  const left = Object.entries(run.left);
  return [
    T.partly(run.moved, run.total + left.reduce((n, [, count]) => n + count, 0)),
    run.skipped ? T.skipped(run.skipped) : null,
    run.bound ? T.boundLeft(run.bound) : null,
    ...left.map(([why, n]) => T.leftRun[why](n)),
  ].filter(Boolean).join(' ');
}

/**
 * FR-5.16: what to do with a record. `read` is what the plugin found: the main as it is, and whether the copy is there.
 * @returns {'none'|'clear'|'ask'|'other'}
 */
export function recordAction(record, read, { session, now, inHome }) {
  if (!record) return 'none';
  if (record.by !== session && now - record.at < OTHER_MS) return 'other';
  // the component is gone, the main is home, or both are as before the run: nothing to repair
  if (!read.unit || inHome || (read.unit.top === record.s && !read.copy)) return 'clear';
  return 'ask';
}
