// SRS-14 FR-7, D-2: the words around the numbers (shared by the header and the agent badge).
import { getAgentById } from '@/stores/agentsStore';
import { BACKGROUND_AGENT_ID, entriesForKey, formatCost, summarizeUsage } from '@/utils/usageLedger';
import { fastEditsBuilt } from '@/utils/fastEditSwitch';

export function agentLabel(agentId) {
  // SRS-34 FR-11.11: fast edits are named only where they can run
  if (agentId === BACKGROUND_AGENT_ID) return `Background (titles, images, design judge${fastEditsBuilt() ? ', fast edits' : ''})`;
  return getAgentById(agentId)?.name || agentId;
}

const SOURCE_TEXT = {
  'openrouter-list': "OpenRouter's list prices",
  'openai-table': "OpenAI's prices",
};

/** FR-7.4: where the numbers come from. */
export function sourceLine(summary) {
  const parts = [];
  if (summary.reported) parts.push('Reported by OpenRouter');
  if (summary.estimated) {
    const from = (summary.estimateSources || []).map((s) => SOURCE_TEXT[s] || s).join(' and ') || 'list prices';
    parts.push(`Estimated from ${from}${summary.priceDate ? ` of ${summary.priceDate}` : ''}`);
  }
  return parts.join('. ');
}

/** FR-7.3 */
export const unknownNote = (n) => `Cost not reported for ${n} ${n === 1 ? 'call' : 'calls'} (stopped or not in the price list)`;

/** D-2, FR-7.6: the cost of one answer (its calls, sub-agents included), for the badge tooltip. */
export function answerCostText(entries, costKey) {
  const mine = entriesForKey(entries, costKey);
  if (!mine.length) return null;
  const s = summarizeUsage(mine);
  if (s.calls === s.unknownCalls) return 'Cost of this answer: not reported';
  return `Cost of this answer: ${formatCost(s.cost, { estimated: s.estimated, partial: s.partial, precise: true })}`;
}
