// SRS-21 FR-8 (D-16, D-17, D-22): thumbnails in both views. One LOOK_AT export in flight at a time, at most 6 ids,
// each id once per tree read. The scheduling rules live in utils/thumbnailQueue.js (Quint srs21_thumbnails.qnt).
import { atom } from 'nanostores';
import { ClientQueryType } from '@/types/types';
import { $fileTree, $fileTreeView, fileTreeSend, surfaceViewOf } from './fileTreeStore';
import { indexTree } from '@/utils/fileTree';
import { boxOf } from '@/utils/surfaceTree';
import { createThumbState, isCurrent, nextRequest, onReply, refresh, statusOf, thumbScale, thumbSlotKind } from '@/utils/thumbnailQueue';
import { buildCropPlan, exportIdOf, isScreenKey, screenFrame, thumbKeys } from '@/utils/thumbnailCrop';

/** Key -> { status, url?, frame? }. Keys are layer ids and `screen:<id>` keys (D-22). Replaced, never mutated. */
export const $fileTreeThumbs = atom(new Map());

let state = createThumbState();
let visible = [];
const urls = new Map();
const frames = new Map(); // screen key -> page rectangle its image covers (FR-8.10)
let lastRequestId = $fileTree.get().requestId;
let indexMemo = new WeakMap();
let planMemo = new WeakMap();

const indexOf = (tree) => {
  let idx = indexMemo.get(tree);
  if (!idx) {
    idx = indexTree(tree);
    indexMemo.set(tree, idx);
  }
  return idx;
};

/** FR-8.9: which rows show a crop of which screen, and at which scale. Once per tree object. */
export function cropPlanOf(tree) {
  let plan = planMemo.get(tree);
  if (!plan) {
    plan = buildCropPlan(tree, surfaceViewOf(tree).tree);
    planMemo.set(tree, plan);
  }
  return plan;
}

function publish() {
  const next = new Map();
  for (const [key, status] of state.status) {
    next.set(
      key,
      status === 'ready' && urls.has(key)
        ? { status, url: urls.get(key), ...(frames.has(key) ? { frame: frames.get(key) } : {}) }
        : { status },
    );
  }
  $fileTreeThumbs.set(next);
}

const toBytes = (b) =>
  b instanceof Uint8Array ? b : new Uint8Array(Array.isArray(b) ? b : Object.values(b || {}));

async function pump() {
  const { tree, status } = $fileTree.get();
  if (!tree || status === 'loading') return; // A-43
  const index = indexOf(tree);
  const plan = $fileTreeView.get() === 'surface' ? cropPlanOf(tree) : null;
  const keys = thumbKeys(visible, {
    cropScreenOf: (id) => plan?.screenOfRow.get(id) ?? null,
    statusOf: (k) => statusOf(state, k),
  });
  const isEligible = (key) => thumbSlotKind(index.get(exportIdOf(key)), tree.currentPageId) === 'eligible';
  const next = nextRequest(state, { visibleIds: keys, isEligible });
  const request = next.request;
  if (!request) return;
  state = next.state;
  publish();
  const boxes = request.ids.map((key) => boxOf(index.get(exportIdOf(key)).node));
  const exports = request.ids.map((key, i) => ({
    id: exportIdOf(key),
    scale: isScreenKey(key) ? plan.scaleOfScreen.get(exportIdOf(key)) : thumbScale(boxes[i]),
  }));
  let res;
  try {
    res = await fileTreeSend(ClientQueryType.LOOK_AT, { step: 'export', exports, fromPanel: true });
  } catch {
    res = null;
  }
  const images = res?.success && Array.isArray(res.payload?.images) ? res.payload.images : [];
  const ok = [];
  const made = new Map();
  const madeFrames = new Map();
  if (isCurrent(state, request)) {
    // A screen and its own row can be in one batch with the same export id: match by position.
    const used = new Set();
    request.ids.forEach((key, i) => {
      const j = images.findIndex((img, at) => !used.has(at) && img?.id === exports[i].id);
      if (j < 0) return;
      used.add(j);
      const img = images[j];
      if (img.error) return;
      const bytes = img.data ? toBytes(img.data) : null;
      if (!bytes || bytes.length === 0) return;
      let frame = null;
      if (isScreenKey(key)) {
        frame = screenFrame({ box: boxes[i], scale: exports[i].scale, bytes, style: img.style });
        if (!frame) return; // FR-8.11: a size that matches no padding counts as failed
      }
      try {
        made.set(key, URL.createObjectURL(new Blob([bytes], { type: 'image/png' })));
        if (frame) madeFrames.set(key, frame);
        ok.push(key);
      } catch {
        // URL creation failed: this key is marked failed
      }
    });
  }
  const r = onReply(state, { request, ok });
  state = r.state;
  if (r.applied) {
    for (const [key, url] of made) urls.set(key, url);
    for (const [key, frame] of madeFrames) frames.set(key, frame);
  } else for (const url of made.values()) URL.revokeObjectURL(url);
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
  frames.clear();
  publish();
}

export function resetFileTreeThumbsForTests() {
  for (const url of urls.values()) URL.revokeObjectURL(url);
  urls.clear();
  frames.clear();
  state = createThumbState();
  visible = [];
  lastRequestId = $fileTree.get().requestId;
  indexMemo = new WeakMap();
  planMemo = new WeakMap();
  $fileTreeThumbs.set(new Map());
}

$fileTree.listen((s) => {
  if (s.requestId !== lastRequestId) {
    lastRequestId = s.requestId;
    dropThumbnails();
  }
  pump();
});

// D-22: switching to By surface may ask for the screen images of the rows on screen.
$fileTreeView.listen(() => pump());
