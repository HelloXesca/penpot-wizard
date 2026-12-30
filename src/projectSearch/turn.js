/** SRS-23 FR-2.12: what the card needs to know about the running turn. Module state of one turn. */
let conversation = null;
let last = null;

export function beginSearchTurn(conversationId) {
  conversation = conversationId ?? null;
  last = null;
}

/** The status of the last glob or grep over the project in this turn (status.js answerStatus). */
export function noteSearch(status) {
  last = status;
}

export const lastSearch = () => last;
export const turnConversationId = () => conversation;
