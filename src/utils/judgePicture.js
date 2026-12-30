// SRS-16 FR-4.1, D-10: the picture of a screen or a design unit for the judge.
// Pure frame helpers (no I/O) plus makeJudgePicture, which asks look-at for one picture.
// makeLookAtPicture is imported late (beautyReview.js documents the import cycle).
import { planTarget, planCell, planView, pictureSize, defaultMargin, pickOverlayColours } from './lookAt';
import { drawMarked, sampleColours, getLookAtCanvasFactory } from './lookAtCanvas';

export const PICTURE_MAX = 1568; // longest side, px
export const PICTURE_MIN = 280; // shortest side, px
// tallNarrow: phone screens reach 2.33 times their width, so a narrow board is cut only past 2.4
export const FIRST_SCREEN = Object.freeze({ tallRatio: 2, tallNarrow: 2.4, wideFrom: 768, wide: 0.625, narrow: 2.17 });
export const MARGIN_LADDER = Object.freeze([50, 100, 150, 200, 300, 400, 600, 800, 1000]);

export const fitsLimits = (p) => {
  const { width, height } = p ?? {};
  return Number.isFinite(width) && Number.isFinite(height) && Math.max(width, height) <= PICTURE_MAX && Math.min(width, height) >= PICTURE_MIN;
};

/** D-10. The box of the first screen, or null when the board is not tall enough to be cut (and never a cut as tall as the board). */
export function firstScreenCut(box) {
  if (!box || ![box.x, box.y, box.width, box.height].every(Number.isFinite) || box.width <= 0) return null;
  const wide = box.width >= FIRST_SCREEN.wideFrom;
  if (!(box.height > (wide ? FIRST_SCREEN.tallRatio : FIRST_SCREEN.tallNarrow) * box.width)) return null;
  const height = (wide ? FIRST_SCREEN.wide : FIRST_SCREEN.narrow) * box.width;
  return height < box.height ? { x: box.x, y: box.y, width: box.width, height } : null;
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
      // SRS-24 FR-3.2: where the picture's px are in the design, for the marks
      view: { crop: { ...crop }, scale: r.view.scale, box: { ...box } },
    };
  } catch (err) {
    return { ok: false, reason: 'error', message: String(err?.message ?? err) };
  }
}

/** Do two boxes agree within `t` design px on all four numbers? */
export const sameBox = (a, b, t = 1) => !!a && !!b && ['x', 'y', 'width', 'height']
  .every((k) => Number.isFinite(a[k]) && Number.isFinite(b[k]) && Math.abs(a[k] - b[k]) <= t);

/**
 * SRS-24 FR-3.2: the same picture with a numbered tag and a thin outline per mark. Never throws, never changes `pic`.
 * @returns {Promise<object>} `{ ...pic, base64, marked: true }`, or `{ ok: false, reason: 'error' | 'size' }`
 */
export async function markPicture(pic, marks, { factory = getLookAtCanvasFactory() } = {}) {
  try {
    const bytes = Uint8Array.from(atob(pic.base64), (c) => c.charCodeAt(0));
    const image = await factory.decode(bytes, 'image/png');
    // a picture of another size would put every mark in the wrong place
    if (image.width !== pic.width || image.height !== pic.height) return { ok: false, reason: 'size' };
    const colour = pickOverlayColours(sampleColours(image, factory))[0];
    const canvas = drawMarked({ image, width: pic.width, height: pic.height, marks, colour }, factory);
    return { ...pic, base64: canvas.toBase64(), marked: true };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

const fmt = (n) => Math.round(n).toLocaleString('en-US');
const size = (s) => `${fmt(s.width)} × ${fmt(s.height)} px`;

/** "first 1,440 × 900 px of 1,440 × 3,200" or "1,440 × 900 px". Design px, rounded, en-US thousands. */
export function pictureText(pic) {
  if (pic?.cut) return `first ${size(pic.shown)} of ${fmt(pic.full.width)} × ${fmt(pic.full.height)}`;
  return size(pic?.full ?? pic ?? { width: 0, height: 0 });
}
