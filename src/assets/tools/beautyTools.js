// SRS-15 FR-21, FR-22: channel A. The beauty linter's suggestions reach the agent in the result
// of check-layout and of beauty-check; dismiss-suggestion marks one as not a problem.
// Panel code: these tools are not scriptable and the plugin bundle does not import this file.
import { z } from 'zod';
import { getActiveConversationId } from '@/stores/activeConversationStore';
import { $guardrails, activeRuleIds } from '@/stores/settingsStore';
import {
  $beautyFile, lintNow, getSuggestionContext, recordGiven, dismissSuggestion,
} from '@/stores/beautyLintStore';
import { eligibleSuggestions, formatSuggestionsBlock, inSubtree } from '@/utils/beautySuggestions';
import { checkLayoutHooks } from './functionTools';

export const BEAUTY_TOOL_IDS = ['beauty-check', 'dismiss-suggestion'];
const OFF_TEXT = 'Suggestions to the agent are turned off in Settings > Guardrails.';
const UNAVAILABLE = 'Beauty suggestions are not available right now.';

const agentOf = (options) => {
  const chain = options?.experimental_context?.delegationChain;
  return Array.isArray(chain) && chain.length ? chain[chain.length - 1] : null;
};

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/**
 * FR-21.1, FR-21.9: the suggestions for what the agent changed in this turn.
 * @returns {{ text: string, count: number, more: number, leftOut: object, off?: true }}
 */
export async function suggestionsFor({ shapeId } = {}, options) {
  const g = $guardrails.get();
  if (!g.suggest) return { off: true, text: OFF_TEXT, count: 0, more: 0, leftOut: {} };
  try {
    const reply = await lintNow({
      ...(shapeId ? { shapeIds: [shapeId] } : { scope: 'page' }),
      rules: activeRuleIds(g, 'suggest'),
    });
    let findings = reply.findings;
    if (shapeId) findings = findings.filter((f) => inSubtree(f, shapeId, reply.units));
    const context = await getSuggestionContext({ pageId: reply.scope?.pageId ?? null });
    const file = $beautyFile.get();
    const { eligible, leftOut } = eligibleSuggestions(findings, { settings: g, ignored: file.ignored, dismissed: file.dismissed, context });
    const { block, given, more } = formatSuggestionsBlock(eligible);
    if (given.length) recordGiven(getActiveConversationId(), given, { channel: 'A', agentId: agentOf(options) });
    const notes = [];
    const older = leftOut.baseline + leftOut.untouched;
    if (older) notes.push(`${plural(older, 'other finding')} ${older === 1 ? 'was' : 'were'} left out: ${older === 1 ? 'it was' : 'they were'} there before this turn or ${older === 1 ? 'is' : 'are'} not about shapes you changed.`);
    if (leftOut.untracked) notes.push(`${plural(leftOut.untracked, 'finding')} ${leftOut.untracked === 1 ? 'was' : 'were'} left out: this turn's changes are not tracked yet.`);
    const text = [block || 'No beauty suggestions.', ...notes].join('\n');
    return { text, count: given.length, more, leftOut };
  } catch {
    return { text: UNAVAILABLE, count: 0, more: 0, leftOut: {}, failed: true };
  }
}

export async function runBeautyCheck({ shapeId } = {}, options) {
  const r = await suggestionsFor({ shapeId }, options);
  const left = Object.values(r.leftOut ?? {}).reduce((a, b) => a + b, 0);
  const message = r.off ? OFF_TEXT : r.failed ? UNAVAILABLE : r.count ? `${plural(r.count, 'suggestion')}.` : 'No suggestions.';
  return {
    success: true,
    message,
    payload: { suggestions: r.text, count: r.count, more: r.more, leftOut: left, ...(r.off ? { suggestionsOff: true } : {}) },
  };
}

export async function runDismissSuggestion({ key, reason }, options) {
  const r = dismissSuggestion({ key, reason, conversationId: getActiveConversationId(), agentId: agentOf(options) });
  if (!r.ok) return { success: false, message: r.message, payload: { error: r.error } };
  return { success: true, message: 'Dismissed. The user can restore it in the beauty check list.', payload: { key } };
}

/** FR-21.1: adds `suggestions` to the check-layout result. Never changes success or message, never throws. */
export function installCheckLayoutSuggestions() {
  checkLayoutHooks.suggestions = async (response, input, options) => {
    if (!response?.success || response.payload?.pluginUnavailable) return response;
    try {
      const r = await suggestionsFor(input, options);
      return { ...response, payload: { ...(response.payload ?? {}), suggestions: r.text } };
    } catch {
      return response;
    }
  };
}
installCheckLayoutSuggestions();

export const beautyTools = [
  {
    id: 'beauty-check',
    name: 'beautyCheck',
    description: 'Read only. Measures what you drew in this turn (centring, near-aligned edges, uneven gaps, text contrast) and returns suggestions in a <beauty-suggestions> block. Suggestions may be wrong: fix the real ones, dismiss the others with dismiss-suggestion. Says how many older findings were left out.',
    inputSchema: z.object({
      shapeId: z.string().min(1).optional().describe('Shape to check, with everything below it. Omit for the current page.'),
    }),
    function: runBeautyCheck,
  },
  {
    id: 'dismiss-suggestion',
    name: 'dismissSuggestion',
    description: 'Marks one beauty suggestion as not a problem, with a short reason (for example "intentionally left-aligned"). Use the key in square brackets from a <beauty-suggestions> block. The user sees the reason and can undo it.',
    inputSchema: z.object({
      key: z.string().min(2).max(20),
      reason: z.string().min(1).max(200),
    }),
    function: runDismissSuggestion,
  },
];
