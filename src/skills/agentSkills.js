/**
 * Per-call skill settings for an agent (SRS-8 FR-6.1, FR-6.5, FR-6.6, FR-7.2, NFR-1).
 * Called from `prepareCall`; reads only the turn snapshot. An agent with no visible skills gets
 * exactly its previous instructions, and the skill tools are hidden from it.
 */
import { buildSkillInstructions } from './resolve.js';
import { SKILL_TOOL_IDS } from './toolIds.js';

/**
 * @param {string} agentId
 * @param {{ instructions?: string, tools?: Record<string, unknown> }} args  prepareCall args
 * @param {object|null} snapshot  the turn snapshot (`{ perAgent: { [agentId]: view } }`)
 * @returns {{ instructions?: string, activeTools?: string[] }}
 */
export function skillCallSettings(agentId, args, snapshot) {
  const toolNames = Object.keys(args?.tools ?? {});
  const hasSkillTools = toolNames.some((n) => SKILL_TOOL_IDS.includes(n));
  const view = snapshot?.perAgent?.[agentId];
  const visible = view?.visible?.length ?? 0;

  const out = {};
  if (hasSkillTools) {
    out.activeTools = visible ? toolNames : toolNames.filter((n) => !SKILL_TOOL_IDS.includes(n));
  }
  const block = view ? buildSkillInstructions(view) : '';
  if (block) out.instructions = `${args?.instructions ?? ''}\n\n${block}`;
  return out;
}
