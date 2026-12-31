/**
 * SRS-23 FR-2.10, package C (plan 3.2 C2): the comment threads of the open file: one list, then the
 * comments in batches. Nothing tells of a new reply (§7.2), so every read asks for every thread.
 *
 * A write of the file running meanwhile does not count here (`writing` of the replies): the comment
 * tools tell the panel of the comments on their own when they end (signals.js; scripts have no comment
 * calls), and a record left dirty for a shape write would get no further read.
 *
 * @typedef {{ author: string, text: string, cut?: number }} Comment
 * @typedef {{ seq: number, resolved: boolean, page?: string, board?: string, total?: number, old?: true,
 *   comments: Comment[] }} Thread
 *   `total` only when comments were left out: the first and the newest are given. `old`: the thread could
 *   not be read this time, so its comments are those of an earlier read
 */
export const BUILT = true;

export const MAX_THREADS = 1000;
export const BATCH = 30;
/** Threads in one request of the second pass: one bad thread then costs fewer neighbours. */
export const RETRY_BATCH = 6;
/** The plugin's refusal for a missing permission (api10/comments.js permissionMessage). */
export const REFUSED = /not allowed to use comments/i;
/**
 * The read ends by itself before LIMITS.commentsHardMs of index.js: what it has is then given, as
 * "read in part", instead of nothing.
 */
export const READ_MS = 50000;

/**
 * Plan 3.2 Q-7: threads not seen before first, then open ones, then resolved ones, each newest first.
 * Before the first read none has been seen, so the open ones come first.
 */
function inOrder(threads, seen) {
  const rank = (t) => (seen.size && !seen.has(t.seq) ? 0 : t.resolved ? 2 : 1);
  return [...threads].sort((a, b) => rank(a) - rank(b) || b.seq - a.seq);
}

/**
 * @param {(payload: object) => Promise<object>} ask a read of the plugin: { part: 'threads' } or
 *   { part: 'comments', seqs }; it gives the reply's payload or throws
 * @param {(p: { done: number, total?: number }) => void} [onProgress] threads read
 * @param {{ comments: Thread[] }} [previous] what the last read gave
 * @returns {Promise<{ id?: string, comments: Thread[], truncated?: ['comments'], writing?: true }>}
 */
export async function readComments(ask, onProgress = () => {}, previous) {
  const started = Date.now();
  const list = await ask({ part: 'threads' });
  let changed = false;
  let otherId;
  let inPart = list.threads.length > MAX_THREADS;
  const newest = [...list.threads].sort((a, b) => b.seq - a.seq).slice(0, MAX_THREADS);
  const before = new Map((previous?.comments ?? []).map((t) => [t.seq, t]));
  const total = newest.length;
  const read = new Map();
  let lastError = 'the comments were not read in time';

  /** One pass over `seqs`; gives those that could not be read. */
  async function pass(seqs, size, first = false) {
    const failed = [];
    for (let i = 0; i < seqs.length; i += size) {
      if (Date.now() - started >= READ_MS) return [...failed, ...seqs.slice(i)];
      const batch = seqs.slice(i, i + size);
      // Two batches with no thread at all (or all of them, when fewer): nothing gets through, as when
      // Penpot refuses every thread. Stop, so a turn does not ask hundreds of times.
      if (first && i >= size * 2 && !read.size) throw new Error(lastError);
      let reply;
      try {
        reply = await ask({ part: 'comments', seqs: batch });
      } catch (e) {
        // Without the permission there is nothing to retry; any other fault costs this batch only.
        if (REFUSED.test(e?.message)) throw e;
        lastError = e?.message ?? String(e);
        failed.push(...batch);
        continue;
      }
      // Another file: the numbers are not of the list any more.
      if (reply.file?.id !== list.file?.id) {
        changed = true;
        otherId = reply.file?.id;
        return [...failed, ...seqs.slice(i)];
      }
      for (const seq of batch) {
        const comments = reply.comments[seq];
        const count = reply.totals?.[seq];
        if (Array.isArray(comments)) read.set(seq, { comments, ...(count ? { total: count } : {}) });
        else {
          if (comments?.error) lastError = comments.error;
          failed.push(seq);
        }
      }
      onProgress({ done: read.size, total });
    }
    return failed;
  }

  onProgress({ done: 0, total });
  let missed = await pass(inOrder(newest, before).map((t) => t.seq), BATCH, true);
  // Fewer than two batches and nothing read: the second pass is skipped too, and the throw below says why.
  if (missed.length && !changed && read.size) missed = await pass(missed, RETRY_BATCH);
  // Nothing at all could be read: a failed read, so that the index keeps the old texts as out of date
  // and tries again. "Read in part" would pass them for current.
  if (total && !read.size && !changed) throw new Error(lastError);
  if (missed.length) inPart = true;

  const comments = [];
  for (const { seq, resolved, where, board } of newest) {
    // A thread that could not be read keeps what the last read had of it.
    const old = before.get(seq);
    const got = read.get(seq) ?? (old && { comments: old.comments, ...(old.total ? { total: old.total } : {}), old: true });
    if (!got) continue;
    if (got.total || got.comments.some((c) => c.cut)) inPart = true;
    const place = where === 'here' ? { page: list.page.name, ...(board ? { board } : {}) } : {};
    comments.push({ seq, resolved, ...place, ...got });
  }
  // The id of another file, when one answered: the index then drops everything.
  const id = otherId ?? list.file?.id;
  return {
    ...(id ? { id } : {}),
    comments,
    ...(inPart ? { truncated: ['comments'] } : {}),
    ...(changed ? { writing: true } : {}),
  };
}
