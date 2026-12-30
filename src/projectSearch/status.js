/**
 * SRS-23 FR-2.2, FR-2.6: the status of a project search answer. Pure.
 * User and agent facing words are drafts for the owner's review.
 */
export const WORDS = Object.freeze({
  indexing: 'still being indexed',
  stale: 'may be out of date',
  reading: 'still being read',
  notSearched: 'not searched in this version',
  inPart: 'read in part only',
  lists: 'library lists',
});

const notBuilt = () => {
  throw new Error('not built');
};

/**
 * @param {import('./index.js').ProjectView} view
 * @param {{ sources: { key: string, root: string, name: string, unread: string[], truncated: string[] }[] }} reached
 *   the tree sources the request reached
 * @returns {{ status: 'complete'|'partial', dirty: {source: string, name?: string, state: string, failed?: true}[],
 *   notConnected: string[], notConnectedTotal: number, listsUnreadable?: true,
 *   notRead: {source: string, name?: string, part: string, why?: string}[] }}
 */
export function answerStatus() {
  return notBuilt();
}

/** Sentences for the agent. */
export function statusText() {
  return notBuilt();
}

/** A real source is indexing, out of date or failed: the condition of the card (FR-2.12). The lists alone are not. */
export const isIndexing = (status) => !!status?.dirty?.some((d) => d.source !== WORDS.lists);
