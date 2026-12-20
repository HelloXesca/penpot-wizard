// SRS-16 FR-4.1, D-10: the picture of a screen or a design unit for the judge.
// Pure frame helpers (no I/O) plus makeJudgePicture, which asks look-at for one picture.
// makeLookAtPicture is imported late (beautyReview.js documents the import cycle).
import { planTarget, planCell, planView, pictureSize, defaultMargin } from './lookAt';

export const PICTURE_MAX = 1568; // longest side, px
export const PICTURE_MIN = 256; // shortest side, px
export const FIRST_SCREEN = Object.freeze({ tallRatio: 2, wideFrom: 768, wide: 0.625, narrow: 2.17 });
export const MARGIN_LADDER = Object.freeze([50, 100, 150, 200, 300, 400, 600, 800, 1000]);

export const fitsLimits = (p) => {
  const { width, height } = p ?? {};
  return Number.isFinite(width) && Number.isFinite(height) && Math.max(width, height) <= PICTURE_MAX && Math.min(width, height) >= PICTURE_MIN;
};

/** D-10. The box of the first screen, or null when the board is not more than twice as high as wide. */
export function firstScreenCut(box) {
  if (!box || ![box.x, box.y, box.width, box.height].every(Number.isFinite) || box.width <= 0) return null;
  if (!(box.height > FIRST_SCREEN.tallRatio * box.width)) return null;
  const ratio = box.width >= FIRST_SCREEN.wideFrom ? FIRST_SCREEN.wide : FIRST_SCREEN.narrow;
  return { x: box.x, y: box.y, width: box.width, height: ratio * box.width };
}

/** The px size look-at would give this shape with this margin (no I/O). null when it cannot be planned. */
export function plannedSize(shape, { page, areaW, areaH }, margin) {
  const cell = planTarget(shape, { context: 'surroundings', margin, areaW, areaH, page });
  if (cell.error) return null;
  const p = planCell(cell, {});
  return { width: p.width, height: p.height };
}

/** frame for a screen: the first-screen cut, else the whole board with margin 0, else the smallest ladder margin that fits. */
export function screenFrame(shape, ctx) {
  const { areaW, areaH } = ctx;
  const cut = firstScreenCut(shape?.box);
  if (cut) {
    const view = planView({ box: cut, margin: 0, areaW, areaH });
    return fitsLimits(pictureSize(view.crop, view.scale)) ? { box: cut, margin: 0 } : { skip: 'size' };
  }
  for (const margin of [0, ...MARGIN_LADDER]) {
    if (fitsLimits(plannedSize(shape, ctx, margin) ?? {})) return { margin };
  }
  return { skip: 'size' };
}

/** frame for a unit: look-at's default margin, else the smallest larger ladder margin that fits, else skip. */
export function unitFrame(shape, ctx) {
  const base = defaultMargin(shape.box);
  for (const margin of [undefined, ...MARGIN_LADDER.filter((m) => m > base)]) {
    if (fitsLimits(plannedSize(shape, ctx, margin) ?? {})) return margin === undefined ? null : { margin };
  }
  return { skip: 'size' };
}

/**
 * deps.picture default. Never throws.
 * @param {{ kind: 'screen'|'unit', shapeId: string }} a
 * @returns {Promise<object>} { ok: true, base64, format: 'png', width, height, name, cut, shown, full } or { ok: false, reason: 'size'|'error', message }
 */
export async function makeJudgePicture(a) {
  try {
    const { kind, shapeId } = a;
    const { makeLookAtPicture } = await import('@/assets/tools/lookAtTool');
    const r = await makeLookAtPicture(
      { shapeIds: [shapeId], context: 'surroundings', overlays: [], maxSize: PICTURE_MAX },
      { frame: kind === 'screen' ? screenFrame : unitFrame },
    );
    if (!r?.ok) return { ok: false, reason: r?.skipped === 'size' ? 'size' : 'error', message: r?.message ?? 'No picture' };
    if (!r.view || !fitsLimits(r)) return { ok: false, reason: 'size', message: 'The picture is outside the size limits' };
    const { crop, box } = r.view;
    return {
      ok: true, base64: r.base64, format: 'png', width: r.width, height: r.height,
      name: r.summary?.shapes?.[0]?.name ?? '',
      cut: kind === 'screen' && firstScreenCut(box) !== null,
      shown: { width: crop.width, height: crop.height },
      full: { width: box.width, height: box.height },
    };
  } catch (err) {
    return { ok: false, reason: 'error', message: String(err?.message ?? err) };
  }
}

const fmt = (n) => Math.round(n).toLocaleString('en-US');
const size = (s) => `${fmt(s.width)} × ${fmt(s.height)} px`;

/** "first 1,440 × 900 px of 1,440 × 3,200" or "1,440 × 900 px". Design px, rounded, en-US thousands. */
export function pictureText(pic) {
  if (pic?.cut) return `first ${size(pic.shown)} of ${fmt(pic.full.width)} × ${fmt(pic.full.height)}`;
  return size(pic?.full ?? pic ?? { width: 0, height: 0 });
}
