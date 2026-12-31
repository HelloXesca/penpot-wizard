// PYA VULN-004: the user approves destructive tool calls in the chat. A tool in
// APPROVAL_TOOL_IDS waits here until the user answers; the agent sees "declined" otherwise.
// The answer comes from a button outside the model's control, so content in the file
// (comments, layer names, skills) cannot approve a call.
import { atom } from 'nanostores';
import { needsApproval } from '@/assets/tools/approvalTools';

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

/** One line for the approval card: what the call will do, from the tool's own input. */
export function summarizeToolCall(toolId, input = {}) {
  const v = (key) => input?.[key];
  switch (toolId) {
    case 'delete-page':
      return `Delete page ${quote(v('pageId'))} and everything on it.`;
    case 'restore-version':
      return `Restore the whole file to version ${quote(v('label'))} saved at ${v('createdAt') ?? '(no date)'}. Changes made since then are replaced for everyone.`;
    case 'delete-component':
      return `Delete component ${quote(v('componentId'))} from this file's library.`;
    case 'remove-tokens-set':
      return `Remove token set ${quote(v('setId'))} and its tokens.`;
    case 'delete-token-theme':
      return `Delete token theme ${quote(v('themeId'))}.`;
    case 'delete-comment':
      return `Delete comment thread #${v('seqNumber') ?? '?'}.`;
    default:
      return `Run ${toolId}.`;
  }
}

const quote = (v) => (v == null ? '(not named)' : `"${String(v).slice(0, 80)}"`);

/**
 * Wraps a tool's execute function so it runs only after the user approves it. Tools that do
 * not need approval are returned unchanged.
 */
export function withApproval(toolId, execute) {
  if (!needsApproval(toolId)) return execute;
  return async (input, options) => {
    const approved = await requestApproval({
      toolId,
      toolCallId: options?.toolCallId,
      summary: summarizeToolCall(toolId, input),
      input,
      signal: options?.abortSignal,
    });
    if (!approved) return { success: false, message: DECLINED_MESSAGE, payload: { declined: true } };
    return execute(input, options);
  };
}
