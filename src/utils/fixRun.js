// SRS-34 FR-9.5 to FR-9.8, FR-10.5: read, plan on a copy, write, read again, keep or put back. The only file of the fix
// engine with side effects; it follows specs/quint/srs34_fast_edit.qnt step by step. Panel side.
import { DEFAULT_RULE_IDS, neededFields } from '../plugin/beautyLint';
import { cleanName } from '../plugin/beautyRules/shared';
import { ClientQueryType } from '../types/types';
import { sendMessageToPlugin } from './pluginUtils';
import { applyWrites, better, indexTree, scoreOf } from './fixCopy';
import { damageOf, filled, harmful } from './fixGuard';
import { planFixes } from './fixPlan';
import { pickEdit, PROMINENCE, wentRightWay } from './goalEdits';

const MAX_WRITES = 200;
const READ_BUDGET_MS = 1000;
const WAIT_MS = 2000;
const PADS = ['topPadding', 'rightPadding', 'bottomPadding', 'leftPadding'];
let runs = 0;

// --------------------------------------------------------------- the plugin's words

/** One write or old value in Penpot property names (src/plugin/planWrite.js). */
function penpotValues(values) {
  const out = { id: values.id };
  for (const [k, v] of Object.entries(values)) {
    if (k === 'x' || k === 'y') out[k] = v;
    else if (k === 'w') out.width = v;
    else if (k === 'h') out.height = v;
    else if (k === 'fs') out.fontSize = String(v);
    else if (k === 'fw') out.fontWeight = String(v);
    else if (k === 'r') out.borderRadius = v;
    else if (k === 'fill') out.fill = String(v).toLowerCase();
    else if (k === 'gap') [out.rowGap, out.columnGap] = v;
    else if (k === 'pad') PADS.forEach((side, i) => { out[side] = v[i]; });
  }
  return out;
}

/**
 * What a position is seen from: the parent, or the board for a child of a group, whose own origin moves with its
 * children. The page is at 0, 0.
 */
function originOf(idx, id) {
  let { parent } = idx.get(id);
  const from = parent?.type === 'group' ? 'board' : 'parent';
  while (parent?.type === 'group') parent = idx.get(parent.id).parent;
  return { from, x: parent && !parent.isPage ? parent.x : 0, y: parent && !parent.isPage ? parent.y : 0 };
}

const round = (v) => Math.round(v * 100) / 100;

/**
 * The writes and what they expect to find: `expects` holds the old values of the writes, in order, then the boxes of
 * the parents. A position goes as seen from the parent, taken from the copy with every write made, so a shift that
 * Penpot's own layout will make again is not written. A resize names both sides; a text that is resized also stops
 * growing on its own, and gets that back.
 */
export function pluginWrites(tree, { writes, expects, near }) {
  const idx = indexTree(tree);
  const end = indexTree(applyWrites(tree, writes));
  const out = writes.map((w, i) => {
    const { node } = idx.get(w.id);
    const sized = w.w !== undefined || w.h !== undefined;
    const write = penpotValues(sized ? { ...w, w: w.w ?? node.width, h: w.h ?? node.height } : w);
    const expect = penpotValues(expects[i]);
    const [was, will] = [originOf(idx, w.id), originOf(end, w.id)];
    for (const axis of ['x', 'y']) {
      if (w[axis] === undefined) continue;
      const key = `${was.from}${axis.toUpperCase()}`;
      delete write[axis];
      write[key] = round(w[axis] - will[axis]);
      expect[key] = round(node[axis] - was[axis]);
    }
    if (sized && node.type === 'text' && node.growType) {
      write.growType = 'fixed';
      expect.growType = node.growType;
    }
    return [write, expect];
  });
  return { writes: out.map(([w]) => w), expects: [...out.map(([, e]) => e), ...near.map(penpotValues)] };
}

// --------------------------------------------------------------- the run

const unique = (list, id) => [...new Map(list.map((x) => [id(x), x])).values()];
const layoutOf = (issues) => {
  const all = unique(issues, (i) => `${i.type} ${i.shape.id}`);
  const errors = all.filter((i) => i.severity === 'error');
  return { errors, warnings: all.length - errors.length };
};

/** What the run says about the findings and the layout of the last reading. */
function report(plan, judged, putBack) {
  const why = new Map(plan.left.map((l) => [l.key, l.why]));
  const last = judged && !putBack ? judged.findings : plan.writes.length && putBack ? plan.found : null;
  const left = last ? unique(last, (f) => f.key).map((f) => ({ key: f.key, rule: f.rule, level: f.level, message: f.message, why: why.get(f.key) ?? (putBack ? 'no-help' : 'not-tried') }))
    : unique(plan.left, (f) => f.key);
  const keys = new Set(left.map((f) => f.key));
  return {
    left,
    layout: layoutOf(judged && !putBack ? judged.issues : plan.issues),
    fixed: unique(plan.found, (f) => f.key).filter((f) => !keys.has(f.key)).length,
  };
}

/**
 * @param read  () => the LINT_DESIGN payload of what is asked
 * @param plan  (page, { locked }) => { writes, expects, near, base, score, found, issues, left, steps, judge(after), why? }
 * @returns the result of FR-9.7; `status`: applied, unchanged, kept, stopped, failed, busy. `unchecked`: the write stays
 *   but the real page could not be judged; `outcomeUnknown`: the write was not answered, it may have been made
 */
export async function runPlannedWrite({ read, plan, send = sendMessageToPlugin, signal, now = () => performance.now(), runId = `plan-${Date.now()}-${(runs += 1)}`, fromPanel = false }) {
  const edit = { readMs: 0, planMs: 0, writeMs: 0, checkMs: 0, findingsFixed: 0, findingsLeft: 0, doneBy: 'code' };
  const timed = async (key, fn) => {
    const t = now();
    try {
      return await fn();
    } finally {
      edit[key] += now() - t;
    }
  };
  const stopped = () => signal?.aborted === true;
  const locked = new Set();
  let planned = null;
  let page = null;

  // a reading of another page, or one that Penpot had not finished to lay out, is nothing to judge by
  const isStale = (p) => p.layout !== undefined && p.layout !== 'ok';
  let pageId;
  let onlyLocks = false;

  const result = (status, { why, unchecked, outcomeUnknown, judged = null, putBack = false } = {}) => {
    const out = {
      status, ...(why ? { why } : {}), ...(unchecked ? { unchecked: true } : {}), ...(outcomeUnknown ? { outcomeUnknown: true } : {}),
      steps: [], left: [], layout: { errors: [], warnings: 0 }, edit,
    };
    if (!planned) return out;
    const said = report(planned, judged, putBack);
    const idx = indexTree(page.tree);
    const applied = status === 'applied' || status === 'kept';
    edit.findingsFixed = applied ? said.fixed : 0;
    edit.findingsLeft = said.left.length;
    return {
      ...out,
      steps: applied ? planned.steps.map((s) => ({ rule: s.rule, action: s.action, shapes: s.writes.map((w) => cleanName(idx.get(w.id).node)), ...(s.score ? { score: s.score } : {}) })) : [],
      left: said.left,
      layout: said.layout,
      before: planned.base,
      copy: planned.score,
      ...(judged ? { real: judged.score } : {}),
      ...(planned.stats ? { stats: planned.stats } : {}),
      ...planned.extra,
    };
  };

  for (let attempt = 0; ; attempt += 1) {
    if (stopped()) return result('stopped');
    let next;
    try {
      next = await timed('readMs', read);
    } catch {
      return result('failed');
    }
    if (stopped()) return result('stopped');
    if (attempt && next.scope?.pageId !== pageId) return result('unchanged', { why: 'page' });
    // 'missing': a Penpot without the wait for its layout, where trying again changes nothing
    if (isStale(next)) return result('unchanged', { why: next.layout === 'missing' ? 'layout-unavailable' : 'layout-stale' });
    page = next;
    pageId = page.scope?.pageId;
    // a part of the page cannot be compared with the page after the write
    if (page.truncated) return result('unchanged', { why: 'too-large' });
    planned = await timed('planMs', () => plan(page, { locked }));
    if (!planned.writes.length) return result('unchanged', { why: onlyLocks ? 'protected' : planned.why ?? 'nothing-helps' });
    if (planned.writes.length > MAX_WRITES) return result('unchanged', { why: 'too-large' });
    if (stopped()) return result('stopped');

    const message = pluginWrites(page.tree, planned);
    let reply;
    try {
      reply = await timed('writeMs', () => send(ClientQueryType.PLAN_WRITE, {
        runId, pageId, shapeIds: message.writes.map((w) => w.id), ...message, fromPanel,
      }));
    } catch {
      reply = { payload: { outcomeUnknown: true } };
    }
    if (reply?.payload?.notSent) return result('stopped'); // SRS-37 FR-5.3: Stop while the write waited
    if (reply?.payload?.outcomeUnknown) {
      // it may have been written: close the block, the watchdog does it otherwise
      await send(ClientQueryType.PLAN_SETTLE, { runId, keep: true, fromPanel }).catch(() => {});
      return result('failed', { outcomeUnknown: true });
    }
    const status = reply?.payload?.status;
    if (status === 'refused') {
      for (const id of reply.payload.locked ?? []) locked.add(id);
      onlyLocks = !reply.payload.changed?.length && !!reply.payload.locked?.length;
      if (attempt === 0) continue;
      return result('unchanged', { why: onlyLocks ? 'protected' : 'changed' });
    }
    if (status === 'busy') return result('busy');
    if (status !== 'written') return reply?.payload?.pageGuard ? result('unchanged', { why: 'page' }) : result('failed');
    break;
  }

  // FR-9.8: a write that has begun is checked to its end; the signal is not looked at any more
  let judged = null;
  let keep = true;
  let unchecked = false;
  const settled = await timed('checkMs', async () => {
    try {
      const after = await read();
      if (after.scope?.pageId !== pageId || isStale(after)) unchecked = true;
      else {
        judged = planned.judge(after);
        // a part of the page would look better than it is
        keep = !after.truncated && judged.helped;
      }
    } catch {
      unchecked = true;
    }
    try {
      return (await send(ClientQueryType.PLAN_SETTLE, { runId, keep, fromPanel }))?.payload?.status;
    } catch {
      return 'gone';
    }
  });

  if (settled === 'kept') return result('applied', { judged, unchecked });
  if (settled === 'back') return result('unchanged', { why: judged?.harm ? 'harm' : 'not-better', judged, putBack: true });
  if (settled === 'user') return result('kept', { why: 'user-changed', judged });
  // the block was closed by the watchdog or by another one: the write stays
  return keep ? result('applied', { judged, unchecked: true }) : result('kept', { why: 'gone', judged });
}

// --------------------------------------------------------------- the two requests

export const lintOptionsOf = (page, rules) => ({
  rules, pageBackground: page.pageBackground, libraryColours: page.libraryColours, layoutStale: false,
});

export const reader = ({ send, shapeIds, rules }) => async () => {
  const reply = await send(ClientQueryType.LINT_DESIGN, {
    requestId: `plan-read-${(runs += 1)}`,
    ...(shapeIds?.length ? { shapeIds } : { scope: 'page' }),
    need: [...new Set([...neededFields(rules), 'tokens', 'radius', 'textBounds', 'library'])],
    fromPanel: true,
    readBudgetMs: READ_BUDGET_MS,
    waitMs: WAIT_MS,
  });
  if (!reply?.success || !reply.payload?.tree) throw new Error(reply?.message ?? 'The design was not read');
  return reply.payload;
};

// FR-9.6: the real page is better, and nothing on it is harmed
const judgeOf = (before, targets, opts, helped, meant, asked) => (after) => {
  const { score, regions } = scoreOf(after.tree, opts);
  const harm = harmful(damageOf(before, after.tree, { targets: new Set(targets), asked, pageBackground: opts.lintOptions.pageBackground, meant }), { meant }).length > 0;
  return { score, harm, helped: !harm && helped(score, after), findings: regions.flatMap((r) => r.findings), issues: regions.flatMap((r) => r.issues) };
};

/** FR-9: fixes the findings of the shapes (else of the page) that code can work out. */
export function runFix({ shapeIds, rules = DEFAULT_RULE_IDS, skipKeys = new Set(), signal, fromPanel = false }, { send = sendMessageToPlugin, now, runId, planOptions } = {}) {
  return runPlannedWrite({
    read: reader({ send, shapeIds, rules }),
    plan: (page, { locked }) => {
      const lintOptions = lintOptionsOf(page, rules);
      const plan = planFixes(page.tree, { lintOptions, skipKeys, locked, now, ...planOptions });
      // out of time before the first repair is not "nothing helps"
      const why = !plan.writes.length && plan.stats.cut === 'time' ? 'time' : undefined;
      return { ...plan, why, judge: judgeOf(page.tree, plan.targets, { ...planOptions, lintOptions, skipKeys }, (score) => better(score, plan.base)) };
    },
    send, signal, now, runId, fromPanel,
  });
}

/**
 * FR-10: one small edit by goal. The whole page is read: the values come from the design. `veto(tree, picked, locked)` may name
 * why the picked edit is not to be written (SRS-34 FR-11).
 */
export function runAdjust({ shapeIds, goal, amount = 'clearly', alike = false, line = null, veto, rules = DEFAULT_RULE_IDS, skipKeys = new Set(), signal, fromPanel = false }, { send = sendMessageToPlugin, now, runId, planOptions } = {}) {
  return runPlannedWrite({
    read: reader({ send, rules }),
    plan: (page, { locked }) => {
      const lintOptions = lintOptionsOf(page, rules);
      const picked = pickEdit(page.tree, { shapeIds, goal, amount, alike, line }, { lintOptions, skipKeys, locked, now, ...planOptions });
      const found = picked.regions.flatMap((r) => r.findings);
      const issues = picked.regions.flatMap((r) => r.issues);
      const { edit: change, name, container, skipped, refusedBy } = picked;
      const refused = picked.writes.length || picked.why === 'nothing-fits' ? veto?.(page.tree, picked, locked) : null;
      return {
        writes: refused ? [] : picked.writes, expects: picked.expects, near: picked.near, why: refused ?? picked.why, base: picked.base, score: picked.score,
        found, issues, left: found.map((f) => ({ ...f, why: 'not-tried' })),
        steps: change && !refused ? [{ rule: null, action: goal, writes: picked.writes }] : [],
        extra: { goal, amount, ...(change ? { change } : { name, container }), ...(skipped?.length ? { skipped } : {}), ...(refusedBy ? { refusedBy } : {}) },
        judge: judgeOf(page.tree, picked.writes.map((w) => w.id), { ...planOptions, lintOptions, skipKeys }, (score, after) =>
          score[0] <= picked.base[0] && score[1] <= picked.base[1] && wentRightWay(change, goal, page.tree, after.tree), change?.meant, PROMINENCE.has(goal) ? undefined : filled(picked.writes)),
      };
    },
    send, signal, now, runId, fromPanel,
  }).then((result) => ({ goal, amount, ...result }));
}
