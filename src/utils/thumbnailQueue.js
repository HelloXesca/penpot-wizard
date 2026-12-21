// SRS-21 FR-8 (D-16): the pure scheduler behind the thumbnails, both views, always on (D-17).
// Mirrors specs/quint/srs21_thumbnails.qnt. Immutable: every function returns a new state.
import { boxOf } from '@/utils/surfaceTree';

export const MAX_BATCH = 6; // Quint MAXBATCH, plugin MAX_IDS
export const THUMB_PX = 24; // FR-8.1
export const EXPORT_LONG_PX = 256; // FR-8.3, D-18
export const EXPORT_MIN_SHORT_PX = 48;
export const EXPORT_MAX_LONG_PX = 1024;
export const PREVIEW_PX = 160; // FR-8.7
export const PREVIEW_MIN_SHORT_PX = 32; // D-21
export const PREVIEW_MAX_LONG_PX = 320; // D-21
export const MIN_SCALE = 0.01;
export const MAX_SCALE = 16;

/** { epoch, status: Map<id, 'loading'|'ready'|'failed'> (absent = none), inFlight: null | { epoch, ids } } */
export function createThumbState() {
  return { epoch: 0, status: new Map(), inFlight: null };
}

/** Quint `request`. Returns { state, request }. request is null when nothing may be sent. */
export function nextRequest(state, { visibleIds, isEligible }) {
  if (state.inFlight !== null) return { state, request: null }; // G_ONE
  const ids = [];
  const seen = new Set();
  for (const id of visibleIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    if (!isEligible(id)) continue; // G_ELIG
    if (state.status.has(id)) continue; // G_ONCE
    ids.push(id);
    if (ids.length === MAX_BATCH) break; // G_BATCH
  }
  if (ids.length === 0) return { state, request: null };
  const status = new Map(state.status);
  for (const id of ids) status.set(id, 'loading');
  const request = { epoch: state.epoch, ids };
  return { state: { ...state, status, inFlight: request }, request };
}

/** Quint `reply`. Only the in-flight request (by identity) is accepted. */
export function onReply(state, { request, ok }) {
  if (state.inFlight !== request) return { state, applied: false, ready: [], failed: [] };
  if (request.epoch !== state.epoch) {
    // G_EPOCH: a reply from before a refresh frees the slot and changes nothing else.
    return { state: { ...state, inFlight: null }, applied: false, ready: [], failed: [] };
  }
  const okSet = new Set(ok);
  const status = new Map(state.status);
  const ready = [];
  const failed = [];
  for (const id of request.ids) {
    if (okSet.has(id)) {
      status.set(id, 'ready');
      ready.push(id);
    } else {
      status.set(id, 'failed');
      failed.push(id);
    }
  }
  return { state: { ...state, status, inFlight: null }, applied: true, ready, failed };
}

/** Quint `refresh`: epoch + 1, statuses emptied, the in-flight request stays until its reply. */
export function refresh(state) {
  return { ...state, epoch: state.epoch + 1, status: new Map() };
}

export const isCurrent = (state, request) => state.inFlight === request && request.epoch === state.epoch;
export const statusOf = (state, id) => state.status.get(id) ?? 'none';

/** FR-8.2, FR-8.5. entry = indexTree entry or undefined. */
export function thumbSlotKind(entry, currentPageId) {
  if (!entry || entry.kind === 'page' || entry.node?.hidden) return 'none';
  const box = boxOf(entry.node);
  if (!box || !(Math.max(box.width, box.height) > 0)) return 'none';
  if (entry.pageId !== currentPageId) return 'other-page';
  return 'eligible';
}

/** FR-8.3, D-18: longest side 256 px, raised so the shortest is at least 48 px, capped at 1024 px on the longest, then clamped. */
export function thumbScale(box) {
  const longest = Math.max(box.width, box.height);
  const shortest = Math.min(box.width, box.height);
  let scale = EXPORT_LONG_PX / longest;
  if (shortest > 0 && shortest * scale < EXPORT_MIN_SHORT_PX) scale = EXPORT_MIN_SHORT_PX / shortest;
  scale = Math.min(scale, EXPORT_MAX_LONG_PX / longest);
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/** FR-8.7, D-21: longest side 160 px; raised so the shortest is at least 32 px, capped at 320 px on the longest; aspect kept, each side at least 1. */
export function previewSize(box) {
  const longest = Math.max(box.width, box.height);
  const shortest = Math.min(box.width, box.height);
  let k = PREVIEW_PX / longest;
  if (shortest > 0 && shortest * k < PREVIEW_MIN_SHORT_PX) k = PREVIEW_MIN_SHORT_PX / shortest;
  k = Math.min(k, PREVIEW_MAX_LONG_PX / longest);
  return {
    width: Math.max(1, Math.round(box.width * k)),
    height: Math.max(1, Math.round(box.height * k)),
  };
}
