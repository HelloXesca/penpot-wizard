// E2E-only. The `agent-run` command: drives the real chat agent for one prompt and optional
// follow-ups in the SAME conversation (SRS-8 V-2 sticky skills), with an evaluation arm (E-1).
// All store access goes through `deps` so the logic is unit-testable.
//
// args: { prompt, agentId, executionMode?, followups?: string[], arm?: 'skill'|'rag'|'both', level? }
//   arm 'skill': the agent has no design-styles-rag tool for this run
//   arm 'rag'  : the design-styles skill is switched off for this run
//   level      : SRS-7 intelligence level, set before every message (the app resets it after each turn)

import { isSkillToolId } from '@/skills/toolIds';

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

/**
 * deps: { getAgents, setAgents, buildAgentRuntime, createAgentInstance, withSkillTools,
 *         createNewConversation, sendUserMessage, getStreamingToolCalls, getMessages,
 *         getSkillOn, commitSkillOn, setLevel, now, sleep? }
 */
export function createAgentRunner(deps) {
  const now = deps.now || Date.now;
  return async function agentRun({ prompt, agentId, executionMode, followups = [], arm = 'both', level }) {
    const started = now();
    const original = deps.getAgents().find((a) => a.id === agentId);
    const prevSkillOn = deps.getSkillOn();
    let skillOnChanged = false;
    let timer;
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

      const seen = new Map();
      let firstShapeMs;
      const poll = () => {
        for (const c of flattenCalls(deps.getStreamingToolCalls())) {
          const k = c.id || c.toolCallId;
          if (k && !seen.has(k)) seen.set(k, now() - started);
          if (firstShapeMs === undefined && String(nameOf(c)).startsWith('create-') && stateOf(c) === 'success') firstShapeMs = now() - started;
        }
      };
      timer = setInterval(poll, 300);

      await deps.createNewConversation(agentId);
      const turns = [];
      const prompts = [prompt, ...followups.map(String)];
      let firstMsgs = [];
      for (const p of prompts) {
        const before = deps.getMessages().length;
        if (level) deps.setLevel(level);
        await deps.sendUserMessage(p);
        poll();
        const msgs = deps.getMessages().slice(before);
        const assistant = msgs.filter((m) => m.role === 'assistant');
        turns.push(turnData(p, assistant));
        if (turns.length === 1) firstMsgs = assistant;
      }
      clearInterval(timer);

      const calls = firstMsgs.flatMap((m) => m.toolCalls || []);
      const failed = firstMsgs.find((m) => m.errorType);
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
      };
    } catch (e) {
      return { ok: false, wallMs: now() - started, error: e instanceof Error ? e.message : String(e) };
    } finally {
      if (timer) clearInterval(timer);
      if (skillOnChanged) deps.commitSkillOn(prevSkillOn);
      if (original && (executionMode || arm === 'skill')) {
        // put the agent entry back as it was (instance and execution mode)
        deps.setAgents(deps.getAgents().map((a) => (a.id === agentId ? original : a)));
      }
    }
  };
}
