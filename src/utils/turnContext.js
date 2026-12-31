/**
 * The one place that adds context to a turn (SRS-23 FR-1.4; meant for further blocks too). The
 * blocks go after the text of the newest message when that is the user's, else in a user message of
 * their own: text from the design never goes into a system message or the instructions. Older
 * messages are not changed, so the provider's cache of them stays valid. Nothing is stored or shown.
 */

/**
 * @param {Array<{ role: string, content: string|Array }>} messages
 * @param {(string|null|undefined)[]} [blocks] empty ones are left out
 * @returns {Array} a copy with the blocks added, or `messages` itself when there are none
 */
export function appendTurnContext(messages, blocks) {
  const text = (blocks ?? []).filter(Boolean).join('\n\n');
  if (!text || !messages.length) return messages;
  const last = messages[messages.length - 1];
  if (last.role !== 'user') return [...messages, { role: 'user', content: text }];
  const content = Array.isArray(last.content)
    ? [...last.content, { type: 'text', text }]
    : `${last.content}\n\n${text}`;
  return [...messages.slice(0, -1), { ...last, content }];
}
