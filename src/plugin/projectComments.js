/**
 * SRS-23 step 4, package C (plan 3.2 C1): payload.part threads,comments of READ_PROJECT_ASSETS, the
 * comment threads of the open file. Read only. Every reply carries readHead() of projectAssets.js:
 * `file` and `writing`. Plugin realm (SES): no global timers, pause() between slices.
 *
 * One call of findCommentThreads returns the threads of the whole file (SRS-23 §7.3). What
 * thread.board says depends on the page it was asked from: only a board of that page is known (D-14).
 */
import { fileThreads, permissionMessage, placeOf } from './api10/comments';
import { pause } from './lintPause';
import { readHead } from './projectAssets';

/** findComments asks the backend once per thread: how many run at a time. To be set from a measurement. */
export const COMMENT_READS = 6;
/** Threads in one request. */
export const BATCH = 30;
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
  const found = await fileThreads({ page, showResolved: true, onlyYours: false });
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

async function readComments(head, seqs) {
  const comments = {};
  const more = [];
  let next = 0;
  let refused = null;
  const worker = async () => {
    while (next < seqs.length && !refused) {
      const seq = seqs[next];
      next += 1;
      try {
        const thread = kept.get(seq);
        if (!thread) throw new Error('the thread is not in the last list');
        const read = await thread.findComments();
        const list = Array.from(read ?? []);
        // A thread has at least one comment: none means it was removed or not given.
        if (!list.length) throw new Error('Penpot returned no comments');
        if (list.length > MAX_COMMENTS) more.push(seq);
        comments[seq] = list.slice(0, MAX_COMMENTS).map(commentOf);
      } catch (e) {
        if (permissionMessage(e)) refused = e;
        comments[seq] = { error: errText(e) };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(COMMENT_READS, seqs.length) }, worker));
  return refused ? failed(refused) : ok({ ...head, comments, more });
}

export async function handleCommentsRead(payload, pp = globalThis.penpot, now = Date.now) {
  const head = readHead(pp);
  if (payload?.part === 'comments') return readComments(head, Array.from(payload.seqs ?? []).slice(0, BATCH));
  try {
    return await listThreads(pp, head, now);
  } catch (e) {
    return failed(e);
  }
}
