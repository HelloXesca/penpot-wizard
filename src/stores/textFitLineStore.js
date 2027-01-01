// SRS-40 FR-3.2: the line under a reply whose turn left a text that does not fit its box. Kept in memory only.
import { atom } from 'nanostores';
import { $activeConversationId, getActiveMessages } from '@/stores/activeConversationStore';
import { textFitLine } from '@/assets/turnTexts';

/** message id -> the line */
export const $textFitLines = atom({});
let last = null; // { turn, id }: a review turn is part of the user's turn, and its end replaces the line

/** With what TURN_END answered. `turn` is the user's turn. */
export function noteTextFit(conversationId, turn, { names, more } = {}) {
  if ($activeConversationId.get() !== conversationId) return;
  const lines = { ...$textFitLines.get() };
  if (last?.turn === turn) delete lines[last.id];
  const message = names?.length ? getActiveMessages().filter((m) => !m.hidden).pop() : null;
  last = message?.role === 'assistant' ? { turn, id: message.id } : null;
  if (last) lines[last.id] = textFitLine(names, more);
  $textFitLines.set(lines);
}
