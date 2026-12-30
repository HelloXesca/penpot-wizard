// SRS-34 FR-7.4: the search model starts loading in the background after the first answer of a chat
// whose agent can search a guide. This file is part of the start of the plugin: ragUtils is only
// imported when there is something to load (FR-7.6).
import { RAG_TOOL_IDS } from '@/assets/tools/ragTools';
import { $isStreaming, $streamingMessage } from '@/stores/streamingMessageStore';
import { $activeAgent, $combinedAgents } from '@/stores/agentsStore';
import { $activeConversationMessages } from '@/stores/activeConversationStore';

/** True when an answer just ended well, the agent can search a guide and the user has written. */
export function shouldWarmUp({ wasStreaming, streaming, error, toolIds, messages }) {
  return Boolean(wasStreaming && !streaming && !error
    && toolIds?.some((id) => RAG_TOOL_IDS.includes(id))
    // the greeting answers a hidden message, so it does not count
    && messages?.some((m) => m.role === 'user' && !m.hidden));
}

const loadModel = () => import('@/utils/ragUtils').then((m) => m.warmUpSearchModel());
const whenIdle = (fn) => (globalThis.requestIdleCallback
  ? globalThis.requestIdleCallback(fn, { timeout: 2000 })
  : setTimeout(fn, 200));

let stopCurrent = null;

/**
 * Listens for the end of answers until the model is loaded. A failure is silent: it tries again after
 * the next answer, and a search loads the model itself. Calling it again does nothing.
 * @returns {() => void} stop listening
 */
export function initRagWarmUp({ load = loadModel, idle = whenIdle } = {}) {
  if (stopCurrent) return stopCurrent;
  let running = false;
  const unlisten = $isStreaming.listen((streaming, wasStreaming) => {
    if (running || !shouldWarmUp({
      wasStreaming,
      streaming,
      error: $streamingMessage.get()?.error,
      toolIds: $combinedAgents.get().find((a) => a.id === $activeAgent.get())?.toolIds,
      messages: $activeConversationMessages.get(),
    })) return;
    running = true;
    idle(async () => {
      try {
        if (await load() === true) unlisten();
      } catch {
        // the code did not load; the next answer tries again
      } finally {
        running = false;
      }
    });
  });
  stopCurrent = () => {
    unlisten();
    stopCurrent = null;
  };
  return stopCurrent;
}
