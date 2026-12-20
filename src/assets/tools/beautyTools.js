// SRS-15 FR-21, FR-22: channel A is check-layout (what the agent changed in this turn);
// beauty-check gives every finding in its scope (FR-21.11); dismiss-suggestion marks one as not a problem.
// Panel code: these tools are not scriptable and the plugin bundle does not import this file.
import { z } from 'zod';
import { getActiveConversationId } from '@/stores/activeConversationStore';
import { $guardrails, activeRuleIds } from '@/stores/settingsStore';
import {
  $beautyFile, lintNow, getSuggestionContext, recordGiven, dismissSuggestion,
} from '@/stores/beautyLintStore';
import {
  eligibleSuggestions, formatSuggestionsBlock, inSubtree, allFindingsForCheck, formatCheckBlock, leftOutNote, plural,
} from '@/utils/beautySuggestions';
import { BEAUTY_RULES, switchesFor } from '@/utils/beautyRulesInfo';
import { checkLayoutHooks } from './functionTools';

export const BEAUTY_TOOL_IDS = ['beauty-check', 'dismiss-suggestion'];
const OFF_TEXT = 'Suggestions to the agent are turned off in Settings > Guardrails.';
const UNAVAILABLE = 'Beauty suggestions are not available right now.';

const agentOf = (options) => {
  const chain = options?.experimental_context?.delegationChain;
  return Array.isArray(chain) && chain.length ? chain[chain.length - 1] : null;
};

/**
 * FR-21.1: channel A, the suggestions for what the agent changed in this turn (check-layout).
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
    const note = leftOutNote(leftOut);
    const text = [block || 'No beauty suggestions about what you changed in this turn.', ...(note ? [note] : [])].join('\n');
    return { text, count: given.length, more, leftOut };
  } catch {
    return { text: UNAVAILABLE, count: 0, more: 0, leftOut: {}, failed: true };
  }
}

/** FR-21.11: every finding in the scope, tagged. @returns {{ text, count, more, total, counts, rulesOff, off?, failed? }} */
export async function fullCheckFor({ shapeId } = {}, options) {
  const g = $guardrails.get();
  const none = { count: 0, more: 0, total: 0, counts: {}, rulesOff: [] };
  if (!g.suggest) return { ...none, off: true, text: OFF_TEXT };
  try {
    const reply = await lintNow({ ...(shapeId ? { shapeIds: [shapeId] } : { scope: 'page' }), rules: activeRuleIds(g, 'suggest') });
    let findings = reply.findings;
    if (shapeId) findings = findings.filter((f) => inSubtree(f, shapeId, reply.units));
    const context = await getSuggestionContext({ pageId: reply.scope?.pageId ?? null });
    const file = $beautyFile.get();
    const { findings: tagged, counts } = allFindingsForCheck(findings, { settings: g, ignored: file.ignored, dismissed: file.dismissed, context });
    const { block, given, listed, more } = formatCheckBlock(tagged, { scope: shapeId ? 'shape' : 'page' });
    if (given.length) recordGiven(getActiveConversationId(), given, { channel: 'C', agentId: agentOf(options) });
    const rulesOff = BEAUTY_RULES.filter((r) => !switchesFor(g.rules, r.id).suggest).map((r) => r.name);
    const notes = rulesOff.length ? [`Not checked, switched off in Settings > Guardrails: ${rulesOff.join(', ')}.`] : [];
    const empty = shapeId ? 'No beauty findings in this shape.' : 'No beauty findings on the current page.';
    return { text: [block || empty, ...notes].join('\n'), count: given.length, more, total: listed + more, counts, rulesOff };
  } catch {
    return { ...none, text: UNAVAILABLE, failed: true };
  }
}

export async function runBeautyCheck({ shapeId } = {}, options) {
  const r = await fullCheckFor({ shapeId }, options);
  const c = r.counts;
  const closed = (c.dismissed ?? 0) + (c.ignored ?? 0);
  const message = r.off ? OFF_TEXT : r.failed ? UNAVAILABLE : r.total === 0 ? 'No findings.'
    : `${plural(c.open, 'open finding')}: ${plural(c.warnings, 'warning')}, ${plural(c.hints, 'hint')}; ${c.notTracked ? "this turn's changes are not tracked" : `${c.new} new this turn`}.${closed ? ` ${closed} already dismissed or ignored.` : ''}${r.more ? ` ${r.more} not listed.` : ''}`;
  return {
    success: true,
    message,
    payload: {
      suggestions: r.text, count: r.count, more: r.more, total: r.total, counts: r.counts, rulesOff: r.rulesOff,
      ...(r.off ? { suggestionsOff: true } : {}),
    },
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
    description: 'Read only. Runs the beauty linter on the current page, or on one shape and everything below it, and returns every finding in a <beauty-suggestions> block: off-centre content, nearly aligned edges, uneven spacing, low text contrast, type sizes too close, line length, grouping, balance, colour harmony, near-duplicate values, alignment lines and repeated parts. Lists warnings and hints, also findings from before this turn. Each is tagged new (it appeared in this turn on shapes you changed) or older; findings already dismissed or ignored are shown without a key. Use it when the user asks to review, check or polish a design, or to see what check-layout did not list. Findings can be wrong: fix the real ones that the user\'s request covers, and dismiss false ones with dismiss-suggestion. At most 40 findings per call; pass shapeId to narrow.',
    inputSchema: z.object({
      shapeId: z.string().min(1).optional().describe('Shape to check, with everything below it. Omit for the current page.'),
    }),
    function: runBeautyCheck,
  },
  {
    id: 'dismiss-suggestion',
    name: 'dismissSuggestion',
    description: 'Marks one beauty suggestion as not a problem, with a short reason (for example "intentionally left-aligned"). Use the key in square brackets from a <beauty-suggestions> or <beauty-judgements> block. The user sees the reason and can undo it.',
    inputSchema: z.object({
      key: z.string().min(2).max(20),
      reason: z.string().min(1).max(200),
    }),
    function: runDismissSuggestion,
  },
];
