import {
  getAgentById,
  initializeAgents,
} from '@/stores/agentsStore';
import { getAbortSignal } from '@/stores/streamingMessageStore';
import { StreamHandler } from '@/utils/streamingMessageUtils';
import { withSelectionBlock } from '@/utils/selectionContext';
import { appendTurnContext } from '@/utils/turnContext';
import { pageBlockFor } from '@/utils/pageSummary';
import { UsageRecorder } from '@/utils/usageRecorder';
import { builderRun } from '@/stores/dsToolHooks';

/**
 * Consumes the agent stream and returns the accumulated text.
 * Does not update UI - suitable for programmatic use from within tool execute.
 * @param {AsyncIterable} fullStream - The fullStream from agent.stream()
 * @returns {Promise<string>} The complete text response
 */
async function consumeStreamToText(fullStream, usage) {
  let fullResponse = '';
  let aborted = false;
  try {
    for await (const chunk of fullStream) {
      usage?.observe(chunk); // SRS-14 FR-1.1
      if (chunk.type === 'text-delta') {
        fullResponse += chunk.text;
      }
    }
  } catch (error) {
    aborted = error instanceof Error && error.name === 'AbortError';
    throw error;
  } finally {
    usage?.close({ aborted }); // SRS-14 FR-2.4
  }
  return fullResponse;
}

/**
 * SRS-34 FR-3.1: the page block of a sub-agent (only the listed agents have one), and the signal of the turn that asked for it. The signal is
 * taken before the wait: after it, Stop has removed it, or it is that of the next turn.
 * @throws {Error} AbortError when the turn was stopped meanwhile
 */
async function pageForSubAgent(agent, given = {}) {
  const abortSignal = given.abortSignal ?? getAbortSignal();
  // SRS-34 FR-8.3: a caller that already has the page hands its own block in
  const page = given.page !== undefined ? given.page : await pageBlockFor(agent);
  if (abortSignal?.aborted) throw Object.assign(new Error('The turn was stopped'), { name: 'AbortError' });
  return { page, abortSignal };
}

/** The parts of a stream as they come; `onEnd` gets the reason the run ended with. */
async function* withEnd(fullStream, onEnd) {
  for await (const chunk of fullStream) {
    if (chunk.type === 'finish') onEnd(chunk.finishReason);
    yield chunk;
  }
}

/** What a caller reads when an agent met its step limit, or ended without a word (SRS-25 AC-5). */
const cutMessage = (text) => 'it stopped before it was finished, probably at its step limit. It may have done part of the work: read what it made, '
  + 'then ask once more, only for what is missing. If it stops again, tell the user what is missing. Do not report the work as complete.'
  + (text.trim() ? ` It said: ${text.trim()}` : '');

/**
 * Sends a query to an agent and returns its text response.
 * Use this from within a tool's execute to delegate work to an agent.
 *
 * When parentToolCallId is provided, uses StreamHandler so tool calls from the
 * sub-agent are shown in the conversation as nested under the parent tool call.
 *
 * @param {{ id: string, query: object, parentToolCallId?: string }} params
 * @param {string} params.id - The agent ID (e.g. 'penpot-wizard')
 * @param {object} params.query - The query object to send (will be JSON-stringified as user message)
 * @param {string} [params.parentToolCallId] - Tool call ID of the caller; when set, sub-agent tool calls are shown in UI
 * @param {string} [params.page] - the <penpot-page> block to send instead of reading one
 * @param {AbortSignal} [params.abortSignal] - instead of the signal of the turn
 * @param {boolean} [params.failOnStreamError] - throw when the stream reported an error without ending in one
 * @param {boolean} [params.failWhenCut] - throw when the agent still wanted to call a tool at its end, or gave no text
 * @returns {Promise<string>} The agent's text response
 * @throws {Error} If agent not found, not initialized, or execution fails
 *
 * @example
 * // From within a tool's execute (with parentToolCallId for UI visibility):
 * const result = await queryAgent({
 *   id: 'penpot-wizard',
 *   query: { query: 'How do I create a rounded rectangle?' },
 *   parentToolCallId: toolCallId,
 * });
 */
export async function queryAgent({
  id, query, parentToolCallId, delegationChain, modelId, selection, turnContext, page: givenPage, abortSignal: givenSignal, failOnStreamError, failWhenCut,
  screenPage,
}) {
  initializeAgents();

  const agent = getAgentById(id);
  if (!agent) {
    throw new Error(`Agent not found: ${id}`);
  }
  if (!agent.instance) {
    throw new Error(`Agent not initialized: ${id}`);
  }

  // SRS-6 FR-1: the sub-agent learns who called it, and its tools get the chain.
  const chain = Array.isArray(delegationChain) && delegationChain.length ? delegationChain : [id];
  const json = JSON.stringify({
    ...query,
    ...(chain.length > 1 ? { calledBy: chain[chain.length - 2], delegationChain: chain } : {}),
  });
  // SRS-12 FR-5.4: the sub-agent gets the turn's selection block before the query.
  const content = withSelectionBlock(json, selection);

  // SRS-25 FR-1.6: after the last build the user is back on their page, also after Stop or a failure.
  const endRun = builderRun(id);
  try {
    // SRS-34 FR-3.1: a new summary of the page for every call of a sub-agent that gets one.
    const { page, abortSignal } = await pageForSubAgent(agent, { page: givenPage, abortSignal: givenSignal });
    const stream = await agent.instance.stream({
      // SRS-23 FR-1.4: the sub-agent gets the turn's project summary with the query.
      messages: appendTurnContext([{ role: 'user', content }], [...(turnContext ?? []), page]),
      ...(abortSignal && { abortSignal }),
      // SRS-7 FR-4.2: the sub-agent runs on the caller's turn model.
      experimental_context: {
        delegationChain: chain,
        ...(modelId ? { modelId } : {}),
        ...(selection ? { selection } : {}),
        ...(turnContext?.length ? { turnContext } : {}),
        ...(screenPage && { screenPage }),
      },
    });

    // SRS-14 FR-5.1: the sub-agent's calls count for the sub-agent.
    const usage = new UsageRecorder({ agentId: id, modelId });
    let end;
    const parts = withEnd(stream.fullStream, (reason) => { end = reason; });
    let text;
    if (parentToolCallId) {
      const streamHandler = new StreamHandler(parts, parentToolCallId, usage);
      text = await streamHandler.handleStream();
      if (failOnStreamError && streamHandler.streamError) throw new Error(streamHandler.streamError);
    } else text = await consumeStreamToText(parts, usage);
    if (failWhenCut && (end === 'tool-calls' || !String(text ?? '').trim())) throw new Error(cutMessage(String(text ?? '')));
    return text;
  } finally {
    await endRun();
  }
}

/**
 * Streams an agent with a full conversation (messages array).
 * Use when passing a conversation to another agent so it can respond.
 *
 * @param {{ id: string, messages: Array, parentToolCallId?: string }} params
 * @param {string} params.id - The agent ID
 * @param {Array} params.messages - Messages in AI SDK format (user, assistant, system)
 * @param {string} [params.parentToolCallId] - Tool call ID for nested UI display
 * @returns {Promise<string>} The agent's text response
 */
export async function streamAgentWithMessages({ id, messages, parentToolCallId, delegationChain, modelId, selection }) {
  initializeAgents();

  const agent = getAgentById(id);
  if (!agent) {
    throw new Error(`Agent not found: ${id}`);
  }
  if (!agent.instance) {
    throw new Error(`Agent not initialized: ${id}`);
  }

  const { page, abortSignal } = await pageForSubAgent(agent);
  const stream = await agent.instance.stream({
    messages: appendTurnContext(messages, [page]),
    ...(abortSignal && { abortSignal }),
    experimental_context: {
      delegationChain: Array.isArray(delegationChain) && delegationChain.length ? delegationChain : [id],
      ...(modelId ? { modelId } : {}),
      ...(selection ? { selection } : {}),
    },
  });

  // SRS-14 FR-5.1: the sub-agent's calls count for the sub-agent.
  const usage = new UsageRecorder({ agentId: id, modelId });
  if (parentToolCallId) {
    const streamHandler = new StreamHandler(stream.fullStream, parentToolCallId, usage);
    return streamHandler.handleStream();
  }

  return consumeStreamToText(stream.fullStream, usage);
}
