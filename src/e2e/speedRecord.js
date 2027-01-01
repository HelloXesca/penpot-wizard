// E2E-only (SRS-34 FR-1.1, FR-1.4). The record of one speed run, the summary of several and where they
// are kept. Pure: everything comes in as arguments. A record holds times, counts, ids of agents, models
// and tools, and error types. Never a message, design content or a key.
import * as acorn from 'acorn';
import { hasKnownCost } from '@/utils/usageLedger';
import { lintLevel } from '@/utils/guardrailRouting';
import { BUILD_SCREENS_ID, SCREEN_CALL } from '@/utils/screenBuild';

const RUN_SCRIPT = 'run-script';
const DELEGATE = 'send-query-to-agent';
const TOKEN_KEYS = ['inputTokens', 'cachedInputTokens', 'outputTokens', 'reasoningTokens'];
export const SPEED_RUNS_KEY = 'e2e_speed_runs';
export const SPEED_RUNS_CAP = 60;

const num = (v) => (Number.isFinite(v) ? v : null);
// Names only: a text that is not shaped like an id (a tool name the model made up) is not kept.
const word = (v) => (typeof v === 'string' && /^[\w./:-]{1,100}$/.test(v) ? v : null);
const nameOf = (c) => word(c.toolName || c.name) ?? 'other';
const idOf = (c) => c.toolCallId || c.id;
const callsIn = (e) => (Number.isInteger(e.calls) && e.calls > 0 ? e.calls : 1);
const sum = (list, f) => list.reduce((n, x) => n + (f(x) || 0), 0);

/**
 * The agent a call gave work to, or null. The tool is always send-query-to-agent with the target in its
 * input (agentsTools.js). A refused or invalid call reached no agent: its output is a failure with no
 * error text, and it has no calls of its own. A screen of build-screens (SRS-34 FR-8) gives its work to its
 * Drawer, unless it never ran.
 */
function delegatedTo(call, agentIds) {
  const target = call.input?.agentId;
  if (nameOf(call) === SCREEN_CALL) return agentIds.has(target) && (call.toolCalls?.length || call.output?.success) ? target : null;
  if (nameOf(call) !== DELEGATE || !agentIds.has(target)) return null;
  const notRun = !call.toolCalls?.length && call.output?.success === false && typeof call.output.payload !== 'string';
  return notRun ? null : target;
}

/** Every call with the agent that made it, and the agent it gave work to. */
function walk(calls, agentId, agentIds, out = []) {
  for (const c of calls ?? []) {
    const target = delegatedTo(c, agentIds);
    out.push({ call: c, agentId, target });
    walk(c.toolCalls, target ?? agentId, agentIds, out);
  }
  return out;
}

/**
 * The finding keys that are still left (prompt D): issues and warnings, also the dismissed ones, which
 * the page check no longer lists. Dismissing one fixes nothing.
 */
export const lintKeysOf = (view) => [
  ...view.issues, ...view.warnings, ...view.dismissed.filter((f) => lintLevel(f) !== 'hint'),
].map((f) => f.key);

const counted = (e) => hasKnownCost(e) || (Number.isFinite(e.cost) && Number.isInteger(e.calls));
const usdOf = (entries) => (entries.some(counted) ? sum(entries.filter(counted), (e) => e.cost) : null);

function agentRows({ agentId, totalMs, all, callTimes, usageEntries, holders }) {
  const rows = new Map();
  const row = (id) => {
    if (!rows.has(id)) rows.set(id, { agentId: id, runs: 0, totalMs: null });
    return rows.get(id);
  };
  // Who held the conversation: one agent for the whole turn, or each in turn after a handover.
  const held = holders.filter((h, i) => i === 0 || h.agentId !== holders[i - 1].agentId);
  if (held.length < 2) {
    const top = row(agentId);
    top.runs = 1;
    top.totalMs = num(totalMs);
  } else {
    held.forEach((h, i) => {
      const r = row(word(h.agentId) ?? 'unknown-agent');
      const end = held[i + 1]?.start ?? totalMs;
      r.runs += 1;
      r.totalMs = (r.totalMs ?? 0) + Math.max(0, end - (i === 0 ? 0 : h.start));
    });
  }
  for (const { call, target } of all) {
    if (!target) continue;
    const r = row(target);
    r.runs += 1;
    const times = callTimes?.get(idOf(call));
    if (times) r.totalMs = (r.totalMs ?? 0) + Math.max(0, (times.end ?? totalMs) - times.start);
  }
  for (const e of usageEntries ?? []) row(word(e.agentId) ?? 'unknown-agent');
  return [...rows.values()].map((r) => {
    const mine = usageEntries?.filter((e) => (word(e.agentId) ?? 'unknown-agent') === r.agentId);
    return {
      ...r,
      steps: mine ? sum(mine, callsIn) : null,
      ...Object.fromEntries(TOKEN_KEYS.map((k) => [k, mine ? sum(mine, (e) => e[k]) : null])),
      costUsd: mine ? usdOf(mine) : null,
    };
  });
}

function scriptRows({ agentId, all, scriptTimings }) {
  const agentOf = new Map(all.map((x) => [idOf(x.call), x.agentId]));
  if (scriptTimings?.length) {
    return scriptTimings.map((t) => ({
      agentId: agentOf.get(t.toolCallId) ?? null,
      waitMs: num(t.waitMs),
      runMs: num(t.runMs),
      codeChars: num(t.codeChars) ?? 0,
      ok: t.ok === true,
      errorType: word(t.errorType),
    }));
  }
  return all.filter((x) => nameOf(x.call) === RUN_SCRIPT).map(({ call }) => ({
    agentId: agentOf.get(idOf(call)) ?? agentId,
    waitMs: null,
    runMs: null,
    codeChars: typeof call.input?.code === 'string' ? call.input.code.length : 0,
    ok: call.output?.success === true,
    errorType: word(call.output?.error?.type),
  }));
}

// SRS-34 phase 2: the use of `ui` in the model's code, and what it still spends on helpers of its own.
const UI_CALL = /\bui\s*\.\s*(box|text|icon|frame)\b/g;
const isFunction = (n) => n?.type === 'FunctionDeclaration' || n?.type === 'ArrowFunctionExpression' || n?.type === 'FunctionExpression';

/** Characters of the functions a script declares (the outer ones), a rough count. 0 when it cannot be read. */
function helperCharsOf(code) {
  let ast;
  try {
    ast = acorn.parse(code, { ecmaVersion: 'latest', allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true });
  } catch {
    return 0;
  }
  let chars = 0;
  const visit = (node) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node.type !== 'string') return undefined;
    if (node.type === 'FunctionDeclaration' || (node.type === 'VariableDeclarator' && isFunction(node.init))) {
      chars += node.end - node.start;
      return undefined;
    }
    return Object.values(node).forEach(visit);
  };
  visit(ast);
  return chars;
}

const codeOf = (all) => all.filter((x) => nameOf(x.call) === RUN_SCRIPT && typeof x.call.input?.code === 'string').map((x) => x.call.input.code);

const savedOf = (call) => ([true, false, 'timeout', 'unsupported'].includes(call.output?.saved) ? call.output.saved : null);
const createdOf = (call) => (Array.isArray(call.output?.createdShapeIds) ? call.output.createdShapeIds.length : 0);
const flat = (calls) => (calls ?? []).flatMap((c) => [c, ...flat(c.toolCalls)]);

/** One row per screen of build-screens (SRS-34 FR-8), in the order given. Times and counts only. */
function screenRows({ all, callTimes, scriptTimings }) {
  return all.filter(({ call }) => nameOf(call) === SCREEN_CALL).map(({ call }, index) => {
    const under = flat(call.toolCalls);
    const run = under.filter((c) => nameOf(c) === RUN_SCRIPT);
    const times = callTimes?.get(idOf(call));
    const starts = under.map((c) => callTimes?.get(idOf(c))?.start).filter(Number.isFinite);
    const ids = new Set(run.map(idOf));
    const mine = scriptTimings?.filter((t) => ids.has(t.toolCallId));
    return {
      index,
      status: word(call.output?.payload?.status),
      startMs: num(times?.start),
      firstCallMs: starts.length ? Math.min(...starts) : null,
      endMs: num(times?.end),
      calls: under.length,
      scripts: run.length,
      scriptWaitMs: mine ? sum(mine, (t) => t.waitMs) : null,
      scriptRunMs: mine ? sum(mine, (t) => t.runMs) : null,
      codeChars: sum(run, (c) => c.input?.code?.length),
      created: sum(run, createdOf),
      ...screenTimes(under, callTimes),
    };
  });
}

/** Of one screen: first content, drawn (before the first check), and its last change (ready). */
function screenTimes(under, callTimes) {
  const end = (c) => callTimes?.get(idOf(c))?.end;
  const changes = under.filter((c) => changedBy(c) === true).map(end).filter(Number.isFinite);
  const checks = under.filter((c) => nameOf(c) === 'check-layout').map(end).filter(Number.isFinite);
  const checked = checks.length ? Math.min(...checks) : Infinity;
  const drawn = changes.filter((t) => t <= checked);
  return {
    firstContentMs: changes.length ? Math.min(...changes) : null,
    drawnMs: drawn.length ? Math.max(...drawn) : null,
    readyMs: changes.length ? Math.max(...changes) : null,
  };
}

/** Of each board of the page, for one agent or many: when something was first and last created in it. */
function boardRows(boards, calls) {
  return (boards ?? []).map((_, index) => {
    const ends = calls.filter((c) => c.boards?.includes(index) && c.endMs !== null).map((c) => c.endMs);
    return { index, firstContentMs: ends.length ? Math.min(...ends) : null, lastCreateMs: ends.length ? Math.max(...ends) : null };
  });
}

/**
 * One row per model step, from the usage entries. A step ends when its tools have ended; it starts where the one
 * before it ended. A Drawer's screen is found by its token counts among the steps seen on its stream.
 */
function stepRows({ usageEntries, startedAt, streams, all }) {
  if (!usageEntries || !Number.isFinite(startedAt)) return [];
  const screenOfBoard = new Map(all.filter(({ call }) => nameOf(call) === SCREEN_CALL).map(({ call }, i) => [call.input?.boardId, i]));
  const entries = usageEntries.filter((e) => !e.kind && Number.isFinite(e.at)).sort((a, b) => a.at - b.at);
  const streamOf = (e) => String(e.id).split(':')[0];
  const found = new Map(); // usage stream -> { screen, starts }
  for (const e of entries) {
    const seen = (streams ?? []).find((s) => s.steps.some((x) => x.inputTokens === e.inputTokens && x.outputTokens === e.outputTokens));
    if (e.agentId === 'drawer' && seen && !found.has(streamOf(e))) found.set(streamOf(e), seen);
  }
  const last = new Map();
  return entries.map((e) => {
    const stream = streamOf(e);
    const seen = found.get(stream);
    const own = seen?.steps.find((x) => x.inputTokens === e.inputTokens && x.outputTokens === e.outputTokens);
    const startAt = own?.startAt ?? last.get(stream) ?? parseInt(stream.split('_')[1], 36);
    last.set(stream, e.at);
    return {
      agentId: word(e.agentId) ?? 'unknown-agent',
      screen: screenOfBoard.get(seen?.boardId) ?? null,
      startMs: num(startAt - startedAt),
      endMs: e.at - startedAt,
      ...Object.fromEntries(TOKEN_KEYS.map((k) => [k, num(e[k])])),
      usd: counted(e) ? e.cost : null,
    };
  });
}

/** The most screens that had started their work and not ended. */
function overlap(rows) {
  const edges = rows.filter((r) => r.firstCallMs !== null && r.endMs !== null)
    .flatMap((r) => [[r.firstCallMs, 1], [r.endMs, -1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let now = 0;
  return edges.reduce((max, [, d]) => Math.max(max, (now += d)), 0);
}

function buildRow(all, rows) {
  const calls = all.filter(({ call }) => nameOf(call) === BUILD_SCREENS_ID).length;
  if (!calls) return null;
  const starts = rows.map((r) => r.startMs).filter((v) => v !== null);
  return { calls, screens: rows.length, boardsMs: starts.length ? Math.min(...starts) : null, maxAtOnce: overlap(rows) };
}

// Spike 6.17: methods that write to a shape or to the page. Property writes are seen as assignments.
const WRITERS = new Set(('resize rotate remove appendChild insertChild setParentIndex bringToFront sendToBack bringForward sendBackward '
  + 'addFlexLayout addGridLayout applyToken applyTokens addInteraction applyToText applyCharacters switchVariant').split(' '));

/** Whether the code writes something, by its text: a write to a local object counts too. */
function writesIn(code) {
  let ast;
  try {
    ast = acorn.parse(code, { ecmaVersion: 'latest', allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true });
  } catch {
    return false;
  }
  const visit = (node) => {
    if (Array.isArray(node)) return node.some(visit);
    if (!node || typeof node.type !== 'string') return false;
    if (node.type === 'AssignmentExpression' && node.left.type === 'MemberExpression') return true;
    if (node.type === 'CallExpression' && WRITERS.has(node.callee.property?.name)) return true;
    return Object.values(node).some(visit);
  };
  return visit(ast);
}

/** Whether a script changed the design: null for a call that is no script. */
function changedBy(call) {
  if (nameOf(call) !== RUN_SCRIPT) return null;
  const out = call.output;
  if (!out || out.undo?.rolledBack) return false;
  return createdOf(call) > 0 || out.stats?.opsSucceeded > 0 || (out.success === true && writesIn(String(call.input?.code ?? '')));
}

/** The screen of build-screens each call belongs to, by call id. */
function screenOfCalls(all) {
  const screenOf = new Map();
  all.filter(({ call }) => nameOf(call) === SCREEN_CALL).forEach(({ call }, index) => {
    for (const c of [call, ...flat(call.toolCalls)]) screenOf.set(idOf(c), index);
  });
  return screenOf;
}

/** Every call in order of its start, with counts only: shows how much of a run is spent on checks and repairs (D-10). */
function callRows({ all, callTimes, boards }) {
  const screenOf = screenOfCalls(all);
  return all.map(({ call, agentId }) => {
    const times = callTimes?.get(idOf(call));
    const ids = call.output?.createdShapeIds;
    const made = Array.isArray(ids) ? new Set(ids) : null;
    return {
      tool: nameOf(call),
      agentId,
      screen: screenOf.get(idOf(call)) ?? null,
      changed: changedBy(call),
      // the boards of the page, from the left, that hold something this call created
      boards: boards && made ? boards.flatMap((under, i) => (under.some((id) => made.has(id)) ? [i] : [])) : null,
      startMs: num(times?.start),
      endMs: num(times?.end),
      ok: (call.status || call.state) === 'success' && call.output?.success !== false,
      codeChars: typeof call.input?.code === 'string' ? call.input.code.length : 0,
      created: num(call.output?.createdShapeIdsTruncated) ?? (Array.isArray(ids) ? ids.length : null),
      saved: savedOf(call),
    };
  }).sort((a, b) => (a.startMs ?? 0) - (b.startMs ?? 0));
}

/** One run (SRS-34 FR-1.1). Every key is always there; what is not known is null. */
export function buildSpeedRecord({
  prompt = null, agentId, level = null, ok, errorType = null, reviewed = false, totalMs, firstOutputMs = null,
  firstShape = null, callTimes = null, messages = [], holders = [], agentIds = [], usageEntries = null,
  scriptTimings = null, page = null, edit = null, checks = null,
  startedAt = null, streams = null, boards = null, variant = null,
}) {
  const ids = new Set(agentIds);
  const top = word(agentId) ?? 'unknown-agent';
  // each message's calls are its own agent's; `agentId` is the one the run started with
  const all = messages.flatMap((m) => walk(m.toolCalls, word(m.agentId) ?? top, ids));
  const scripts = scriptRows({ agentId: top, all, scriptTimings });
  const screens = screenRows({ all, callTimes, scriptTimings });
  const toolNames = {};
  for (const { call } of all) toolNames[nameOf(call)] = (toolNames[nameOf(call)] ?? 0) + 1;
  const entries = usageEntries ?? [];
  const calls = callRows({ all, callTimes, boards });
  return {
    v: 1,
    prompt: word(prompt),
    agentId: top,
    level: word(level),
    models: [...new Set(entries.map((e) => word(e.modelId)).filter(Boolean))],
    ok: ok === true,
    errorType: word(errorType),
    reviewed: reviewed === true,
    firstOutputMs: num(firstOutputMs),
    firstShapeMs: num(firstShape?.ms),
    firstShapeSource: Number.isFinite(firstShape?.ms) ? firstShape.source : null,
    totalMs: num(totalMs),
    agents: agentRows({ agentId: top, totalMs, all, callTimes, usageEntries, holders }),
    tokens: Object.fromEntries(TOKEN_KEYS.map((k) => [k, usageEntries ? sum(entries, (e) => e[k]) : null])),
    cost: {
      usd: usdOf(entries),
      estimated: entries.some((e) => e.costSource === 'estimate' || e.estimated === true),
      partial: entries.some((e) => (Number.isInteger(e.unknownCalls) ? e.unknownCalls > 0 : !hasKnownCost(e))),
    },
    scripts,
    scriptChars: sum(scripts, (s) => s.codeChars),
    uiCalls: sum(codeOf(all), (code) => code.match(UI_CALL)?.length),
    helperChars: sum(codeOf(all), helperCharsOf),
    toolNames,
    calls,
    screens,
    boards: boardRows(boards, calls),
    steps: stepRows({ usageEntries, startedAt, streams, all }),
    // spike 6.17: which variant of build-screens ran
    variant: variant && { on: variant.on === true, t1: word(variant.t1), t2: variant.t2 === true },
    build: buildRow(all, screens),
    page: { shapesBefore: num(page?.shapesBefore), shapesAfter: num(page?.shapesAfter) },
    // the checklist of a run of the gate (FR-6.3): counts only
    checks: checks && { passed: num(checks.passed), total: num(checks.total), findings: num(checks.findings) },
    // phases 5 and 6 fill the times
    edit: {
      readMs: num(edit?.readMs), planMs: num(edit?.planMs), writeMs: num(edit?.writeMs), checkMs: num(edit?.checkMs),
      findingsFixed: num(edit?.findingsFixed), findingsLeft: num(edit?.findingsLeft), doneBy: word(edit?.doneBy),
    },
  };
}

const stepsOf = (r) => (r.agents.some((a) => a.steps !== null) ? sum(r.agents, (a) => a.steps) : null);
const scriptTime = (r, key) => (r.scripts.every((s) => s[key] !== null) ? sum(r.scripts, (s) => s[key]) : null);
const MEASURES = {
  firstOutputMs: (r) => r.firstOutputMs,
  firstShapeMs: (r) => r.firstShapeMs,
  totalMs: (r) => r.totalMs,
  steps: stepsOf,
  scriptChars: (r) => r.scriptChars,
  uiCalls: (r) => r.uiCalls ?? null,
  helperChars: (r) => r.helperChars ?? null,
  ...Object.fromEntries(TOKEN_KEYS.map((k) => [k, (r) => r.tokens[k]])),
  scriptWaitMs: (r) => scriptTime(r, 'waitMs'),
  scriptRunMs: (r) => scriptTime(r, 'runMs'),
  costUsd: (r) => r.cost.usd,
};

function median(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const seconds = (ms) => (ms === null ? '-' : `${(ms / 1000).toFixed(1)} s`);
const count = (n) => (n === null ? '-' : String(Math.round(n)));

/** The line of the table in §10 of the SRS. */
function tableRow(phase, prompt, runs, m, values) {
  const models = [...new Set(runs.flatMap((r) => r.models))].join(' + ') || '-';
  const levels = [...new Set(runs.map((r) => r.level).filter(Boolean))].join(' + ') || '-';
  const usd = m.costUsd === null ? '-' : `${m.costUsd.toFixed(4)}${runs.some((r) => r.cost.partial) ? '+' : ''}`;
  const each = values.totalMs.map((v) => (v / 1000).toFixed(1)).join(', ');
  return `| ${[
    phase, prompt, `${models}, ${levels}`, seconds(m.firstOutputMs), seconds(m.firstShapeMs), seconds(m.totalMs), count(m.steps),
    `${count(m.inputTokens)} / ${count(m.cachedInputTokens)} / ${count(m.outputTokens)}`,
    `${seconds(m.scriptWaitMs)} / ${seconds(m.scriptRunMs)}`, usd, `${runs.length}: ${each} s`,
  ].join(' | ')} |`;
}

/** Median and every value per prompt (FR-1.3). Failed runs are counted apart and kept out of the numbers. */
export function summarizeRuns(records = [], phase = 'Baseline') {
  const out = {};
  // A to D first, then the runs of the gate in the order of their names
  const prompts = ['A', 'B', 'C', 'D', ...[...new Set(records.map((r) => r.prompt))].filter((p) => /^[EK]\d$/.test(p)).sort()];
  for (const prompt of prompts) {
    const mine = records.filter((r) => r.prompt === prompt);
    if (!mine.length) continue;
    const runs = mine.filter((r) => r.ok);
    const values = Object.fromEntries(Object.entries(MEASURES).map(([k, f]) => [k, runs.map(f).filter((v) => v !== null)]));
    const medians = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, median(v)]));
    const counts = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.length]));
    out[prompt] = {
      n: runs.length, failed: mine.length - runs.length, median: medians, values, counts,
      row: tableRow(phase, prompt, runs, medians, values),
    };
  }
  return out;
}

/** The last runs, in memory and in the given storage (localStorage), so a reload keeps them. */
export function createSpeedStore(storage) {
  let runs = [];
  try {
    const saved = JSON.parse(storage.getItem(SPEED_RUNS_KEY) ?? '[]');
    if (Array.isArray(saved)) runs = saved;
  } catch {
    // unreadable: start again
  }
  const write = () => {
    try {
      storage.setItem(SPEED_RUNS_KEY, JSON.stringify(runs));
    } catch {
      // no room: the runs stay in memory
    }
  };
  return {
    all: () => [...runs],
    save(record) {
      runs = [...runs, record].slice(-SPEED_RUNS_CAP);
      write();
    },
    clear() {
      const removed = runs.length;
      runs = [];
      write();
      return removed;
    },
  };
}
