import { withSelectionBlock } from '@/utils/selectionContext';

/**
 * Converts messages from localStorage / getActiveMessages() format to AI SDK format.
 *
 * - User messages: passed as-is (hidden ones skipped)
 * - Assistant messages: only text content
 * - System messages: passed as-is (e.g. handoff context)
 *
 * @param messages - Array of messages in storage format
 * @returns {Array<object>} Messages in AI SDK format for stream({ messages })
 */
export function convertMessagesForAgent(messages) {
  const result = [];

  for (const msg of messages) {
    if (msg.role === 'user') {
      if (msg.hidden) continue;
      // SRS-12 FR-5.1: each message keeps its own selection block.
      result.push({
        role: 'user',
        content: withSelectionBlock(msg.content ?? '', msg.selection)
      });
    } else if (msg.role === 'assistant') {
      const textContent = (msg.content && String(msg.content).trim()) || '';
      if (textContent) {
        result.push({ role: 'assistant', content: textContent });
      }
    } else if (msg.role === 'system') {
      const textContent = (msg.content && String(msg.content).trim()) || '';
      if (textContent) {
        result.push({ role: 'system', content: textContent });
      }
    }
  }
  return result;
}
