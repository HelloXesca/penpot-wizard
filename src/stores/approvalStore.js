// PYA VULN-004: the user approves destructive tool calls in the chat. A tool in
// APPROVAL_TOOL_IDS waits here until the user answers; the agent sees "declined" otherwise.
// The answer comes from a button outside the model's control, so content in the file
// (comments, layer names, skills) cannot approve a call.
import { atom } from 'nanostores';
import { ASKS_SOMETIMES, needsApproval } from '@/assets/tools/approvalTools';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { ClientQueryType } from '@/types/types';
import { declinedBefore, noteDeclined } from './turnBudget';

/** Pending requests, oldest first: { id, toolId, summary, input, title?, approveLabel?, denyLabel?, alwaysLabel? }. */
export const $pendingApprovals = atom([]);

const resolvers = new Map();
// Tool calls whose card was still waiting when the turn was stopped: they did nothing.
const stoppedWaiting = new Set();
export const wasStoppedWaiting = (toolCallId) => stoppedWaiting.has(toolCallId);
let seq = 0;

const DECLINED_MESSAGE =
  'The user declined this action, so nothing was changed. Do not try it again in another way; ' +
  'tell the user what you wanted to do and ask how to continue.';
const DECLINED_BEFORE_MESSAGE =
  'The user already declined this in this turn, so they were not asked again and nothing was changed. ' +
  'Do not try another way and do not pass it to another agent; tell the user and ask how to continue.';

/** What a card is about. A component goes by its id, whether the component or its layer is deleted. */
function declineKeys(toolId, input, target) {
  const held = (target.componentIds ?? []).map((id) => `component:${id}`);
  if (toolId === 'modify-tokens-set') return input.tokensToRemove.map((n) => `token:${input.setId}:${n}`);
  if (toolId === 'delete-component') return held;
  const id = input.pageId ?? input.setId ?? input.themeId ?? input.shapeId ?? input.seqNumber ?? target.createdAt;
  return [`${toolId}:${id}`, ...held];
}

function settle(id, approved) {
  const resolve = resolvers.get(id);
  if (!resolve) return;
  resolvers.delete(id);
  $pendingApprovals.set($pendingApprovals.get().filter((r) => r.id !== id));
  resolve(approved);
}

/**
 * Asks the user to approve one tool call. Resolves true or false; false when the turn is
 * stopped (the abort signal fires) before the user answers. With `alwaysLabel` the card has a third
 * answer, which resolves 'always'.
 */
export function requestApproval({ toolId, toolCallId, summary, input, signal, title, approveLabel, denyLabel, alwaysLabel }) {
  if (signal?.aborted) return Promise.resolve(false);
  const id = `approval_${++seq}`;
  return new Promise((resolve) => {
    resolvers.set(id, resolve);
    $pendingApprovals.set([...$pendingApprovals.get(), { id, toolId, summary, input, title, approveLabel, denyLabel, alwaysLabel }]);
    signal?.addEventListener(
      'abort',
      () => {
        if (toolCallId && resolvers.has(id)) stoppedWaiting.add(toolCallId);
        settle(id, false);
      },
      { once: true }
    );
  });
}

/**
 * The user's answer from the chat. 'always' counts only for a card that offers it, and answers the
 * other cards that offer it too: they are of the same turn, so of the same chat (SRS-23 FR-2.12).
 */
export const respondToApproval = (id, answer) => {
  const offered = $pendingApprovals.get().find((r) => r.id === id)?.alwaysLabel;
  if (!offered || answer !== 'always') return settle(id, Boolean(answer));
  for (const request of $pendingApprovals.get().filter((r) => r.alwaysLabel)) settle(request.id, 'always');
};

/** Declines everything still waiting (for example when the conversation changes). */
export function declineAllApprovals() {
  for (const { id } of $pendingApprovals.get()) settle(id, false);
}

/** One line for the approval card: what the call will do, with the names read from the file (SRS-38 FR-3.3). */
export function summarizeToolCall(toolId, target = {}) {
  const name = quote(target.name);
  switch (toolId) {
    case 'delete-page':
      return `Delete page ${name} and everything on it.`;
    case 'restore-version':
      return `Restore the whole file to version ${name} saved at ${target.createdAt}. Changes made since then are replaced for everyone.`;
    case 'delete-component':
      return `Delete component ${name} from this file's library. Its copies stay without an original.${alsoHeld(target)}`;
    case 'remove-tokens-set':
      return `Remove token set ${name} and its tokens (${target.tokens}).`;
    case 'delete-token-theme':
      return `Delete token theme ${name}. Its token sets are kept.`;
    case 'delete-comment':
      return `Delete comment thread #${target.seqNumber}, started by ${quote(target.author)}: ${name}, with its replies.`;
    case 'delete-shape':
      return target.over
        ? `Delete layer ${name}. It has too many layers to check: it may hold originals of components.`
        : `Delete layer ${name}. It holds the originals of ${target.list.map(quote).join(', ')}; their copies stay without an original.`;
    case 'modify-tokens-set':
      return `Delete the tokens ${target.list.map(quote).join(', ')} from set ${name}.`;
    default:
      return `Run ${toolId}.`;
  }
}

function alsoHeld({ list, over }) {
  if (over) return ' It has too many layers to check: it may hold originals of other components.';
  return list?.length ? ` It also holds the originals of ${list.map(quote).join(', ')}; they go with it, and their copies stay without an original.` : '';
}

const quote = (v) => `"${String(v ?? '').slice(0, 80)}"`;

/** The names for the card, read from the file by the ids in `input`: { payload } or { refusal }. */
async function readTarget(toolId, input) {
  try {
    const res = await sendMessageToPlugin(ClientQueryType.READ_APPROVAL_TARGET, { toolId, input, fromPanel: true });
    if (res?.success && res.payload?.name !== undefined) return { payload: res.payload };
    // the general timeout text speaks of a change that may have been applied; a read applies none
    if (res?.payload?.outcomeUnknown) return { refusal: 'Its name could not be read: the plugin did not answer in time.' };
    return { refusal: res?.message || 'Its name could not be read.' };
  } catch (error) {
    return { refusal: `Its name could not be read: ${error.message}` };
  }
}

/**
 * Wraps a tool's execute function so it runs only after the user approves it. Tools that do
 * not need approval are returned unchanged.
 */
export function withApproval(toolId, execute) {
  const sometimes = ASKS_SOMETIMES.has(toolId);
  if (!sometimes && !needsApproval(toolId)) return execute;
  return async (raw, options) => {
    const { approved: _, ...input } = raw; // only the card adds it (D-26-1)
    if (toolId === 'modify-tokens-set' && !input.tokensToRemove?.length) return execute(input, options);
    const { payload, refusal } = await readTarget(toolId, input);
    if (refusal) {
      const message = `${refusal} Nothing was changed.`;
      return { success: false, message, payload: { error: message } };
    }
    if (sometimes && !payload.list.length && !payload.over) return execute(input, options);
    const summary = summarizeToolCall(toolId, payload);
    const keys = declineKeys(toolId, input, payload);
    // SRS-38 FR-5.2: a no is not asked about again, whichever agent tries
    if (declinedBefore(keys)) {
      noteDeclined(summary, keys);
      return { success: false, message: DECLINED_BEFORE_MESSAGE, payload: { declined: true } };
    }
    const approved = await requestApproval({
      toolId,
      toolCallId: options?.toolCallId,
      summary,
      input,
      signal: options?.abortSignal,
    });
    if (!approved) {
      if (!options?.abortSignal?.aborted) noteDeclined(summary, keys); // Stop is not a no
      return { success: false, message: DECLINED_MESSAGE, payload: { declined: true } };
    }
    return execute(sometimes ? { ...input, approved: true } : input, options);
  };
}
