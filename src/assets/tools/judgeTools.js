// SRS-16 FR-5.1, FR-5.2, FR-5.4, FR-5.5, FR-10, FR-12.2: beauty-judge, channel A of the design judge
// (SRS-20: on request, FR-5.9).
// Panel code: the tool is not scriptable and the plugin bundle does not import this file.
// Every outcome is a successful tool call with a sentence for the agent (FR-4.4, R-11): a refused or
// failed run never fails the call.
import { z } from 'zod';
import { getActiveConversationId } from '@/stores/activeConversationStore';
import { takeTurnBudget, TURN_LIMITS } from '@/stores/turnBudget';
import { judgeAvailability, resolveScreen, runJudge, recordJudgements, recordImpactNotes } from '@/stores/judgeStore';
import { MEDIA } from '@/utils/judgeCascade';
import { JUDGE_MESSAGES } from '@/utils/judgeBlock';
import { judgeDiagnostic } from '@/utils/judgeDiagnostic';
import { guardrailPictureFor, withPictureLine, pictureParts, guardrailToModelOutput } from '@/utils/guardrailPicture';

export const JUDGE_TOOL_IDS = ['beauty-judge'];

const agentOf = (options) => {
  const chain = options?.experimental_context?.delegationChain;
  return Array.isArray(chain) && chain.length ? chain[chain.length - 1] : null;
};

const refuse = (why, text) => ({ success: true, message: text, payload: { judgements: text, count: 0, refused: why } });

/**
 * @param {{ shapeId: string, medium?: string, category?: string, mood?: string }} input
 * @param {{ abortSignal?: AbortSignal, toolCallId?: string, experimental_context?: object }} [options]
 */
export async function runBeautyJudge({ shapeId, medium, category, mood } = {}, options) {
  try {
    // R-16: off, key, shape and page, Stop, limit. Each is free and makes no request.
    const av = await judgeAvailability();
    if (!av.ok) return av.why === 'off' ? refuse('off', JUDGE_MESSAGES.off) : av.why === 'decisions-off' ? refuse('decisions-off', JUDGE_MESSAGES.decisionsOff) : refuse('key', JUDGE_MESSAGES.key(av.provider));
    const s = await resolveScreen(shapeId);
    if (!s.ok) {
      if (s.reason === 'other-page') return refuse('page', JUDGE_MESSAGES.otherPage(s.pageName));
      if (s.reason === 'not-found') return refuse('not-found', JUDGE_MESSAGES.notFound);
      if (s.reason === 'not-an-id') return refuse('not-an-id', JUDGE_MESSAGES.needsId);
      if (s.reason === 'not-a-screen') return refuse('not-a-screen', JUDGE_MESSAGES.notAScreen);
      return refuse('error', JUDGE_MESSAGES.failed('shape'));
    }
    if (options?.abortSignal?.aborted) return refuse('stopped', JUDGE_MESSAGES.stopped);
    // From here the run counts, whatever happens; it is never refunded (R-1).
    if (takeTurnBudget('judgeRuns') !== null) return refuse('limit', JUDGE_MESSAGES.limit(TURN_LIMITS.judgeRuns));
    const conversationId = getActiveConversationId();
    const agentId = agentOf(options);
    const r = await runJudge({
      channel: 'A', screenId: s.screenId, screenName: s.screenName, judge: av.judge, route: av.route,
      context: { medium, category, mood }, signal: options?.abortSignal, conversationId, agentId,
      toolCallId: options?.toolCallId,
      nonce: options?.toolCallId ?? Date.now().toString(36),
    });
    if (r.given.length) recordJudgements(conversationId, r.given, { agentId, channel: 'A' });
    if (r.impactGiven?.length) recordImpactNotes(conversationId, r.impactGiven, { agentId });
    // FR-7.1: one picture of the parts of the first items given, never a failure of the call
    const pic = r.given.length
      ? await guardrailPictureFor({
        shapeIds: pictureParts(r.given), keys: r.given.filter((i) => !i.own).map((i) => i.key), slot: 'turn',
        toolCallId: options?.toolCallId, signal: options?.abortSignal,
      })
      : {};
    const dead = r.run.status === 'off' || r.run.status === 'aborted';
    const limit = r.run.failure?.limit ?? r.run.limit; // SRS-24 R-17
    // SRS-24 FR-8.4: what was not shown and why, for the chat only (judgeToModelOutput)
    let diagnostic = [];
    try { diagnostic = judgeDiagnostic(r.run, { leftOut: r.leftOut, more: r.more }); } catch { /* never fails the call */ }
    return {
      success: true,
      // SRS-24 R-17: a provider limit is told to the user too, in the message they read, after what was given
      message: dead ? r.text : !limit ? r.summary : [r.given.length ? `${r.summary}.` : '', JUDGE_MESSAGES.limited(limit)].filter(Boolean).join(' '),
      payload: {
        judgements: withPictureLine(r.text, pic), count: r.given.length, more: r.more, status: r.run.status, judge: r.run.judge,
        requests: r.run.requests, cached: r.run.cached,
        cost: { usd: r.cost?.usd ?? null, source: r.cost?.source ?? 'none', reported: r.run.cost.reported, unknown: r.run.cost.unknown },
        picture: r.run.picture?.text ?? null,
        ...(r.run.failure ? { failedAt: r.run.failure.stage } : {}),
        ...(limit ? { limit } : {}),
        ...(diagnostic.length ? { diagnostic } : {}),
      },
    };
  } catch {
    return { success: true, message: JUDGE_MESSAGES.failed('error'), payload: { judgements: JUDGE_MESSAGES.failed('error'), count: 0, refused: 'error' } };
  }
}

/** SRS-24 FR-8.4: the diagnostic is for the chat only. A copy: the chat keeps `output` as it is. */
export function judgeToModelOutput({ output, ...rest }) {
  if (!output?.payload || !('diagnostic' in output.payload)) return guardrailToModelOutput({ ...rest, output });
  const payload = { ...output.payload };
  delete payload.diagnostic;
  return guardrailToModelOutput({ ...rest, output: { ...output, payload } });
}

export const judgeTools = [
  {
    id: 'beauty-judge',
    name: 'beautyJudge',
    description: 'Read only. Sends a picture of one screen to a decision model that answers what the measurements cannot: is there a focal point, is it cluttered, are related things grouped, is a measured issue visible. Returns a <beauty-judgements> block, with the cause, the place and the impact of up to 3 problems when the reviewer could tell: a reviewer\'s first glance, often right about big problems and unreliable about small ones. Judgements can be wrong: you decide, fix the real ones or call dismiss-suggestion with the key and a reason. Works on any screen (top-level board) of the current page, or on any shape inside one, whether or not you changed it. Each run costs the user a little. Call it once, after check-layout passes, not after every change; at most 2 runs per user message. With judgements the model also gets one picture of the first parts (at most 4 per user message). Not available in scripts.',
    inputSchema: z.object({
      shapeId: z.string().min(1).describe('The id (not the name) of a screen (top-level board) on the current page, or of any shape inside one: its screen is judged.'),
      medium: z.enum(MEDIA).describe('What the design is.'),
      category: z.string().max(200).optional().describe('The kind of product or business, in a few words, e.g. "shoe shop" or "bank app". Never the board\'s name and never a description of the design. Leave it out when you do not know it.'),
      mood: z.string().max(200).optional().describe('The intended mood, e.g. "calm, premium".'),
    }),
    function: runBeautyJudge,
    toModelOutput: judgeToModelOutput,
  },
];
