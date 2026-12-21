// SRS-21 FR-8.9 to FR-8.11 (D-22)
// A row with surface content shows a crop of its screen, so the layers on top of it are in the picture.
// Pure functions: the plan (which rows, which scale), the queue keys and the crop geometry.
import { boxOf } from '@/utils/surfaceTree';
import { indexTree } from '@/utils/fileTree';
// lookAt.js is already in the UI bundle (assets/tools, judgePicture); reuse its padding table, do not copy it.
import { exportOrigin, pngSize } from '@/utils/lookAt';
import { MAX_SCALE, MIN_SCALE, thumbScale, thumbSlotKind } from '@/utils/thumbnailQueue';

export const SCREEN_MAX_LONG_PX = 2048; // FR-8.10
export const SCREEN_KEY_PREFIX = 'screen:';
export const screenKey = (id) => SCREEN_KEY_PREFIX + id;
export const isScreenKey = (key) => typeof key === 'string' && key.startsWith(SCREEN_KEY_PREFIX);
export const exportIdOf = (key) => (isScreenKey(key) ? key.slice(SCREEN_KEY_PREFIX.length) : key);

/** FR-8.9: a container that gained surface children, or a stack row. */
export const hasSurfaceContent = (node) => !!node && (node.notGrouped === true || node.stackedCount > 0);

/** Intersection with positive width and height, else null. */
export function intersectBox(a, b) {
  if (!a || !b) return null;
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  if (!(right - x > 0) || !(bottom - y > 0)) return null;
  return { x, y, width: right - x, height: bottom - y };
}

/** The top-level board that holds id in the raw tree, or null (also null when id is that board or sits on the page). */
export function screenNodeOf(index, id) {
  let entry = index.get(id);
  while (entry && entry.level > 2) entry = index.get(entry.parentId);
  if (!entry || entry.level !== 2 || entry.kind !== 'layer' || entry.node.type !== 'board' || entry.node.id === id) return null;
  return entry.node;
}

/** FR-8.10: the largest needed scale, capped at 2048 px on the longest side, clamped. */
export function screenScale(screenBox, needed) {
  const longest = Math.max(screenBox.width, screenBox.height);
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.min(SCREEN_MAX_LONG_PX / longest, needed)));
}

/** -> { screenOfRow: Map<rowId, screenId>, scaleOfScreen: Map<screenId, number> } */
export function buildCropPlan(tree, surfaceTree) {
  const screenOfRow = new Map();
  const scaleOfScreen = new Map();
  if (!tree || !surfaceTree) return { screenOfRow, scaleOfScreen };
  const index = indexTree(tree);
  const needed = new Map();
  const boxes = new Map();
  const visit = (node) => {
    if (hasSurfaceContent(node)) {
      const entry = index.get(node.id);
      if (entry && thumbSlotKind(entry, tree.currentPageId) === 'eligible') {
        const screen = screenNodeOf(index, node.id);
        const rowBox = boxOf(entry.node);
        const screenBox = screen && boxOf(screen);
        if (
          screen &&
          thumbSlotKind(index.get(screen.id), tree.currentPageId) === 'eligible' &&
          intersectBox(rowBox, screenBox)
        ) {
          screenOfRow.set(node.id, screen.id);
          boxes.set(screen.id, screenBox);
          needed.set(screen.id, Math.max(needed.get(screen.id) ?? 0, thumbScale(rowBox)));
        }
      }
    }
    for (const child of node.children ?? []) visit(child);
  };
  for (const page of surfaceTree.pages ?? []) for (const child of page.children ?? []) visit(child);
  for (const [sid, n] of needed) scaleOfScreen.set(sid, screenScale(boxes.get(sid), n));
  return { screenOfRow, scaleOfScreen };
}

/** Queue keys for the rows on screen, in row order (duplicates allowed; nextRequest dedups). */
export function thumbKeys(visibleIds, { cropScreenOf, statusOf }) {
  const keys = [];
  for (const id of visibleIds) {
    const s = cropScreenOf(id);
    if (s == null || statusOf(screenKey(s)) === 'failed') keys.push(id);
    else keys.push(screenKey(s));
  }
  return keys;
}

/** The page rectangle the screen PNG covers, or null when its size cannot be matched (FR-8.11). */
export function screenFrame({ box, scale, bytes, style }) {
  const size = pngSize(bytes);
  if (!size) return null;
  const o = exportOrigin({ box, scale, imgW: size.width, imgH: size.height, style: style ?? {} });
  if (!o.exact) return null;
  return { x: o.x, y: o.y, width: size.width / scale, height: size.height / scale };
}

export function fitSize(box, px) {
  const k = px / Math.max(box.width, box.height);
  return { width: Math.max(1, Math.round(box.width * k)), height: Math.max(1, Math.round(box.height * k)) };
}

export const cropBox = (frame, rowBox) => intersectBox(rowBox, frame);

/** The image inside a clipping wrapper of `size`: shows `crop` (page px) of an image that covers `frame`. */
export function cropLayout(frame, crop, size) {
  const kx = size.width / crop.width;
  const ky = size.height / crop.height;
  return {
    width: size.width,
    height: size.height,
    imgWidth: frame.width * kx,
    imgHeight: frame.height * ky,
    left: -(crop.x - frame.x) * kx,
    top: -(crop.y - frame.y) * ky,
  };
}

/** What a row's slot shows. -> { key, status: 'idle'|'loading'|'ready'|'failed', url, crop: null | { frame, box } } */
export function rowThumb(thumbs, node, screenId) {
  const own = () => ({
    key: node.id,
    status: thumbs.get(node.id)?.status ?? 'idle',
    url: thumbs.get(node.id)?.url ?? null,
    crop: null,
  });
  if (screenId == null) return own();
  const key = screenKey(screenId);
  const s = thumbs.get(key);
  if (s?.status === 'failed') return own(); // FR-8.11
  if (s?.status === 'ready' && s.url && s.frame) {
    const box = cropBox(s.frame, boxOf(node));
    if (box) return { key, status: 'ready', url: s.url, crop: { frame: s.frame, box } };
    return { key, status: 'failed', url: null, crop: null };
  }
  return { key, status: s?.status === 'loading' ? 'loading' : 'idle', url: null, crop: null };
}
