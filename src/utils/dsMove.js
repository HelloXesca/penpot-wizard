// SRS-25 FR-5: the plan of a move and the run as a state machine. Pure: it works on what the plugin read.
import { MOVE_TEXTS as T } from '../assets/moveTexts';
import { componentsBoard, HOME, homeText, placeKind, strayTarget } from './dsHome';

// the trials of §7.2: a plugin cannot move a main to another page (T-2), by hand it can be done (T-3)
export const T2_PASSED = false;
export const T3_PASSED = true;
/** A home board that does not exist is created by an approved plan (D-5.4-3); false: the user is told to make it. */
export const CREATE_FOR_WAY_OUT = true;

const full = ({ path, name }) => (path ? `${path} / ${name}` : name);
const by = (...keys) => (a, b) => {
  for (const key of keys) {
    const d = String(key(a)).localeCompare(String(key(b)));
    if (d) return d;
  }
  return 0;
};

/**
 * FR-5.11: the two ways out for units on another page than the home: the page that holds the most units, and a
 * COMPONENTS board on the page that holds the most units the plugin can't move. Ties go to the first page. `here`
 * counts the units on that page and `left` those that would then be on another page than the home. A way that is
 * the home of today is left out.
 */
export function waysOut({ units, home, pages }) {
  const stranded = units.filter((u) => placeKind(u, home) && strayTarget(u, home, units).pageId !== u.top.pageId);
  if (!stranded.length) return [];
  const count = (list, pageId) => list.filter((u) => u.top.pageId === pageId).length;
  const most = (list) => pages.reduce((best, p) => (count(list, p.id) > (best ? count(list, best.id) : 0) ? p : best), null);
  const unitIds = new Set(units.map((u) => u.id));
  const way = (kind, page, boardId) => {
    const here = count(units, page.id);
    return { way: kind, pageId: page.id, pageName: page.name, boardId, here, left: units.length - here };
  };
  const full = most(units);
  const strays = most(stranded);
  const board = componentsBoard(strays, unitIds);
  const [place] = home.places;
  const isHome = (w) => home.places.length === 1 && place.pageId === w.pageId
    && (w.way === 'page' ? place.boardName === null : !!w.boardId && place.boardId === w.boardId);
  return [way('page', full, null), way('board', strays, board?.id ?? null)].filter((w) => !isHome(w));
}

/** The home a plan is made for when its board has yet to be made. */
function homeOn({ pageId }, pages, units) {
  const page = pages.find((p) => p.id === pageId);
  const board = componentsBoard(page, new Set(units.map((u) => u.id)));
  const place = { pageId, pageName: page?.name ?? '', boardId: board?.id ?? null, boardName: board?.name ?? HOME.board };
  return { reason: 'choice', places: [place], exists: !!board, choiceLost: false };
}

/**
 * FR-5.1, FR-5.2: what would move and what is left alone. `units` are those of `unitsOf`, `states` what the plugin
 * read of the strays, `homes` the layout of the home boards. A unit that was not read is not listed. `homeAs`
 * `{ pageId }` makes the plan for the COMPONENTS board of that page in place of `home`, and `crossPage` says that T-2 passed.
 */
export function buildPlan({
  id, home: counted, units, states, counts = {}, linksTo = [], flows = [], homes = [], pages = [], homeAs = null,
  crossPage = T2_PASSED,
}) {
  const home = homeAs ? homeOn(homeAs, pages, units) : counted;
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
      ?? (!crossPage && to.pageId !== state.pageId ? 'other-page' : null)
      ?? (kind === 'W-2' && to.pageId === state.pageId ? 'second-board' : null);
    if (why) {
      const target = why === 'other-page' ? { to: { pageId: to.pageId, pageName: to.pageName, boardName: to.boardName } } : {};
      left.push({ id: unit.id, name: full(state), where: from, why, ...target });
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
    // nothing is saved yet for a way out: the plan says what approving it does
    homeText: homeAs ? T.becomesHome(home.places[0].boardName, home.places[0].pageName) : homeText(home),
    create: [...create.values()],
    pages: [...new Map(moves.map((u) => [u.from.pageId, { pageId: u.from.pageId, pageName: u.from.pageName }])).values()],
    units: moves,
    left,
    // a plan for a way that was taken offers no other one
    ways: homeAs ? [] : waysOut({ units, home, pages }),
    homeAs: homeAs && { pageId: homeAs.pageId, boardId: home.places[0].boardId, pageName: home.places[0].pageName, boardName: home.places[0].boardName },
    readOk: true,
  };
}

/** FR-5.11: the units of a plan that are on another page than the home, in plan order. */
export const cantMove = (plan) => (plan?.left ?? []).filter((u) => u.why === 'other-page').map(({ id, name, where, to }) => (
  // the id of a unit is that of its main, or of the container of its set
  { id, name, pageId: where.pageId, pageName: where.pageName, topName: where.topName, mainId: id, to }
));

/** The steps by hand for the first of those units, or none while T-3 did not pass (D-5.4-5). */
export function byHandSteps(cant, t3 = T3_PASSED) {
  const [first] = cant;
  return t3 && first ? T.byHand(first.pageName, first.to) : [];
}

export const chosen = (plan) => (plan?.units ?? []).filter((u) => u.on);
// a continued run may only have a copy to place again
const approvable = (plan) => chosen(plan).length || plan.resume;

// another choice of units is another plan: an approval of the old one does not hold for it
export const toggleUnit = (plan, id) => ({ ...plan, id: `${plan.id}*`, units: plan.units.map((u) => (u.id === id ? { ...u, on: !u.on } : u)) });

export const leftText = (why) => T.left[why] ?? '';

const movedTitle = (on) => {
  const targets = [...new Map(on.map((u) => [u.to.boardId ?? u.to.pageId, u.to])).values()];
  return targets.length === 1 ? T.title(on.length, targets[0].boardName, targets[0].pageName) : T.titleSeveral(on.length);
};

export function planTitle(plan) {
  if (plan.units.length) return movedTitle(chosen(plan));
  return cantMove(plan).length ? T.noneByPlugin : T.leftOnly;
}

/** The part "The plugin can't move these", or null. */
function cantLines(plan) {
  const units = cantMove(plan);
  if (!units.length) return null;
  return {
    units,
    ways: (plan.ways ?? []).map((w) => {
      const byUser = w.way === 'board' && !w.boardId && !CREATE_FOR_WAY_OUT;
      return {
        ...w,
        label: (w.way === 'page' && T.usePage(w.pageName)) || (w.boardId ? T.useBoard(w.pageName) : T.newBoard(w.pageName)),
        line: w.way === 'page' ? T.pageLine(w.here, w.left) : T.boardLine(w.here, w.left),
        sentence: byUser ? T.makeBoard(w.pageName) : null,
      };
    }),
    // the home of a way out is not saved yet, so no step can name it
    steps: plan.homeAs ? [] : byHandSteps(units),
  };
}

const noteOf = (u) => {
  if (u.from.loose) return T.loose;
  return u.kind === 'set' ? T.losesSet(u.from.topName, u.state.variants) : T.copyStays(u.from.topName);
};

/** The texts of a plan, for the dialog and for the agent's tool. */
export function planLines(plan, openPageId = null) {
  const on = chosen(plan);
  return {
    title: planTitle(plan),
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
    left: plan.left.filter((u) => u.why !== 'other-page').map((u) => ({ id: u.id, name: u.name, reason: leftText(u.why) })),
    cant: cantLines(plan),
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
      return s.state === 'planned' && approvable(s.plan) ? { ...s, state: 'approved', approvedId: s.plan.id, notice: null } : s;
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
          left, skippedNames: [],
          // SRS-36 FR-3.2: a continued run counts from the units of the lock
          ...(event.resume && { total: event.resume.total, moved: event.resume.moved, resumed: true, back: [], leftOut: event.resume.leftOut }),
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
      return counts(s) ? counted({ ...s, run: { ...s.run, skippedNames: [...s.run.skippedNames, ...(s.run.name ? [s.run.name] : [])] } }, 'skipped') : s;
    // a copy that was missing is placed again
    case 'mended':
      return s.state === 'running' ? counted({ ...s, run: { ...s.run, back: [...s.run.back, event] } }, 'moved') : s;
    // SRS-36 FR-4.5: a component set right on its page after the run paused
    case 'healed':
      return s.state === 'paused' ? counted(s, 'moved') : s;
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
    // the unit in flight is checked when its page is open again (SRS-36 FR-4.5)
    case 'unit-later':
    case 'page-changed':
      return halted(s, 'page');
    case 'turn':
      return halted(s, 'turn');
    // FR-5.11: a stop or a turn after the board of a way out was made, before its choice was saved
    case 'board-stays':
      return s.state === 'paused' ? { ...s, run: { ...s.run, created: event.created } } : s;
    // FR-5.11: the board of a way out is there and the file did not keep the choice
    case 'home-failed':
      return s.state === 'running' ? halted({ ...s, run: { ...s.run, created: event.created } }, 'home') : s;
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

/** True when a new plan may find something: a unit of the run did not move, or was skipped. */
export const canContinue = (run) => run.moved < run.total || run.skipped > 0;

/** FR-5.15: the sentence for where the run or the plan stands, or null. */
export function resultText({ state, run, plan }) {
  if (state === 'planned') return plan.units.length || plan.left.length ? null : T.nothing;
  if (state === 'paused') {
    const paused = T.paused[run.reason](run.moved, run.total, run.created);
    // the text of 'home' names the board itself
    return run.reason !== 'home' && run.created ? `${paused} ${T.boardStays(run.created)}` : paused;
  }
  if (state === 'failed') return run.stuck ? T.stuck(run.name) : T.failed(run.name, run.moved, run.total);
  if (state !== 'done') return null;
  if (run.resumed) {
    return [
      T.continued(run.moved, run.total),
      ...run.back.map(({ name, screen }) => T.isBack(name, screen)),
      run.leftOut.length ? T.leftOut(run.leftOut) : null,
      run.skipped ? T.skipped(run.skipped, run.skippedNames) : null,
    ].filter(Boolean).join(' ');
  }
  if (!movable(run)) return T.done(run.moved);
  const left = Object.entries(run.left);
  return [
    T.partly(run.moved, run.total + left.reduce((n, [, count]) => n + count, 0)),
    run.skipped ? T.skipped(run.skipped, run.skippedNames) : null,
    run.bound ? T.boundLeft(run.bound) : null,
    ...left.map(([why, n]) => T.leftRun[why](n)),
  ].filter(Boolean).join(' ');
}
