/**
 * SRS-23 step 4, package C (plan 3.2 C1): payload.part threads,comments of READ_PROJECT_ASSETS, the
 * comment threads of the open file. Read only. Every reply carries readHead() of projectAssets.js:
 * `file` and `writing`. Plugin realm (SES): no global timers, pause() between slices.
 *
 * One call of findCommentThreads returns the threads of the whole file (SRS-23 §7.3). What
 * thread.board says depends on the page it was asked from: only a board of that page is known (D-14).
 */
import { fileThreads, permissionMessage, placeOf, withLimit } from './api10/comments';
import { pause } from './lintPause';
import { readHead } from './projectAssets';

/**
 * findComments asks the backend once per thread: how many run at a time. Measured (SRS-23 §7.7): 600
 * threads in 5.0 to 5.2 s at 12, against 7.7 to 7.9 s at 6, with no refusal.
 */
export const COMMENT_READS = 12;
/** Threads in one request. */
export const BATCH = 30;
/**
 * The longest one thread may take, and all of a request: the panel waits 10 s for the reply
 * (source.js), and one hung thread must not cost the others.
 */
export const THREAD_MS = 3000;
export const BATCH_MS = 8000;
export const MAX_COMMENTS = 200;
export const MAX_TEXT = 4000;
const SLICE_MS = 8;

const ok = (payload) => ({ success: true, message: 'Project comments read', payload });
const errText = (e) => (e instanceof Error ? e.message : String(e));
const failed = (e) => ({ success: false, message: permissionMessage(e) ?? errText(e) });

/** The thread objects of the last list, for the comment requests that follow it. */
let kept = new Map();

async function listThreads(pp, head, now) {
  const page = pp?.currentPage;
  if (!page) throw new Error('no page to read the comments from');
  const at = { id: String(page.id), name: String(page.name ?? '') };
  const found = await fileThreads({ page, showResolved: true, onlyYours: false, strict: true });
  kept = new Map();
  const threads = [];
  let sliceStart = now();
  for (const thread of found) {
    if (now() - sliceStart >= SLICE_MS) {
      await pause();
      sliceStart = now();
    }
    const seq = thread.seqNumber;
    if (typeof seq !== 'number') throw new Error('a comment thread could not be read');
    kept.set(seq, thread);
    const { where, board } = placeOf(thread);
    threads.push({ seq, resolved: !!thread.resolved, where, ...(where === 'here' && board?.name ? { board: String(board.name) } : {}) });
  }
  return ok({ ...head, threads, page: at });
}

const commentOf = (c) => {
  const text = String(c.content ?? '');
  const author = String(c.user?.name ?? '');
  return text.length > MAX_TEXT ? { author, text: text.slice(0, MAX_TEXT), cut: text.length } : { author, text };
};

const timeOf = (c) => new Date(c.date).getTime() || 0;

/** Over the cap: the first comment, which says what the thread is about, and the newest ones. */
function kept200(list) {
  if (list.length <= MAX_COMMENTS) return list;
  const [first, ...rest] = [...list].sort((a, b) => timeOf(a) - timeOf(b));
  return [first, ...rest.slice(1 - MAX_COMMENTS)];
}

async function readComments(head, seqs, now) {
  const comments = {};
  const totals = {};
  const end = now() + BATCH_MS;
  let next = 0;
  let refused = null;
  const worker = async () => {
    while (next < seqs.length && !refused) {
      const seq = seqs[next];
      next += 1;
      try {
        const thread = kept.get(seq);
        if (!thread) throw new Error('the thread is not in the last list');
        const left = end - now();
        if (left <= 0) throw new Error('not read in time');
        const read = await withLimit(thread.findComments(), Math.min(THREAD_MS, left));
        const list = Array.from(read ?? []);
        // A thread has at least one comment: none means it was removed or not given.
        if (!list.length) throw new Error('Penpot returned no comments');
        if (list.length > MAX_COMMENTS) totals[seq] = list.length;
        comments[seq] = kept200(list).map(commentOf);
      } catch (e) {
        if (permissionMessage(e)) refused = e;
        comments[seq] = { error: errText(e) };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(COMMENT_READS, seqs.length) }, worker));
  return refused ? failed(refused) : ok({ ...head, comments, totals });
}

export async function handleCommentsRead(payload, pp = globalThis.penpot, now = Date.now) {
  const head = readHead(pp);
  if (payload?.part === 'comments') return readComments(head, Array.from(payload.seqs ?? []).slice(0, BATCH), now);
  try {
    return await listThreads(pp, head, now);
  } catch (e) {
    return failed(e);
  }
}
