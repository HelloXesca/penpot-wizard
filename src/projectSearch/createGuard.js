/**
 * SRS-23 FR-2.12: after a search of the turn that was partial because a source is being indexed or
 * catching up, a tool that creates a reusable asset waits for the user's answer on a card. The answer
 * comes from a button, outside the model's control. Card words are drafts for the owner's review.
 */
import { requestApproval } from '@/stores/approvalStore';
import { getCreateWithoutAsking, setCreateWithoutAsking } from '@/stores/conversationsMetadataStore';
import { stripInvisible } from '@/skills/text';
import { isIndexing, WORDS } from './status.js';
import { lastSearch, turnConversationId, waitForSearched } from './turn.js';
import { CARD_TEXTS } from './uiTexts.js';

export const CREATE_ASSET_TOOL_IDS = new Set([
  'create-component',
  'duplicate-component',
  'create-library-colors',
  'create-library-typographies',
  'create-tokens-set',
  'duplicate-tokens-set',
  'create-design-system',
  'promote-to-library',
]);

export const needsCreateCard = ({ toolId, last, noAsk }) => CREATE_ASSET_TOOL_IDS.has(toolId) && !!last && isIndexing(last) && !noAsk;

const MAX_NAME = 80;
const MAX_LISTED = 3;
const quoted = (name) => `"${stripInvisible(name).replace(/[\r\n]+/g, ' ').slice(0, MAX_NAME)}"`;

function list(names) {
  const shown = names.filter((n) => typeof n === 'string' && n).map(quoted);
  if (!shown.length) return '';
  const rest = shown.length - MAX_LISTED;
  return ` ${shown.slice(0, MAX_LISTED).join(', ')}${rest > 0 ? ` and ${rest} more` : ''}`;
}

const namesOf = (items) => (Array.isArray(items) ? items.map((i) => i?.name) : []);

/** What the call would create, from the tool's own input. */
function question(toolId, input = {}) {
  const one = list([input.name]);
  switch (toolId) {
    case 'create-component':
      return `Create component${one}?`;
    case 'duplicate-component':
      return one ? `Create component${one} as a copy?` : 'Copy a component?';
    case 'create-library-colors':
      return `Create colours${list(namesOf(input.colors))}?`;
    case 'create-library-typographies':
      return `Create typographies${list(namesOf(input.typographies))}?`;
    case 'create-tokens-set':
      return `Create token set${one}?`;
    case 'duplicate-tokens-set':
      return one ? `Create token set${one} as a copy?` : 'Copy a token set?';
    case 'create-design-system':
      return `Create design system${one}?`;
    default:
      return `Create library styles${list(namesOf([...(input.colors ?? []), ...(input.typographies ?? [])]))}?`;
  }
}

/** Why a similar one may exist: the sources that are not up to date. */
function reason(last) {
  const sources = (last?.dirty ?? []).filter((d) => d.source !== WORDS.lists);
  return sources
    .map((d) => {
      const name = d.source === '/project' ? 'This file' : d.name;
      // past tense: the card may wait for the user while the index catches up
      if (d.failed) return `${name} could not be indexed`;
      return d.state === WORDS.indexing ? `${name} was still being indexed` : `${name} had changed since it was last indexed`;
    })
    .join(' and ');
}

export const createSummary = (toolId, input, last) => `${question(toolId, input)} ${reason(last)}, so a similar one may exist.`;

export const DECLINED_CREATE_MESSAGE =
  'The user chose not to create this, so nothing was created. Do not create it another way. Tell the user what you left out.';

const declined = () => ({ success: false, message: DECLINED_CREATE_MESSAGE, payload: { declined: true } });

/** Wraps a tool's execute so that it asks first when needed. Other tools are returned unchanged. */
export function withCreateCheck(toolId, execute) {
  if (!CREATE_ASSET_TOOL_IDS.has(toolId)) return execute;
  return async (input, options) => {
    const conversationId = turnConversationId();
    const noAsk = getCreateWithoutAsking(conversationId);
    let last = lastSearch();
    if (needsCreateCard({ toolId, last, noAsk })) {
      // What made a source out of date is often the agent's own last write: give the index the time
      // of waitForFresh first, and ask only about what is still out of date then.
      await waitForSearched(options?.abortSignal);
      if (options?.abortSignal?.aborted) return declined();
      last = lastSearch();
    }
    if (needsCreateCard({ toolId, last, noAsk: getCreateWithoutAsking(conversationId) })) {
      const answer = await requestApproval({
        toolId,
        input,
        signal: options?.abortSignal,
        title: CARD_TEXTS.title,
        summary: createSummary(toolId, input, last),
        approveLabel: CARD_TEXTS.approve,
        denyLabel: CARD_TEXTS.deny,
        alwaysLabel: CARD_TEXTS.always,
      });
      if (!answer) return declined();
      if (answer === 'always') setCreateWithoutAsking(conversationId);
    }
    return execute(input, options);
  };
}
