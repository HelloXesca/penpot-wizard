/**
 * SRS-23 FR-2.10, package C (plan 3.2 C2): the comment threads of the open file. Not built yet: while
 * BUILT is false the live reader gives no comments record.
 *
 * @typedef {{ author: string, text: string, cut?: number }} Comment
 * @typedef {{ seq: number, resolved: boolean, page?: string, board?: string, comments: Comment[] }} Thread
 */
export const BUILT = false;

/**
 * @param {(payload: object) => Promise<object>} _ask a read of the plugin: { part: 'threads' } or
 *   { part: 'comments', seqs }; it gives the reply's payload or throws
 * @param {(p: { done: number, total?: number }) => void} [_onProgress] threads read
 * @param {{ comments: Thread[] }} [_previous] what the last read gave
 * @returns {Promise<{ comments: Thread[], truncated?: ['comments'], writing?: true }>}
 */
export async function readComments(_ask, _onProgress, _previous) {
  throw new Error('not built');
}
