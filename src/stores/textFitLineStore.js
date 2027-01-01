// SRS-40 FR-3.2: the line under a reply whose turn left a text that does not fit its box. Kept in memory only.
import { atom } from 'nanostores';
import { $activeConversationId, getActiveMessages } from '@/stores/activeConversationStore';
import { textFitLine } from '@/assets/turnTexts';
import { ClientQueryType } from '@/types/types';
import { sendMessageToPlugin } from '@/utils/pluginUtils';

/** message id -> the line */
export const $textFitLines = atom({});

/** At the end of a turn. Any failure means no line. */
export async function noteTextFit(conversationId) {
  try {
    const reply = await sendMessageToPlugin(ClientQueryType.TEXT_FIT, {});
    const names = reply?.payload?.names;
    if (!names?.length || $activeConversationId.get() !== conversationId) return;
    const message = getActiveMessages().filter((m) => !m.hidden).pop();
    if (message?.role !== 'assistant') return;
    $textFitLines.set({ ...$textFitLines.get(), [message.id]: textFitLine(names) });
  } catch {
    // the line is a help only
  }
}
