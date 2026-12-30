// E2E-only. The `agent-run` command: drives the real chat agent for one prompt and optional
// follow-ups in the SAME conversation (SRS-8 V-2 sticky skills), with an evaluation arm (E-1).
// All store access goes through `deps` so the logic is unit-testable.
//
// args: { prompt, agentId, executionMode?, followups?: string[], arm?: 'skill'|'rag'|'both', level? }
//   arm 'skill': the agent has no design-styles-rag tool for this run
//   arm 'rag'  : the design-styles skill is switched off for this run
//   level      : SRS-7 intelligence level, set before every message (the app resets it after each turn)
//   speed      : 'A'..'D' (SRS-34 FR-1.2): the fixed prompt and agent of speedPrompts.js; the reply is
//                { ok, speed } only, so no message or design content leaves. `clean` empties the page first.
// Every reply has `speed`, the record of the first turn (speedRecord.js).

import { isSkillToolId } from '@/skills/toolIds';
import { SPEED_PROMPTS, searchResultsScript } from './speedPrompts.js';
import { buildSpeedRecord } from './speedRecord.js';

export const RAG_TOOL_ID = 'design-styles-rag';
export const DESIGN_STYLES_SKILL_ID = 'builtin:design-styles';
const OUTPUT_TOOLS = (name) => typeof name === 'string' && (isSkillToolId(name) || name === RAG_TOOL_ID);

const nameOf = (c) => c.toolName || c.name || c.id;
const stateOf = (c) => c.status || c.state;

/** Every tool call, sub-agent calls included. */
export function flattenCalls(calls = []) {
  const out = [];
  for (const c of calls) {
    out.push(c);
    if (Array.isArray(c.toolCalls) && c.toolCalls.length) out.push(...flattenCalls(c.toolCalls));
  }
  return out;
}

const lenOf = (o) => {
  if (o === undefined || o === null) return 0;
  if (typeof o === 'string') return o.length;
  try { return JSON.stringify(o).length; } catch { return 0; }
};

const briefInput = (input) => {
  if (input === undefined) return undefined;
  const s = typeof input === 'string' ? input : JSON.stringify(input);
  return s.length > 160 ? `${s.slice(0, 160)}...` : s;
};

/** Per-turn data from the assistant messages stored for the turn. */
export function turnData(prompt, assistant) {
  const top = assistant.flatMap((m) => m.toolCalls || []);
  const all = flattenCalls(top);
  const skillCalls = all.filter((c) => isSkillToolId(nameOf(c)));
  const measured = all.filter((c) => OUTPUT_TOOLS(nameOf(c)));
  return {
    prompt,
    toolCalls: all.length,
    calls: all.slice(0, 80).map((c) => ({ name: nameOf(c), status: stateOf(c), input: briefInput(c.input ?? c.args ?? c.arguments) })),
    skillCalls: skillCalls.length,
    // The chat stores a shortened output for skill tools (SRS-8 FR-7.3), so these are STORED lengths.
    skillOutputChars: measured.reduce((n, c) => n + lenOf(c.output), 0),
    outputsPresent: measured.filter((c) => c.output !== undefined).length,
    lastText: String(assistant[assistant.length - 1]?.content || '').slice(0, 600),
  };
}

const LATE_COST_STEPS = 20; // of 1 s: OpenRouter's cost can arrive 15 s after the call
const CREATE_TOOL = (name) => String(name).startsWith('create-');
const idOf = (c) => c.id || c.toolCallId;
const ended = (c) => ['success', 'error'].includes(stateOf(c));

/** A measuring step: absent or failing, its value is null and the run goes on. */
async function attempt(f) {
  if (!f) return null;
  try {
    return (await f()) ?? null;
  } catch {
    return null;
  }
}

/**
 * The first shape when the plugin probe saw none: the end of the first script that drew, or of the
 * first create- tool. Both are later than the shape itself.
 */
function firstShapeFromCalls(calls, callTimes) {
  let best = null;
  for (const c of flattenCalls(calls)) {
    const end = callTimes.get(idOf(c))?.end;
    if (!Number.isFinite(end)) continue;
    let source = null;
    if (nameOf(c) === 'run-script' && c.output?.createdShapeIds?.length && !c.output.undo?.rolledBack) source = 'script-end';
    else if (CREATE_TOOL(nameOf(c)) && stateOf(c) === 'success') source = 'tool';
    if (source && (!best || end < best.ms)) best = { ms: end, source };
  }
  return best;
}

/** Why a speed run cannot start, or null. Sets up the page: cleaning and, for D, the screen and its text. */
async function preparePage(deps, fixed, clean) {
  if (clean) {
    try {
      if (!deps.probe) throw new Error('this build cannot clean the page');
      await deps.probe.clear();
    } catch (e) {
      return { error: `not cleaned: ${e instanceof Error ? e.message : e}` };
    }
  }
  const before = await attempt(deps.probe?.watch);
  await attempt(deps.probe?.read);
  const shapes = before?.count;
  if (Number.isFinite(shapes)) {
    if (fixed.needs === 'resultOfA' && shapes === 0) return { error: `prompt ${fixed.id} needs the result of A on the page; it is empty` };
    if (fixed.needs !== 'resultOfA' && shapes > 0) return { error: `prompt ${fixed.id} needs an empty page; it has ${shapes} shapes` };
  }
  if (fixed.needs !== 'searchResults') return { text: fixed.text };
  const drawn = await attempt(() => deps.runSetupScript(searchResultsScript()));
  if (!drawn?.success) return { error: 'the screen of prompt D was not drawn' };
  const text = await attempt(deps.fixRequestText);
  if (!text) return { error: 'the page check gave no text for prompt D' };
  return { text };
}

/** The usage entries of the turn, waiting for costs that arrive late (not counted in the time). */
async function turnEntries(deps, known, waitForCosts) {
  if (!deps.getUsageEntries) return null;
  const read = () => deps.getUsageEntries().filter((e) => !known.has(e.id));
  const sleep = deps.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const late = (e) => e.costSource === 'pending' || (e.costSource === 'unknown' && !!e.generationId);
  let entries = await attempt(read);
  for (let i = 0; waitForCosts && i < LATE_COST_STEPS && entries?.some(late); i += 1) {
    await sleep(1000);
    entries = await attempt(read);
  }
  return entries;
}

/**
 * deps: { getAgents, setAgents, buildAgentRuntime, createAgentInstance, withSkillTools,
 *         createNewConversation, sendUserMessage, getStreamingToolCalls, getMessages,
 *         getSkillOn, commitSkillOn, setLevel, now, sleep? }
 * Measuring (SRS-34), each optional: subscribeStreaming(fn) -> stop, getStreaming(), getUsageEntries(),
 *         takeScriptTimings(), probe: { watch(), read(), clear() }, runSetupScript(code), fixRequestText(),
 *         lintKeys(), saveSpeedRun(record)
 */
export function createAgentRunner(deps) {
  const now = deps.now || Date.now;
  return async function agentRun({ prompt, agentId, executionMode, followups = [], arm = 'both', level, speed, clean }) {
    const started = now();
    let fixed = null;
    if (speed !== undefined) {
      if (!Object.hasOwn(SPEED_PROMPTS, speed)) return { ok: false, wallMs: 0, error: `no speed prompt ${speed}; use A, B, C or D` };
      fixed = SPEED_PROMPTS[speed];
      agentId = fixed.agentId;
    }
    const original = deps.getAgents().find((a) => a.id === agentId);
    const prevSkillOn = deps.getSkillOn();
    let skillOnChanged = false;
    let timer;
    let stopSubscription;
    // SRS-34: what is measured of the first turn, from just before its message is sent.
    let turn = null; // { startedAt, callTimes, firstOutputMs, known, page }
    let record = null;
    let probeRead = false;
    let lintBefore = null;

    const readProbe = () => {
      probeRead = true;
      return attempt(deps.probe?.read);
    };
    const track = () => {
      if (!turn || record || turn.done) return;
      const t = now() - turn.startedAt;
      const list = flattenCalls(deps.getStreamingToolCalls());
      if (turn.firstOutputMs === null && (list.length || deps.getStreaming?.()?.content)) turn.firstOutputMs = t;
      for (const c of list) {
        const k = idOf(c);
        if (!turn.callTimes.has(k)) turn.callTimes.set(k, { start: t, end: null });
        const times = turn.callTimes.get(k);
        if (times.end === null && ended(c)) times.end = t;
      }
      if (list.length) turn.streamed = deps.getStreamingToolCalls();
    };
    const finishRecord = async ({ assistant = [], outcome, thrown }) => {
      const totalMs = now() - turn.startedAt;
      track();
      turn.done = true;
      for (const times of turn.callTimes.values()) times.end ??= totalMs;
      const probe = await readProbe();
      const scriptTimings = await attempt(deps.takeScriptTimings);
      const usageEntries = await turnEntries(deps, turn.known, !!fixed);
      const stored = assistant.flatMap((m) => m.toolCalls || []);
      const calls = stored.length ? stored : turn.streamed;
      const failed = assistant.find((m) => m.errorType);
      let errorType = failed?.errorType ?? null;
      if (thrown) errorType = thrown.name || 'Error';
      else if (!errorType && outcome === 'stopped') errorType = 'Stopped';
      else if (!errorType && (outcome === 'error' || outcome === 'none')) errorType = 'NoAnswer';
      // The probe saw it, or it is worked out from the calls. A probe that saw no new shape on the page
      // stands: nothing was added to it (an edit inside a board).
      let firstShape = null;
      if (Number.isFinite(probe?.firstShapeAfterMs)) firstShape = { ms: probe.firstShapeAfterMs, source: 'probe' };
      else if (!(Number.isFinite(probe?.count) && Number.isFinite(turn.page.shapesBefore) && probe.count <= turn.page.shapesBefore)) {
        firstShape = firstShapeFromCalls(calls, turn.callTimes);
      }
      let edit = null;
      if (fixed?.needs === 'searchResults') {
        const after = await attempt(deps.lintKeys);
        if (lintBefore && after) {
          const left = new Set(after);
          edit = { findingsFixed: lintBefore.filter((k) => !left.has(k)).length, findingsLeft: left.size, doneBy: 'agent' };
        }
      }
      record = buildSpeedRecord({
        prompt: fixed?.id ?? null, agentId, level: level || assistant[0]?.level || null, ok: !errorType, errorType,
        totalMs, firstOutputMs: turn.firstOutputMs, firstShape, callTimes: turn.callTimes, calls,
        agentIds: deps.getAgents().map((a) => a.id), usageEntries, scriptTimings,
        page: { shapesBefore: turn.page.shapesBefore, shapesAfter: probe?.count }, edit,
      });
      if (fixed) await attempt(() => deps.saveSpeedRun?.(record));
    };
    try {
      if (!original) return { ok: false, wallMs: 0, error: `no agent ${agentId}` };
      if (executionMode || arm === 'skill') {
        const base = { ...original, ...(executionMode ? { executionMode } : {}) };
        const { tools, instructions } = deps.buildAgentRuntime(base, { engineAvailable: true });
        const withSkills = deps.withSkillTools(tools);
        if (arm === 'skill') delete withSkills[RAG_TOOL_ID];
        const instance = deps.createAgentInstance({ instructions, tools: withSkills, maxSteps: base.maxSteps, agentId });
        deps.setAgents(deps.getAgents().map((a) => (a.id === agentId ? { ...a, ...(executionMode ? { executionMode } : {}), instance } : a)));
      }
      if (arm === 'rag') {
        const res = deps.commitSkillOn({ ...prevSkillOn, [DESIGN_STYLES_SKILL_ID]: false });
        skillOnChanged = !res || res.ok !== false;
      }

      if (fixed) {
        const ready = await preparePage(deps, fixed, clean === true);
        if (ready.error) return { ok: false, wallMs: now() - started, error: ready.error };
        prompt = ready.text;
        if (fixed.needs === 'searchResults') lintBefore = await attempt(deps.lintKeys);
      }

      const seen = new Map();
      let firstShapeMs;
      const poll = () => {
        for (const c of flattenCalls(deps.getStreamingToolCalls())) {
          const k = c.id || c.toolCallId;
          if (k && !seen.has(k)) seen.set(k, now() - started);
          if (firstShapeMs === undefined && CREATE_TOOL(nameOf(c)) && stateOf(c) === 'success') firstShapeMs = now() - started;
        }
        track();
      };
      // without a subscription the call times come from polling, so it polls more often
      timer = setInterval(poll, deps.subscribeStreaming ? 300 : 100);

      await deps.createNewConversation(agentId);
      const turns = [];
      const prompts = [prompt, ...followups.map(String)];
      let firstMsgs = [];
      for (const p of prompts) {
        const before = deps.getMessages().length;
        if (level) deps.setLevel(level);
        if (!turn) {
          await attempt(deps.takeScriptTimings); // empties what earlier scripts left
          const watched = await attempt(deps.probe?.watch);
          const known = new Set((await attempt(deps.getUsageEntries))?.map((e) => e.id));
          stopSubscription = deps.subscribeStreaming?.(poll);
          turn = { startedAt: now(), callTimes: new Map(), streamed: [], firstOutputMs: null, known, page: { shapesBefore: watched?.count } };
        }
        const sent = await deps.sendUserMessage(p);
        poll();
        const msgs = deps.getMessages().slice(before);
        const assistant = msgs.filter((m) => m.role === 'assistant');
        if (!record) await finishRecord({ assistant, outcome: sent?.outcome });
        turns.push(turnData(p, assistant));
        if (turns.length === 1) firstMsgs = assistant;
      }
      clearInterval(timer);

      const calls = firstMsgs.flatMap((m) => m.toolCalls || []);
      const failed = firstMsgs.find((m) => m.errorType);
      if (fixed) return { ok: record.ok, speed: record };
      const brief = (c) => ({ name: nameOf(c), status: stateOf(c), error: c.error ? String(c.error).slice(0, 200) : undefined, tMs: seen.get(c.id || c.toolCallId), input: c.input ?? c.args ?? c.arguments, keys: Object.keys(c) });
      return {
        ok: !failed,
        ...(failed ? { errorType: failed.errorType } : {}),
        wallMs: now() - started,
        arm,
        ...(level ? { level } : {}),
        ...(firstShapeMs !== undefined ? { firstShapeMs } : {}),
        assistantMessages: firstMsgs.length,
        toolCalls: calls.length,
        calls: calls.slice(0, 80).map(brief),
        lastText: String(firstMsgs[firstMsgs.length - 1]?.content || '').slice(0, 1500),
        turns,
        speed: record,
      };
    } catch (e) {
      if (turn && !record) await attempt(() => finishRecord({ thrown: e instanceof Error ? e : new Error('failed') }));
      // an error text can quote the request: a speed run does not return it
      if (fixed && record) return { ok: false, speed: record };
      return { ok: false, wallMs: now() - started, error: e instanceof Error ? e.message : String(e), ...(record ? { speed: record } : {}) };
    } finally {
      if (timer) clearInterval(timer);
      stopSubscription?.();
      if (turn && !probeRead) await readProbe(); // stops the plugin's timer
      if (skillOnChanged) deps.commitSkillOn(prevSkillOn);
      if (original && (executionMode || arm === 'skill')) {
        // put the agent entry back as it was (instance and execution mode)
        deps.setAgents(deps.getAgents().map((a) => (a.id === agentId ? original : a)));
      }
    }
  };
}
