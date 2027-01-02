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

// SRS-38 FR-5.4: or the agent tells the user that Penpot declined it. The words of the button are the card's.
const SAY_WHOSE_NO =
  'It was the user who said no, with the Don’t allow button of the card, not Penpot. ' +
  'Tell them, in their language: "I did not do it, because you chose Don’t allow."';
const DECLINED_MESSAGE =
  'The user declined this action, so nothing was changed. Do not try it again in another way. ' +
  `${SAY_WHOSE_NO} Then ask how to continue.`;
/** A refusal without a card: it names what was declined, and what of this call can still be asked for. */
const declinedBeforeMessage = (no, others) =>
  `The user already declined ${no.map(quote).join(', ')} in this turn, so they were not asked and nothing was changed. ` +
  'Do not ask for it again, try another way or pass it to another agent. ' +
  (others.length ? `Not declined: ${others.map(quote).join(', ')}. You may ask for that alone. ${SAY_WHOSE_NO}` : `${SAY_WHOSE_NO} Then ask how to continue.`);

// what tells two objects of a tool apart; delete-comment has a pageId too, which is not it
const ID_OF = {
  'delete-page': (input) => input.pageId,
  'remove-tokens-set': (input) => input.setId,
  'delete-token-theme': (input) => input.themeId,
  'delete-comment': (input) => input.seqNumber,
  'restore-version': (input, target) => `${target.createdAt} ${target.name}`,
};

/** The objects of a card, as { key, name }. A component goes by its id, also when its layer is deleted. */
function objectsOf(toolId, input, target) {
  if (toolId === 'modify-tokens-set') return target.list.map((name) => ({ key: `token:${input.setId}:${name}`, name }));
  if (toolId === 'delete-component' || toolId === 'delete-shape') {
    const names = toolId === 'delete-component' ? [target.name, ...(target.list ?? [])] : target.list;
    const ids = target.componentIds ?? (input.componentId ? [input.componentId] : []);
    return ids.map((id, i) => ({ key: `component:${id}`, name: names[i] }));
  }
  return [{ key: `${toolId}:${ID_OF[toolId](input, target)}`, name: target.name }];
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
    const objects = objectsOf(toolId, input, payload);
    // a layer is also itself, but it cannot be asked for apart from what it holds
    const layer = toolId === 'delete-shape' ? [{ key: `delete-shape:${input.shapeId}`, name: payload.name }] : [];
    const keys = [...layer, ...objects].map((o) => o.key);
    // SRS-38 FR-5.2: a no is not asked about again, whichever agent tries
    const earlier = declinedBefore(keys);
    if (earlier.length) {
      const said = new Set(earlier.flatMap((d) => d.keys));
      // no new keys: what was not declined stays open
      for (const { what } of earlier) noteDeclined(what);
      const no = [...layer, ...objects].filter((o) => said.has(o.key)).map((o) => o.name);
      // only tokens can be asked for one by one: a component goes with what its original holds
      const others = toolId === 'modify-tokens-set' ? objects.filter((o) => !said.has(o.key)).map((o) => o.name) : [];
      return { success: false, message: declinedBeforeMessage(no, others), payload: { declined: true } };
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
