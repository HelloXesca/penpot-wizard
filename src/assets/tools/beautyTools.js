// SRS-15 FR-21, FR-22: channel A is check-layout (what the agent changed in this turn);
// beauty-check gives every finding in its scope (FR-21.11); dismiss-suggestion marks one as not a problem.
// Panel code: these tools are not scriptable and the plugin bundle does not import this file.
import { z } from 'zod';
import { getActiveConversationId } from '@/stores/activeConversationStore';
import { $guardrailsV2 } from '@/stores/settingsStore';
import {
  $beautyFile, lintNow, impactOfFinding, getSuggestionContext, recordGiven, dismissSuggestion,
} from '@/stores/beautyLintStore';
import {
  eligibleSuggestions, formatSuggestionsBlock, inSubtree, allFindingsForCheck, formatCheckBlock, leftOutNote, plural,
} from '@/utils/beautySuggestions';
import { typeOn } from '@/utils/guardrailSettings';
import { lintRuleIds, lintWanted, rulesOffNames } from '@/utils/guardrailRouting';
import { checkLayoutHooks } from './functionTools';
import { guardrailPictureFor, withPictureLine, pictureParts, guardrailToModelOutput } from '@/utils/guardrailPicture';
import { effectiveIgnored } from '@/utils/reuseIgnore';

export const BEAUTY_TOOL_IDS = ['beauty-check', 'dismiss-suggestion'];
const OFF_TEXT = 'Lint rules are off in Settings > Guardrails.';
const NO_SUGGESTIONS = 'No beauty suggestions about what you changed in this turn.';
const UNAVAILABLE = 'Beauty suggestions are not available right now.';

// SRS-15 FR-21.11: after a read in part, nothing may say that there are no findings
const partialNote = (reply, shapeId) => (reply.truncated
  ? `Only part of the ${shapeId ? 'shape' : 'page'} was read (${reply.checked} shapes). ${shapeId ? 'Pass the shapeId of a smaller part.' : 'Pass shapeId to check one board.'}`
  : null);

const agentOf = (options) => {
  const chain = options?.experimental_context?.delegationChain;
  return Array.isArray(chain) && chain.length ? chain[chain.length - 1] : null;
};

/**
 * FR-21.1: channel A, the suggestions for what the agent changed in this turn (check-layout).
 * @returns {{ text: string, count: number, more: number, leftOut: object, off?: true }}
 */
export async function suggestionsFor({ shapeId } = {}, options) {
  const v2 = $guardrailsV2.get();
  if (!typeOn(v2, 'lint')) return { off: true, text: OFF_TEXT, count: 0, more: 0, leftOut: {} };
  // FR-6.5: no lint rule has Send or End of turn on, so the lint does not run
  if (!lintWanted(v2, ['send', 'end'])) return { text: NO_SUGGESTIONS, count: 0, more: 0, leftOut: {} };
  try {
    const reply = await lintNow({
      ...(shapeId ? { shapeIds: [shapeId] } : { scope: 'page' }),
      rules: lintRuleIds(v2),
    });
    let findings = reply.findings;
    if (shapeId) findings = findings.filter((f) => inSubtree(f, shapeId, reply.units));
    const context = await getSuggestionContext({ pageId: reply.scope?.pageId ?? null });
    const file = $beautyFile.get();
    const { eligible, leftOut } = eligibleSuggestions(findings, { v2, column: 'send', ignored: effectiveIgnored(file.ignored, findings, reply.scope?.pageId), dismissed: file.dismissed, context });
    const { block, given, more } = formatSuggestionsBlock(eligible, { impactOf: impactOfFinding });
    if (given.length) recordGiven(getActiveConversationId(), given, { channel: 'A', agentId: agentOf(options) });
    const note = leftOutNote(leftOut);
    const partial = partialNote(reply, shapeId);
    const text = [partial, block || (partial ? null : NO_SUGGESTIONS), note].filter(Boolean).join('\n');
    return { text, count: given.length, more, leftOut, given };
  } catch {
    return { text: UNAVAILABLE, count: 0, more: 0, leftOut: {}, failed: true };
  }
}

/** FR-21.11: every finding in the scope, tagged. @returns {{ text, count, more, total, counts, rulesOff, off?, failed? }} */
export async function fullCheckFor({ shapeId } = {}, options) {
  const v2 = $guardrailsV2.get();
  const none = { count: 0, more: 0, total: 0, counts: {}, rulesOff: [] };
  if (!typeOn(v2, 'lint')) return { ...none, off: true, text: OFF_TEXT };
  try {
    const rules = lintRuleIds(v2);
    const rulesOff = rulesOffNames(v2, 'lint');
    const notes = rulesOff.length ? [`Not checked, turned off in Settings > Guardrails: ${rulesOff.join(', ')}.`] : [];
    const empty = shapeId ? 'No beauty findings in this shape.' : 'No beauty findings on the current page.';
    // FR-6.5: every lint rule is off, so the lint does not run
    if (!rules.length) return { ...none, text: [empty, ...notes].join('\n'), rulesOff };
    const reply = await lintNow({ ...(shapeId ? { shapeIds: [shapeId] } : { scope: 'page' }), rules });
    let findings = reply.findings;
    if (shapeId) findings = findings.filter((f) => inSubtree(f, shapeId, reply.units));
    const context = await getSuggestionContext({ pageId: reply.scope?.pageId ?? null });
    const file = $beautyFile.get();
    const { findings: tagged, counts } = allFindingsForCheck(findings, { v2, ignored: effectiveIgnored(file.ignored, findings, reply.scope?.pageId), dismissed: file.dismissed, context });
    const { block, given, listed, more } = formatCheckBlock(tagged, { scope: shapeId ? 'shape' : 'page', partial: !!reply.truncated, impactOf: impactOfFinding });
    if (given.length) recordGiven(getActiveConversationId(), given, { channel: 'C', agentId: agentOf(options) });
    const partial = partialNote(reply, shapeId);
    const text = [partial, block || (partial ? null : empty), ...notes].filter(Boolean).join('\n');
    return { text, partial, count: given.length, more, total: listed + more, counts, rulesOff, given };
  } catch {
    return { ...none, text: UNAVAILABLE, failed: true };
  }
}

/** FR-7.1, FR-7.2: the block text, with the "No picture" line when a picture was due and not made. */
async function textWithPicture(r, options) {
  const given = r.given ?? [];
  const pic = await guardrailPictureFor({
    shapeIds: pictureParts(given), keys: given.map((f) => f.key), slot: 'turn',
    toolCallId: options?.toolCallId, signal: options?.abortSignal,
  });
  return withPictureLine(r.text, pic);
}

export async function runBeautyCheck({ shapeId } = {}, options) {
  const r = await fullCheckFor({ shapeId }, options);
  const c = r.counts;
  const closed = (c.dismissed ?? 0) + (c.ignored ?? 0);
  const message = r.off ? OFF_TEXT : r.failed ? UNAVAILABLE : r.total === 0 ? r.partial ?? 'No findings. Missing parts are not checked.'
    : `${r.partial ? `${r.partial} ` : ''}${plural(c.open, 'open finding')}: ${c.issues ? `${plural(c.issues, 'issue')}, ` : ''}${plural(c.warnings, 'warning')}, ${plural(c.hints, 'hint')}; ${c.notTracked ? "this turn's changes are not tracked" : `${c.new} new this turn`}.${closed ? ` ${closed} already dismissed or ignored.` : ''}${r.more ? ` ${r.more} not listed.` : ''}`;
  return {
    success: true,
    message,
    payload: {
      suggestions: await textWithPicture(r, options), count: r.count, more: r.more, total: r.total, counts: r.counts, rulesOff: r.rulesOff,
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
      return { ...response, payload: { ...(response.payload ?? {}), suggestions: await textWithPicture(r, options) } };
    } catch {
      return response;
    }
  };
  checkLayoutHooks.toModelOutput = guardrailToModelOutput;
}
installCheckLayoutSuggestions();

export const beautyTools = [
  {
    id: 'beauty-check',
    name: 'beautyCheck',
    description: 'Read only. Runs the beauty linter on the current page, or on one shape and everything below it, and returns every finding in a <beauty-suggestions> block: off-centre content, nearly aligned edges, uneven spacing, low text contrast, type sizes too close, line length, grouping, balance, colour harmony, near-duplicate values, alignment lines and repeated parts. Lists warnings and hints, also findings from before this turn. Each is tagged new (it appeared in this turn on shapes you changed) or older; findings already dismissed or ignored are shown without a key. Use it when the user asks to review, check or polish a design, or to see what check-layout did not list. The numbers are exact, but a difference can be intended. Fix what is not intended and the user\'s request covers; dismiss what is intended with dismiss-suggestion. At most 40 findings per call; pass shapeId to narrow. With findings the model also gets one picture of the first parts (at most 4 per user message).',
    inputSchema: z.object({
      shapeId: z.string().min(1).optional().describe('Shape to check, with everything below it. Omit for the current page.'),
    }),
    function: runBeautyCheck,
    toModelOutput: guardrailToModelOutput,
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
