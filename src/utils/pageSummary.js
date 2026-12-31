/**
 * SRS-34 FR-3: the `<penpot-page>` block put on the newest message of an agent that draws, so that it
 * need not inspect the page first. Read fresh for every stream, never stored, never in the instructions.
 * The block goes where turnContext.js puts it.
 */
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { safeName, safeId } from '@/utils/selectionContext';
import { ClientQueryType } from '@/types/types';

export const PAGE_SUMMARY_MS = 300;

// Tools that put something on the page, besides the create- and modify- ones.
const DRAWING_TOOL_IDS = new Set([
  'clone-shape', 'place-component', 'group-shapes', 'apply-tokens', 'draw-icon', 'generate-image', 'set-image-from-url',
]);

/** FR-3.1: does the agent draw? In code mode its scripts can; else it is decided from its tool list. */
export const agentDraws = (agent) => agent?.executionMode === 'code'
  || !!agent?.toolIds?.some((id) => DRAWING_TOOL_IDS.has(id) || id.startsWith('create-') || id.startsWith('modify-'));

const numbers = (...values) => values.every(Number.isFinite);
const round = Math.round;

/** The names are data from the file: cleaned like those of the selection (FR-3.4). '' for no data. */
export function pageBlock(data) {
  if (!Array.isArray(data?.boards)) return '';
  const { boards, moreBoards = 0, free, tokenSets = [], moreTokenSets = 0 } = data;
  const lines = [
    `<penpot-page name="${safeName(data.pageName)}" id="${safeId(data.pageId)}">`,
    'The open page when this message was sent. It may have changed since: read a shape before you change it.',
  ];
  if (boards.length) {
    lines.push(`Top-level boards (${boards.length}${moreBoards > 0 ? ` of ${boards.length + moreBoards}` : ''}):`);
    for (const b of boards) {
      const at = numbers(b.x, b.y) ? ` at ${round(b.x)}, ${round(b.y)}` : '';
      const size = numbers(b.width, b.height) ? `, size ${round(b.width)} x ${round(b.height)}` : '';
      lines.push(`- "${safeName(b.name) || 'Unnamed'}" (id ${safeId(b.id)})${at}${size}`);
    }
    if (moreBoards > 0) lines.push(`and ${round(moreBoards)} more boards`);
  } else {
    lines.push('No boards.');
  }
  if (numbers(free?.x, free?.y)) lines.push(`Free place for a new board: x ${round(free.x)}, y ${round(free.y)}`);
  if (tokenSets.length) {
    const names = tokenSets.map((n) => `"${safeName(n)}"`).join(', ');
    lines.push(`Active token sets: ${names}${moreTokenSets > 0 ? ` and ${round(moreTokenSets)} more` : ''}`);
  }
  lines.push('</penpot-page>');
  return lines.join('\n');
}

/** FR-3.5: asks the plugin, for 300 ms. Never throws: without an answer there is no block. */
export async function fetchPageBlock() {
  try {
    const reply = await sendMessageToPlugin(ClientQueryType.PAGE_SUMMARY, null, { timeoutMs: PAGE_SUMMARY_MS });
    return reply?.success ? pageBlock(reply.payload) : '';
  } catch {
    return '';
  }
}

/** The block for this agent, or '' when it does not draw; the plugin is asked only when it does. */
export const pageBlockFor = async (agent) => (agentDraws(agent) ? fetchPageBlock() : '');
