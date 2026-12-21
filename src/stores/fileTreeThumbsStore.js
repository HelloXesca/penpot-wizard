// SRS-21 FR-8 (D-16, D-17): thumbnails in both views. One LOOK_AT export in flight at a time, at most 6 ids,
// each id once per tree read. The scheduling rules live in utils/thumbnailQueue.js (Quint srs21_thumbnails.qnt).
import { atom } from 'nanostores';
import { ClientQueryType } from '@/types/types';
import { $fileTree, fileTreeSend } from './fileTreeStore';
import { indexTree } from '@/utils/fileTree';
import { boxOf } from '@/utils/surfaceTree';
import { createThumbState, isCurrent, nextRequest, onReply, refresh, thumbScale, thumbSlotKind } from '@/utils/thumbnailQueue';

/** id -> { status, url? }. Replaced, never mutated. */
export const $fileTreeThumbs = atom(new Map());

let state = createThumbState();
let visible = [];
const urls = new Map();
let lastRequestId = $fileTree.get().requestId;
let indexMemo = new WeakMap();

const indexOf = (tree) => {
  let idx = indexMemo.get(tree);
  if (!idx) {
    idx = indexTree(tree);
    indexMemo.set(tree, idx);
  }
  return idx;
};

function publish() {
  const next = new Map();
  for (const [id, status] of state.status) {
    next.set(id, status === 'ready' && urls.has(id) ? { status, url: urls.get(id) } : { status });
  }
  $fileTreeThumbs.set(next);
}

const toBytes = (b) =>
  b instanceof Uint8Array ? b : new Uint8Array(Array.isArray(b) ? b : Object.values(b || {}));

async function pump() {
  const { tree, status } = $fileTree.get();
  if (!tree || status === 'loading') return; // A-43
  const index = indexOf(tree);
  const isEligible = (id) => thumbSlotKind(index.get(id), tree.currentPageId) === 'eligible';
  const next = nextRequest(state, {
    visibleIds: visible,
    isEligible,
  });
  const request = next.request;
  if (!request) return;
  state = next.state;
  publish();
  const exports = request.ids.map((id) => ({ id, scale: thumbScale(boxOf(index.get(id).node)) }));
  let res;
  try {
    res = await fileTreeSend(ClientQueryType.LOOK_AT, { step: 'export', exports, fromPanel: true });
  } catch {
    res = null;
  }
  const images = res?.success && Array.isArray(res.payload?.images) ? res.payload.images : [];
  const ok = [];
  const made = new Map();
  if (isCurrent(state, request)) {
    for (const img of images) {
      if (!img || !request.ids.includes(img.id) || img.error || made.has(img.id)) continue;
      const bytes = img.data ? toBytes(img.data) : null;
      if (!bytes || bytes.length === 0) continue;
      try {
        made.set(img.id, URL.createObjectURL(new Blob([bytes], { type: 'image/png' })));
        ok.push(img.id);
      } catch {
        // URL creation failed: this id is marked failed
      }
    }
  }
  const r = onReply(state, { request, ok });
  state = r.state;
  if (r.applied) for (const [id, url] of made) urls.set(id, url);
  else for (const url of made.values()) URL.revokeObjectURL(url);
  publish();
  pump();
}

/** FR-8.3: ids of the rows on screen, in row order. */
export function setVisibleThumbRows(ids) {
  visible = ids;
  pump();
}

/** FR-8.4: new epoch, every object URL revoked, every status forgotten. */
export function dropThumbnails() {
  state = refresh(state);
  for (const url of urls.values()) URL.revokeObjectURL(url);
  urls.clear();
  publish();
}

export function resetFileTreeThumbsForTests() {
  for (const url of urls.values()) URL.revokeObjectURL(url);
  urls.clear();
  state = createThumbState();
  visible = [];
  lastRequestId = $fileTree.get().requestId;
  indexMemo = new WeakMap();
  $fileTreeThumbs.set(new Map());
}

$fileTree.listen((s) => {
  if (s.requestId !== lastRequestId) {
    lastRequestId = s.requestId;
    dropThumbnails();
  }
  pump();
});
