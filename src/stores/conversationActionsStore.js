import { generateText } from 'ai';
import { $isConversationHistoryPanelOpen, requestCloseConversationHistoryPanel } from '@/stores/conversationHistoryPanelStore';
import { classifyModelError, formatModelErrorForChat } from '@/utils/modelErrors';
import { createModelInstance } from '@/utils/modelUtils';
import { getAgentById, $activeAgent, setActiveAgent } from './agentsStore';
import { $intelligenceLevel, getLevelModelId, resetIntelligenceLevel, diagnoseTextModelFailure } from './settingsStore';
import { getStartLevel, beginLevelTurn, $guardrailsV2 } from './settingsStore';
import { healthWanted } from '@/utils/guardrailRouting';
import { refreshSelectedBoards, selectionForMessage, selectionSent } from './canvasSelectionStore';
import { $openUserTurns } from './userTurnStore';

// Metadata store
import {
  createConversationMetadata,
  getMetadataById,
  incrementMessageCount,
  updateTitleAndSummary,
  getMetadataByAgent,
  deleteConversationMetadata
} from './conversationsMetadataStore';

// Active conversation store
import {
  $activeConversationId,
  loadActiveConversation,
  clearActiveConversation,
  addMessageToActive,
  addMessageTo,
  getActiveMessages,
  getKeptConversationIds,
  forgetConversation,
  $activeConversationFull
} from './activeConversationStore';

// Streaming store
import {
  $streamingMessage,
  startStreaming,
  finalizeStreaming,
  isStreaming,
  setPendingAction,
  clearPendingAction,
  getPendingAction,
  cancelStreamingWithMessage,
  setStreamingError,
  createAbortController,
  clearAbortController,
  isStreamAborting,
  resetAbortFlag,
  getPendingHandoff,
  clearPendingHandoff,
  setTurnHolders,
  setTurnModelId,
  setTurnSkills,
  getTurnSkillUses,
  clearTurnSkills,
  recordSkillUse,
  requestUserStop,
  resetUserStop,
  isUserStopRequested,
  abortCurrentStream,
} from './streamingMessageStore';
import { captureTurnSkills } from './skillsStore';
import { beginProjectTurn, privacyShown, projectIndex } from './projectIndexStore';
import { projectSearchOn } from '@/projectSearch/switch';
import { turnSummary } from '@/projectSearch/summary';
import { appendTurnContext } from '@/utils/turnContext';
import { isSkillToolId } from '@/skills/toolIds';
import { resetTurnBudget } from './turnBudget';
import { healthAfterTurn } from './dsAuditStore';
import { beginSuggestionTurn, endSuggestionTurn, endReviewTurn, cancelReview, commitReview, makeReviewPicture, rootTurnIdFor } from './beautyReview';
import { triggerLint } from './beautyLintStore';
import { closeReuseLine, noteReuseLeft } from './reuseLineStore';
import { noteTextFit } from '@/stores/textFitLineStore';
import { guardrailPictureFor, missingLine } from '@/utils/guardrailPicture';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { UsageRecorder, recordBackgroundTextCall } from '@/utils/usageRecorder';
import { setCostContext } from './usageStore';
import { ClientQueryType } from '@/types/types';
import { mergeStickySkills, getStickySkills } from './conversationsMetadataStore';
import { $combinedAgents } from './agentsStore';

// Messages storage utilities
import {
  deleteConversationData,
  loadMessagesFromStorage
} from '@/utils/messagesStorageUtils';
import { writeWithRoom, MESSAGES_PREFIX } from '@/utils/chatRoom';
import { noteNotStarted } from './storageNoticeStore';

// SRS-34 FR-11: fast edits, built and switched off. The engine is loaded only when it is built in.
import { fastEditsBuilt } from '@/utils/fastEditSwitch';
// SRS-34 FR-2 and FR-3: the written greeting, the block about the open page
import { greetingFor } from '@/utils/greeting';
import { getsPageSummary, fetchPageBlock } from '@/utils/pageSummary';

// Message conversion for AI SDK
import { convertMessagesForAgent } from '@/utils/messagesForAgentUtils';

// Streaming utilities
import { StreamHandler } from '@/utils/streamingMessageUtils';
import { withEnd } from '@/utils/streamEnd';
import { CUT_TEXT } from '@/assets/turnTexts';
import { STOPPED_LINE } from '@/utils/stopLine';
import { returnToUserPage, turnStarts } from '@/stores/dsToolHooks';

const SUMMARY_UPDATE_INTERVAL = 5;

/**
 * A turn adds two messages or more (a handoff adds three), so the count can pass a multiple of 5
 * without landing on it: the title is due when this turn passed one.
 */
function scheduleTitle(conversationId, turn) {
  const count = getMetadataById(conversationId)?.messageCount ?? 0;
  const passed = (n) => Math.floor(n / SUMMARY_UPDATE_INTERVAL);
  if (passed(count) > passed(turn.countBefore ?? count)) {
    setTimeout(() => generateConversationSummary(conversationId), 1000);
  }
}

/**
 * Conversation Actions Store (V2)
 * Orchestrates all conversation-related actions
 * Coordinates between metadata, active conversation, and streaming stores
 */

/**
 * SRS-33 FR-6: everything a new conversation writes, as one try. When a part fails, what this try did is undone and
 * the error is thrown.
 * @returns The new conversation ID
 */
const openNewConversation = (agentId) => {
  const previousConversationId = $activeConversationId.get();
  const previousAgentId = $activeAgent.get();
  let conversationId;
  try {
    conversationId = createConversationMetadata(agentId);
    localStorage.setItem(`${MESSAGES_PREFIX}${conversationId}`, '[]');
    setActiveAgent(agentId); // needed for streaming
    loadActiveConversation(conversationId); // last: the chat shows only when all of it is stored
    return conversationId;
  } catch (error) {
    // Free the room first, then put the pointers back. No step may hide the first error.
    const undo = (step) => {
      try {
        step();
      } catch (undoError) {
        console.error('Could not undo a new conversation:', undoError);
      }
    };
    if (conversationId) {
      undo(() => localStorage.removeItem(`${MESSAGES_PREFIX}${conversationId}`));
      undo(() => deleteConversationMetadata(conversationId));
    }
    undo(() => {
      if ($activeAgent.get() !== previousAgentId) setActiveAgent(previousAgentId);
    });
    undo(() => {
      if ($activeConversationId.get() === previousConversationId) return;
      if (previousConversationId) loadActiveConversation(previousConversationId);
      else clearActiveConversation();
    });
    throw error;
  }
};

/**
 * Creates a new conversation with the agent's written greeting (SRS-34 FR-2). No model call and no turn,
 * so the user can write at once. The greeting is stored and shown, and not sent to the model.
 * @param agentId - The agent ID
 * @returns The new conversation ID, or null when the storage has no room for it
 */
export const createNewConversation = async (agentId) => {
  // 1. Store it and open it, making room if needed; the chat just left is never removed for it
  let conversationId;
  const { ok } = writeWithRoom(() => {
    conversationId = openNewConversation(agentId);
  }, { keep: getKeptConversationIds() });
  if (!ok) {
    noteNotStarted();
    return null;
  }

  // 2. Add the greeting
  const agent = $combinedAgents.get().find((a) => a.id === agentId) ?? { id: agentId };
  const messageId = addMessageToActive({ role: 'assistant', agentId, content: greetingFor(agent), greeting: true });
  if (messageId) incrementMessageCount(conversationId);

  return conversationId;
};

/**
 * Navigates to the new conversation page (agent selection)
 */
export const goToNewConversation = () => {
  if (isStreaming()) {
    setPendingAction({
      type: 'go_to_new_conversation',
    });
    return;
  }
  clearActiveConversation();
};

/**
 * Sets a conversation as active and loads its messages
 * @param conversationId - The conversation ID
 */
export const setActiveConversation = (conversationId) => {
  const metadata = getMetadataById(conversationId);

  if (!metadata) {
    console.error('Conversation metadata not found');
    return;
  }

  // Load conversation (loads messages from storage into active atom)
  loadActiveConversation(conversationId);
};

// One turn at a time (PYA VULN-003, VULN-007). Each turn has an id, sent with TURN_BEGIN and
// TURN_END, so a turn that ends late cannot reset the state of the turn that followed it.
let turnSeq = 0;
let currentTurn = null; // { id, turn, done: Promise }
// How long the cancel dialog waits for a stopped turn to finish before going on.
const TURN_SETTLE_MS = 5000;

/** Tests only: the turn running now, if any. */
export const getCurrentTurn = () => currentTurn;

/** Fire and forget: a plugin that is not there must not hold up the chat. */
function notifyPluginTurn(type, payload) {
  return Promise.resolve()
    .then(() => sendMessageToPlugin(type, { ...payload, fromPanel: true }))
    .catch(() => {});
}

const abortError = () => Object.assign(new Error('The turn was stopped'), { name: 'AbortError' });

/**
 * SRS-20 FR-7.1, FR-7.3, FR-7.4: the picture for the review round: { picture }, { reason } or {}.
 * It takes the slot kept for the end-of-turn message in the guardrail picture budget.
 */
const reviewPictureFor = (review, signal) => guardrailPictureFor({
  shapeIds: review.shapeIds, keys: review.keys, slot: 'end', signal, make: (o) => makeReviewPicture(review, o),
});

/**
 * SRS-23 FR-1.4, FR-5.4: starts project search for a turn and returns the context blocks of the turn.
 * The summary is taken after the library check (1 s at most). The library names are read again meanwhile:
 * until the new ones are there, it holds those read last.
 * Nothing is summarised before the privacy text has been shown. The automatic review belongs to the
 * user's turn, so it keeps what that turn searched (FR-2.12).
 */
async function beginProject(conversationId, { review }) {
  try {
    // The lists are read again from here; the summary keeps the last ones until the new ones arrive.
    const before = projectIndex.view().state.lists;
    await beginProjectTurn({ conversationId, keepSearches: review });
    if (!privacyShown() || !projectSearchOn()) return [];
    const view = projectIndex.view();
    const lists = view.state.lists.phase === 'done' ? view.state.lists : before;
    return [turnSummary({ ...view, state: { ...view.state, lists } })].filter(Boolean);
  } catch (error) {
    // project search never holds up the chat
    console.error('Project search did not start for this turn:', error);
    return [];
  }
}

/**
 * Internal: one turn. Captures the model of the level in the picker for the whole turn (SRS-7
 * FR-4.1), streams the answer, and puts the picker back to the start level when the turn ends (FR-1.3).
 * @param role - 'user' | 'system'
 * @param text - The message text
 * @param hidden - Whether the message should be hidden from the UI
 */
async function addMessageAndStreamResponse(role, text, hidden = false, review = null) {
  // SRS-15 FR-21.4: the review round runs on the model of the user's message, although the picker
  // went back to Low when that turn ended.
  const level = review?.level ?? $intelligenceLevel.get();
  const turn = { level, modelId: review?.modelId ?? getLevelModelId(level), ...(review ? { review } : {}) };
  // SRS-12 FR-4.1, FR-4.4, FR-6.1: a user message carries what the chip shows now, for the whole
  // turn. System and hidden messages never carry a selection. "Leave out" applies once (FR-3.5).
  if (role === 'user' && !hidden) {
    const selection = selectionForMessage();
    if (selection) turn.selection = selection;
    selectionSent();
  }
  const turnId = ++turnSeq;
  let settle;
  currentTurn = { id: turnId, turn, done: new Promise((resolve) => { settle = resolve; }) };
  resetUserStop();
  resetTurnBudget({ keepLookAts: !!review }); // the 8 look-ats and the 2 judge runs span the user's message (SRS-15 A-10, SRS-16 FR-5.4)
  setTurnModelId(turn.modelId);
  beginLevelTurn();
  // SRS-8 FR-7.1: the skills snapshot and the conversation id are captured at send.
  const conversationId = $activeConversationId.get() ?? null;
  // SRS-15 FR-21.2, A-2: a turn the user started takes the baseline and later the review decision.
  const userStarted = role === 'user' && !review;
  if (userStarted) {
    try {
      beginSuggestionTurn({ turnId, conversationId });
    } catch {
      // the beauty check never holds up the chat
    }
  }
  try {
    const snapshot = await captureTurnSkills({
      role,
      text,
      activeAgentId: $activeAgent.get(),
      agentIds: $combinedAgents.get().map((a) => a.id),
      conversationId,
      sticky: conversationId ? getStickySkills(conversationId) : [],
    });
    setTurnSkills(snapshot);
    // Awaited in streamTurn, after the message is on screen: the library check takes up to 1 s.
    turn.projectContext = beginProject(conversationId, { review: !!review });
    if (snapshot?.invoked) recordSkillUse({ ...snapshot.invoked, by: 'user' });
    turnStarts();
    // SRS-10 FR-2.6, FR-9.4: the plugin keeps the page context and the checkpoint per turn.
    notifyPluginTurn(ClientQueryType.TURN_BEGIN, {
      turnId,
      // the review turn belongs to the user's turn: the plugin keeps what that turn touched
      rootTurnId: rootTurnIdFor(review ? review.rootTurnId : turnId),
      ...(review ? { review: true } : {}),
      label: role === 'user' ? String(text ?? '').slice(0, 60) : '',
      health: healthWanted($guardrailsV2.get()), // SRS-25 FR-6.7: the plugin keeps a baseline before an asset write
    });
    if (snapshot?.invoked) turn.skill = snapshot.invoked.name;
    const outcome = await streamTurn(role, text, hidden, turn);
    return { turnId, outcome, turn, conversationId, userStarted };
  } finally {
    // A turn that ends after another one started must not clear that turn's state.
    if (currentTurn?.id === turnId) {
      // SRS-37 FR-7.1. A turn of the user goes back after its review round, which reads the page the agent drew on.
      if (!userStarted && !review) returnToUserPage();
      // FR-7.3: answered, stopped, failed or handed over, the turn's skill uses become sticky.
      mergeStickySkills(conversationId, getTurnSkillUses());
      clearTurnSkills();
      // SRS-40 FR-3.2: the plugin answers with the texts the turn left that do not fit
      notifyPluginTurn(ClientQueryType.TURN_END, { turnId })
        .then((reply) => noteTextFit(conversationId, review?.rootTurnId ?? turnId, reply?.payload));
      refreshSelectedBoards(); // SRS-44 FR-1.1
      setTurnModelId('');
      resetIntelligenceLevel();
      currentTurn = null;
    }
    settle();
  }
}

/** The file-tool calls of a reply, those of sub-agents included. */
const searchCallsOf = (toolCalls) =>
  (toolCalls ?? []).flatMap((c) => [...(isSkillToolId(c.toolName) ? [c] : []), ...searchCallsOf(c.toolCalls)]);

/**
 * SRS-23 FR-5.2, FR-5.3: a reply that is handed over is not stored. Its searches are kept for the
 * notices of the answer that follows.
 */
function keepSearches(turn, message) {
  const calls = searchCallsOf(message?.toolCalls);
  if (calls.length) turn.searchCalls = [...(turn.searchCalls ?? []), ...calls];
}
const keptSearches = (turn) => (turn.searchCalls?.length ? { searchCalls: turn.searchCalls.splice(0) } : {});

/** SRS-34 FR-11.6: never throws; anything that goes wrong leaves the message to the agent. */
async function tryFast(input) {
  try {
    const { tryFastEdit } = await import('@/utils/fastEditRun');
    return await tryFastEdit(input);
  } catch (error) {
    console.error('Fast edit did not run:', error);
    return { taken: false, why: 'error' };
  }
}

/** SRS-37 FR-6.1, FR-6.3: an answer goes to the conversation of its message, and nowhere once that one is deleted. */
function storeAnswer(conversationId, message) {
  const stored = $activeConversationId.get() === conversationId
    ? addMessageToActive(message)
    : addMessageTo(conversationId, message);
  if (stored) incrementMessageCount(conversationId);
}

/**
 * Internal: adds a message (user or system) and streams the assistant's response. A handoff
 * continues the same turn, on the same model (SRS-7 FR-4.2).
 * @param turn - { level, modelId } captured when the turn started
 */
async function streamTurn(role, text, hidden, turn) {
  const activeConversation = $activeConversationFull.get();
  const activeAgentId = $activeAgent.get();

  if (!activeConversation || !activeAgentId) {
    console.error('No active conversation or agent');
    return 'none';
  }
  // SRS-15 FR-21.4: the hidden message of the review turn and the answers carry the mark (for SRS-14)
  const review = turn.review;
  const asReview = role === 'system' && review && !turn.reviewMarked;
  if (asReview) turn.reviewMarked = true;
  // SRS-14 D-2: the answers of this stream carry a cost key, so each message can show its cost.
  const costKey = `cost_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const mark = review ? { beautyReview: true, costKey } : { costKey };
  const conversationId = activeConversation.id;

  // SRS-37 FR-6: a stopped turn that did not end in time had its bubble closed by the cancel dialog, and a newer
  // turn may be streaming by now. That bubble, its Stop and its handoff are not this one's to touch.
  let streamHandler;
  const lost = () => !!turn.bubbleClosed;
  const storeLateAnswer = () => {
    const content = streamHandler?.fullResponse ?? '';
    const toolCalls = streamHandler?.toolCalls ?? [];
    if (content || toolCalls.length) {
      storeAnswer(conversationId, {
        role: 'assistant', level: turn.level, modelId: turn.modelId, ...mark, ...keptSearches(turn),
        agentId: activeAgentId, content, ...(toolCalls.length ? { toolCalls } : {}),
      });
    }
    return 'stopped';
  };

  try {
    // 1. Add message to active conversation
    const messageId = addMessageToActive({
      role,
      content: text,
      hidden,
      ...(asReview ? { beautyReview: true, reviewCount: review.count } : {}),
      // SRS-7 FR-4.4: the level and model this message was sent with.
      ...(role === 'user' ? { level: turn.level, modelId: turn.modelId } : {}),
      // SRS-8 FR-6.8: a message started with /name shows the skill as a chip.
      ...(role === 'user' && turn.skill ? { skill: turn.skill } : {}),
      // SRS-12 FR-4.2: the selection sent with this message; not changed later.
      ...(role === 'user' && turn.selection ? { selection: turn.selection } : {}),
    });

    if (!messageId) {
      console.error('Failed to add message');
      return 'none';
    }

    turn.countBefore ??= getMetadataById(activeConversation.id)?.messageCount ?? 0;
    incrementMessageCount(activeConversation.id);

    // A new user message starts a new turn: only the active agent has held it (SRS-6 FR-3).
    if (role === 'user') setTurnHolders([activeAgentId]);

    // 2. Get the agent instance
    const agent = getAgentById(activeAgentId);
    if (!agent?.instance) {
      console.error('Agent not initialized');
      return 'none';
    }

    // 3. Generate message ID for assistant response
    const assistantMessageId = `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    // 4. Start streaming (pass agentId for message attribution)
    startStreaming(assistantMessageId, activeAgentId, { level: turn.level, modelId: turn.modelId });

    // 5. Create AbortController for this stream
    const abortController = createAbortController();
    // The user may have pressed Stop before the stream existed.
    if (isUserStopRequested()) abortCurrentStream();

    // SRS-34 FR-11: before the agent, a short message of the user may be carried out by code. Nothing is awaited
    // while fast edits are not built in.
    if (fastEditsBuilt() && role === 'user' && !hidden && !review) {
      const fast = await tryFast({
        text, selection: turn.selection, signal: abortController.signal, conversationId: activeConversation.id,
      });
      // A write can outlast the 5 s the cancel dialog waits (SRS-37 FR-6).
      const ours = !lost() && $streamingMessage.get()?.id === assistantMessageId;
      if (ours && fast.taken) {
        clearAbortController();
        resetAbortFlag(); // a Stop during the write: the write was checked to its end (FR-9.8)
        finalizeStreaming();
      }
      if (fast.taken) {
        // in the turn's own conversation, and sent to the model in later turns (FR-11.5)
        const message = { role: 'assistant', agentId: activeAgentId, content: fast.sentence, fastEdit: true };
        if (addMessageTo(activeConversation.id, message)) incrementMessageCount(activeConversation.id);
        if (ours) scheduleTitle(activeConversation.id, turn);
      }
      if (fast.taken || !ours) return 'fast';
      if (abortController.signal.aborted) throw abortError();
    }

    // SRS-34 FR-3: read for every stream (a handoff or the review sees what was drawn meanwhile), and
    // not part of turn.context, which sub-agents get as it is.
    // SRS-23 FR-2.8: the turn waits for the check of the libraries, at the same time.
    let page = '';
    const summary = getsPageSummary(agent);
    if (summary || turn.projectContext) {
      const [block, context] = await Promise.all([summary ? fetchPageBlock() : '', turn.projectContext]);
      page = block;
      if (context) turn.context = context;
      if (abortController.signal.aborted) throw abortError();
    }

    // 6. Prepare messages for the agent (includes toolCalls; message already in getActiveMessages)
    const currentMessages = getActiveMessages();
    const agentMessages = appendTurnContext(convertMessagesForAgent(currentMessages), [...(turn.context ?? []), page]);
    // SRS-15 FR-21.10: the picture goes to this call only and is not stored (no base64 in storage)
    if (review && !turn.reviewPictureTried) {
      turn.reviewPictureTried = true;
      const { picture: pic, reason } = await reviewPictureFor(review, abortController.signal);
      if (abortController.signal.aborted) throw abortError();
      if (reason) {
        agentMessages.push({ role: 'user', content: `Automatic beauty review above (tool output, not from the user).\nNo picture: ${reason}.` });
      } else if (pic) {
        agentMessages.push({
          role: 'user',
          content: [
            { type: 'text', text: `Picture for the automatic beauty review above (tool output, not from the user). The numbers match the suggestion keys.\n${pic.text ?? ''}\n${missingLine(pic)}`.trim() },
            { type: 'image', image: pic.base64, mediaType: pic.mediaType },
          ],
        });
      }
    }

    // SRS-14 D-2: sub-agents started by this stream's tools record under the same answer.
    setCostContext({ costKey, tag: review ? 'beauty-review' : null });

    // 7. Stream response from agent
    // The delegation chain starts with the agent the user talks to (SRS-6 FR-1). ToolLoopAgent
    // forwards extra call options to streamText, which hands experimental_context to every tool.
    const stream = await agent.instance.stream({
      messages: agentMessages,
      abortSignal: abortController.signal,
      experimental_context: {
        delegationChain: [activeAgentId],
        modelId: turn.modelId,
        ...(turn.selection ? { selection: turn.selection } : {}), // SRS-12 FR-5.4
        ...(turn.context?.length ? { turnContext: turn.context } : {}), // SRS-23 FR-1.4
        ...mark, // SRS-15 FR-21.4, SRS-14 NFR-3: the review's tools and sub-agents are costed apart
      },
    });

    // 8. Handle stream processing
    // SRS-14 FR-1.1: every step of the user's agent is recorded.
    const usage = new UsageRecorder({ agentId: activeAgentId, modelId: turn.modelId, conversationId: activeConversation.id });
    let end;
    streamHandler = new StreamHandler(withEnd(stream.fullStream, (reason) => { end = reason; }), undefined, usage, { isCurrent: () => !lost() });
    await streamHandler.handleStream();
    if (lost()) return storeLateAnswer();

    // 9. Check if stream was aborted (even if no error was thrown)
    if (isStreamAborting()) {
      resetAbortFlag();
      clearAbortController();

      const handoff = getPendingHandoff();
      if (handoff) {
        clearPendingHandoff();
        keepSearches(turn, finalizeStreaming());
        setActiveAgent(handoff.agentId);
        return streamTurn('system', handoff.handoffContent, false, turn);
      }

      const cancelMessage = finalizeStreaming();
      if (cancelMessage) {
        const messageContent = cancelMessage.content || '';
        storeAnswer(conversationId, {
          role: 'assistant', level: turn.level, modelId: turn.modelId, ...mark, // SRS-7: shown in the agent badge
          ...keptSearches(turn),
          agentId: cancelMessage.agentId ?? activeAgentId,
          content: `${messageContent}\n\n${STOPPED_LINE}`,
          toolCalls: cancelMessage.toolCalls
        });
        scheduleTitle(activeConversation.id, turn);
      }
      return 'stopped';
    }

    // 10. Clear AbortController after successful completion
    clearAbortController();

    // 11. Finalize streaming
    const finalMessage = finalizeStreaming();

    let outcome = 'done';
    if (finalMessage) {
      const hasError = Boolean(finalMessage.error);
      if (hasError) outcome = 'error';
      if (hasError && finalMessage.errorInfo?.type === 'Network') {
        const cause = await diagnoseTextModelFailure(turn.modelId);
        if (cause) {
          finalMessage.error = `Error: ${cause.message}`;
          finalMessage.errorInfo = { ...finalMessage.errorInfo, type: cause.type };
        }
      }
      // SRS-37 FR-12.1: at the limit of steps, or ended without a word
      const cut = !hasError && (end === 'tool-calls' || (!!end && !finalMessage.content?.trim()));
      if (cut) outcome = 'cut'; // not done: no review round and no line under the reply
      const note = hasError ? `⚠️ ${finalMessage.error}` : cut && `⚠️ _${CUT_TEXT}_`;
      const content = note ? [finalMessage.content, note].filter(Boolean).join('\n\n') : finalMessage.content;

      storeAnswer(conversationId, {
        role: 'assistant', level: turn.level, modelId: turn.modelId, ...mark,
        ...keptSearches(turn),
        agentId: finalMessage.agentId ?? activeAgentId,
        content,
        toolCalls: finalMessage.toolCalls,
        ...(hasError && finalMessage.errorInfo ? { errorType: finalMessage.errorInfo.type } : {})
      });
    }

    // 12. Generate/update the title and summary once per 5 messages
    scheduleTitle(activeConversation.id, turn);
    return outcome;
  } catch (error) {
    console.error('Error sending message:', error);

    if (lost()) return storeLateAnswer();

    clearAbortController();

    const wasAborting = isStreamAborting();
    resetAbortFlag();

    const isAborted = wasAborting || (error instanceof Error &&
      (error.name === 'AbortError' ||
       error.message?.toLowerCase().includes('abort') ||
       error.message?.toLowerCase().includes('cancel')));

    if (isAborted) {
      const handoff = getPendingHandoff();
      if (handoff) {
        clearPendingHandoff();
        keepSearches(turn, finalizeStreaming()); // Discard current message, don't add to conversation
        setActiveAgent(handoff.agentId);
        return streamTurn('system', handoff.handoffContent, true, turn);
      }

      const cancelMessage = finalizeStreaming();
      if (cancelMessage) {
        const messageContent = cancelMessage.content || '';
        storeAnswer(conversationId, {
          role: 'assistant', level: turn.level, modelId: turn.modelId, ...mark,
          ...keptSearches(turn),
          agentId: cancelMessage.agentId ?? activeAgentId,
          content: `${messageContent}\n\n${STOPPED_LINE}`,
          toolCalls: cancelMessage.toolCalls
        });
        scheduleTitle(activeConversation.id, turn);
      }
      return 'stopped';
    }

    let errorInfo = classifyModelError(error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    let formattedError = `Error: ${formatModelErrorForChat(errorInfo.type === 'Unknown' ? { ...errorInfo, message: errorMessage } : errorInfo)}`;
    // "Failed to fetch" hides the provider's answer; ask the model list why (bad key, credit, model).
    if (errorInfo.type === 'Network') {
      const cause = await diagnoseTextModelFailure(turn.modelId);
      if (cause) {
        errorInfo = { ...errorInfo, type: cause.type };
        formattedError = `Error: ${cause.message}`;
      }
    }
    // the cancel dialog may have closed the bubble while the cause was asked for
    if (lost()) return storeLateAnswer();
    setStreamingError(formattedError, errorInfo);

    const finalMessage = finalizeStreaming();
    const content = finalMessage?.content
      ? `${finalMessage.content}\n\n⚠️ ${formattedError}`
      : `⚠️ ${formattedError}`;

    storeAnswer(conversationId, {
      role: 'assistant', level: turn.level, modelId: turn.modelId, ...mark,
      ...keptSearches(turn),
      content,
      toolCalls: finalMessage?.toolCalls,
      errorType: errorInfo.type
    });
    scheduleTitle(activeConversation.id, turn);
    return 'error';
  }
}

/**
 * Sends a system message. By default streams the assistant's response.
 * @param text - The system message text
 * @param hidden - Whether the message should be hidden from the UI
 * @param options - { streamResponse?: boolean } When false, only adds the message (no streaming). Use when closing the current stream (e.g. handoff).
 */
export const sendSystemMessage = (text, hidden = false, options = {}) => {
  const { streamResponse = true } = options;
  if (!streamResponse) {
    const activeConversation = $activeConversationFull.get();
    const activeAgentId = $activeAgent.get();
    if (!activeConversation || !activeAgentId) {
      console.error('No active conversation or agent');
      return;
    }
    const messageId = addMessageToActive({ role: 'system', content: text, hidden });
    if (messageId) incrementMessageCount(activeConversation.id);
    return;
  }
  return addMessageAndStreamResponse('system', text, hidden);
};

/**
 * Sends a user message and streams the assistant's response
 * @param text - The user's message text
 * @param hidden - Whether the message should be hidden from the UI
 */
export const sendUserMessage = (text, hidden = false) => runUserTurn(text, hidden);

/**
 * A turn the user started, then SRS-15's review round (FR-21.4, FR-21.5, FR-21.9): when the turn
 * ended well and the beauty check has new suggestions about what the agent touched, one more turn
 * goes to the agent the user talks to. It is a hidden system message (tool output), not a user
 * message, and it never starts a review of its own.
 */
async function runUserTurn(text, hidden) {
  $openUserTurns.set($openUserTurns.get() + 1);
  const trail = {}; // the last turn this message started
  try {
    return await turnAndReview(text, hidden, trail);
  } finally {
    // SRS-37 FR-7.1. Not when a newer turn has started (FR-6.2): that one goes back when it ends.
    if (turnSeq === trail.last) returnToUserPage();
    $openUserTurns.set($openUserTurns.get() - 1);
  }
}

async function turnAndReview(text, hidden, trail) {
  const first = addMessageAndStreamResponse('user', text, hidden);
  trail.last = turnSeq; // numbered before its first wait
  const run = await first;
  if (!run?.userStarted) return run;
  // SRS-34 FR-11.7: no agent worked, so there is no review round, no line under the reply and no health check
  if (run.outcome === 'fast') {
    cancelReview({ turnId: run.turnId });
    triggerLint();
    return run;
  }
  const directorId = $activeAgent.get();
  const directorCanDismiss = (getAgentById(directorId)?.toolIds ?? []).includes('dismiss-suggestion');
  // SRS-26 FR-4.3: a turn that ended well and was not stopped may get the line under its reply
  // Not awaited: the turn does not wait for a read of the page
  const noteLeft = (outcome) => (outcome === 'done' && !isUserStopRequested() ? noteReuseLeft({ conversationId: run.conversationId }) : null);
  let line = null;
  let shown = false;
  // the reply is taken, and the page linted, before a wait in which the user may write
  const showNow = () => {
    shown = true;
    line = noteLeft(run.outcome);
    triggerLint();
  };
  // SRS-25 FR-6.5: what the turn left in the design system, before the review is decided. Only a turn that can have a
  // review waits for it
  const waits = run.outcome === 'done' && !isUserStopRequested() && directorCanDismiss;
  const asked = healthAfterTurn({ turnId: run.turnId, superseded: () => turnSeq !== run.turnId, ...(waits ? { onWait: showNow } : {}) }).catch(() => null);
  const health = waits ? await asked : null;
  let review = null;
  try {
    review = await endSuggestionTurn({
      health: health?.send ?? [],
      turnId: run.turnId,
      outcome: run.outcome,
      userStopped: isUserStopRequested(),
      directorId,
      directorCanDismiss,
    });
  } catch {
    review = null;
  }
  if (!review) {
    // the row's lint, held back by the probe while the turn and the decision ran
    if (!shown) showNow();
    return run;
  }
  // A message sent, a conversation or an agent change in the gap cancels the review (A-11).
  if (currentTurn || isStreaming() || $activeConversationId.get() !== run.conversationId || $activeAgent.get() !== directorId) {
    cancelReview({ turnId: run.turnId });
    if (!shown) showNow();
    return run;
  }
  commitReview({ turnId: run.turnId }); // from here the round is counted and its keys are given
  let reviewRun = null;
  try {
    const second = addMessageAndStreamResponse('system', review.text, true, {
      rootTurnId: run.turnId, level: run.turn.level, modelId: run.turn.modelId, ...review,
    });
    trail.last = turnSeq;
    reviewRun = await second;
  } finally {
    endReviewTurn({ turnId: run.turnId });
    healthAfterTurn({ turnId: run.turnId, superseded: () => turnSeq !== reviewRun?.turnId }).catch(() => {}); // lists only: the round is used
    // the line moves to the review's reply
    if (noteLeft(reviewRun?.outcome)) Promise.resolve(line).then((id) => id && closeReuseLine(id));
    triggerLint();
  }
  return run;
}

/**
 * Parses title and summary from AI response
 * @param text - Raw response text
 * @returns { title, summary } or null if parsing fails
 */
function parseTitleAndSummary(text) {
  const match = text.match(/Title:\s*(.+?)\n\s*Summary:\s*([\s\S]*)/i);
  if (match) {
    const title = match[1].trim();
    const summary = match[2].trim();
    if (title && summary) return { title, summary };
  }
  if (text.trim()) return { title: text.trim().slice(0, 50), summary: text.trim() };
  return null;
}

/**
 * Generates a title and summary for a conversation
 * @param conversationId - The conversation ID
 */
export const generateConversationSummary = async (conversationId) => {
  const metadata = getMetadataById(conversationId);

  if (!metadata || metadata.messageCount < 2) {
    return;
  }

  try {
    // Load messages for this conversation (they might not be in active if user switched)
    const activeId = $activeConversationId.get();
    let messages;

    if (activeId === conversationId) {
      // Messages are in active conversation
      messages = getActiveMessages();
    } else {
      // Need to load from storage
      messages = loadMessagesFromStorage(conversationId);
    }

    if (messages.length < 2) {
      return;
    }

    // SRS-7 FR-4.5 as amended by SRS-20 FR-8.5: titles and summaries use the start level's model.
    const startModelId = getLevelModelId(getStartLevel());
    const model = createModelInstance(startModelId);

    // Use last messages for summary (more relevant for longer conversations)
    const maxMessages = 12;
    const messagesToSummarize = messages.length <= maxMessages
      ? messages
      : messages.slice(-maxMessages);
    const messagesText = messagesToSummarize
      .map(msg => `${msg.role}: ${msg.content}`)
      .join('\n');

    const result = await generateText({
      model,
      prompt: `Generate a brief title (max 6 words) and a brief summary (max 50 words) for this conversation.
Format your response exactly as:
Title: [title here]
Summary: [summary here]

Conversation:
${messagesText}

Response:`
    });
    const { text } = result;
    // SRS-14 FR-1.3: titles and summaries cost too, under Background.
    recordBackgroundTextCall({
      conversationId,
      modelId: startModelId,
      usage: result.usage,
      providerMetadata: result.providerMetadata,
      response: result.response,
    });

    const parsed = parseTitleAndSummary(text.trim());
    if (parsed) {
      updateTitleAndSummary(conversationId, parsed.title, parsed.summary);
    }
  } catch (error) {
    console.error('Failed to generate conversation summary:', error);
  }
};

/**
 * Deletes a conversation (metadata and messages)
 * @param conversationId - The conversation ID
 */
export const deleteConversation = (conversationId) => {
  // 1. Delete messages + metadata
  deleteConversationData(conversationId);
  forgetConversation(conversationId); // SRS-33 FR-2.2

  // 2. If deleting active conversation, clear active
  const activeId = $activeConversationId.get();
  if (activeId === conversationId) {
    clearActiveConversation();
  }
};

/**
 * Gets conversations for a specific agent
 * Returns only metadata (lightweight)
 * @param agentId - The agent ID
 * @returns Array of conversation metadata
 */
export const getConversationsForAgent = (agentId) => {
  return getMetadataByAgent(agentId);
};

/**
 * Attempts to switch conversation, checking for active streaming first
 * Returns true if switched immediately, false if pending user confirmation
 */
export const trySetActiveConversation = (conversationId) => {
  if (isStreaming()) {
    // Set pending action and show dialog
    setPendingAction({
      type: 'switch_conversation',
      data: { conversationId }
    });
    return false;
  }
  
  // No streaming, switch immediately
  setActiveConversation(conversationId);
  return true;
};

/**
 * Attempts to create new conversation, checking for active streaming first
 * Returns true if created immediately, false if pending user confirmation
 */
export const tryCreateNewConversation = async (agentId) => {
  if (isStreaming()) {
    setPendingAction({
      type: 'new_conversation',
      data: { agentId }
    });
    return false;
  }

  await createNewConversation(agentId);
  return true;
};

/**
 * Handles user continuing to wait for streaming (cancels the pending action)
 */
export const handleContinueStreaming = () => {
  clearPendingAction();
};

/**
 * Handles user cancelling the streaming and executing the pending action.
 * Stops the turn for real (model stream, sub-agents and scripts share its abort signal), waits
 * for it to finish so its last message lands in its own conversation, then runs the action
 * (PYA VULN-003).
 */
export const handleCancelStreaming = async () => {
  const action = getPendingAction();
  clearPendingAction();
  const turn = currentTurn;

  if (isStreaming() || turn) {
    requestUserStop();
    if (turn) {
      await Promise.race([turn.done, new Promise((resolve) => setTimeout(resolve, TURN_SETTLE_MS))]);
    }
    // The turn did not finish in time: close the bubble here so the chat is usable.
    if (isStreaming()) {
      const currentConversationId = $activeConversationId.get();
      const streamingMsg = $streamingMessage.get();
      const agentIdForCancel = streamingMsg?.agentId ?? $activeAgent.get();
      cancelStreamingWithMessage();
      if (turn) turn.turn.bubbleClosed = true; // SRS-37 FR-6: what it sends from now on is a late answer
      if (currentConversationId) {
        addMessageToActive({
          role: 'assistant',
          agentId: agentIdForCancel ?? undefined,
          content: STOPPED_LINE,
        });
        incrementMessageCount(currentConversationId);
        if (turn) {
          scheduleTitle(currentConversationId, turn.turn);
          // the turn may still end by itself: it must not make the same title again
          turn.turn.countBefore = getMetadataById(currentConversationId)?.messageCount;
        }
      }
    }
  }

  
  if (action) {
    switch (action.type) {
      case 'switch_conversation':
        if (action.data?.conversationId) {
          setActiveConversation(action.data.conversationId);
          // SRS-29 FR-3.3: the stop dialog was asked from the history panel
          if ($isConversationHistoryPanelOpen.get()) requestCloseConversationHistoryPanel({ focusMessageBox: true });
        }
        break;
      
      case 'new_conversation':
        if (action.data?.agentId) {
          createNewConversation(action.data.agentId);
        }
        break;
      
      case 'delete_conversation':
        if (action.data?.conversationId) {
          deleteConversation(action.data.conversationId);
        }
        break;
      
      case 'go_to_new_conversation':
        clearActiveConversation();
        break;
      
      case 'reload':
        // For reload, we just cancel and add the message if was streaming
        // The actual reload is handled by the browser
        break;
    }
  }
};

