// SRS-20 FR-7: one picture per block of guardrail findings (check-layout, beauty-check, beauty-judge,
// the end-of-turn message). A leaf helper: previewTools and lookAtTool are imported late (import cycles).
// The picture reaches the model only: in tool results through toModelOutput, in the review as a
// transient message. The chat never shows it and nothing stores it.
import { takeGuardrailPicture, refundGuardrailPicture, markPictureSlow, isPictureSlow } from '@/stores/turnBudget';
import { findingShapeIds } from '@/utils/beautySuggestions';

export const GUARDRAIL_PICTURE_MS = 12000;
export const PICTURE_PARTS = 6;
// SRS-20 FR-7.6: kept from the limit to draw the sheet from the parts exported by then
export const PICTURE_DRAW_MS = 1500;
export const REASONS = {
  NO_IMAGES: 'the chat model does not read images',
  CAP: 'the picture limit for this message is reached',
  FAILED: 'the export failed',
  TIMEOUT: 'it took too long',
  SLOW: 'an earlier one took too long',
  NO_CALL: 'not available here',
};

const CACHE_MAX = 16;
const cache = new Map();
let readsImages = null; // set by the late import of previewTools, so toModelOutput can stay sync

/** The shape ids of the first findings listed: one part per item, unique, at most `max`. */
export function pictureParts(items, max = PICTURE_PARTS) {
  const ids = (items ?? []).map((it) => it?.fix?.shapeId ?? it?.shapes?.[0]?.id ?? findingShapeIds(it ?? {})[0] ?? it?.ids?.[0]);
  return [...new Set(ids.filter(Boolean))].slice(0, max);
}

export const clearGuardrailPictureCache = () => { cache.clear(); };

async function defaultMake(shapeIds, keys, limits) {
  const { makeLookAtPicture } = await import('@/assets/tools/lookAtTool');
  return makeLookAtPicture({ shapeIds, context: 'surroundings', overlays: ['findings'] }, { findingKeys: keys, ...limits });
}

/**
 * @returns {Promise<{ picture: object }|{ reason: string }|{}>} {} : nothing to picture (no budget, no line)
 */
export async function guardrailPictureFor({ shapeIds, keys = null, slot, toolCallId, signal, make, timeoutMs = GUARDRAIL_PICTURE_MS } = {}) {
  try {
    if (!shapeIds?.length) return {};
    const { chatModelReadsImages } = await import('@/assets/tools/previewTools');
    readsImages = chatModelReadsImages;
    if (!chatModelReadsImages()) return { reason: REASONS.NO_IMAGES };
    if (slot === 'turn' && !toolCallId) return { reason: REASONS.NO_CALL };
    if (isPictureSlow()) return { reason: REASONS.SLOW }; // FR-7.7: do not wait the whole limit again
    if (!takeGuardrailPicture(slot)) return { reason: REASONS.CAP };
    const deadline = Date.now() + timeoutMs - PICTURE_DRAW_MS;
    let timer;
    let onAbort;
    const outcome = await new Promise((resolve) => {
      timer = setTimeout(() => resolve('timeout'), timeoutMs);
      onAbort = () => resolve('failed');
      if (signal?.aborted) return resolve('failed');
      signal?.addEventListener?.('abort', onAbort);
      Promise.resolve().then(() => (make ? make({ deadline, signal }) : defaultMake(shapeIds, keys, { deadline, signal }))).then((r) => resolve(r), () => resolve('failed'));
    });
    clearTimeout(timer);
    signal?.removeEventListener?.('abort', onAbort);
    if (outcome === 'timeout' || outcome === 'failed' || !outcome?.ok || !outcome.base64) {
      refundGuardrailPicture(slot);
      const slow = outcome === 'timeout' || !!outcome?.timedOut;
      if (slow) markPictureSlow();
      return { reason: slow ? REASONS.TIMEOUT : REASONS.FAILED };
    }
    if (toolCallId) {
      cache.set(toolCallId, { data: outcome.base64, mediaType: outcome.mediaType, text: outcome.text ?? '' });
      while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
    }
    return { picture: outcome };
  } catch {
    return { reason: REASONS.FAILED };
  }
}

/** FR-7.6: the parts a picture does not hold, in one line, or ''. */
export const missingLine = (picture) => (picture?.missing?.length ? `Not in the picture (no time): ${picture.missing.map((n) => `"${n}"`).join(', ')}.` : '');

/** Adds the "No picture" line to a block's text when there is a reason, or the line about missing parts. */
export function withPictureLine(text, res) {
  const line = res?.reason ? `No picture: ${res.reason}.` : missingLine(res?.picture);
  return line ? `${text}\n${line}` : text;
}

/** AI SDK toModelOutput: the block text plus the picture, when it is cached and the model reads images. */
export function guardrailToModelOutput({ toolCallId, output }) {
  const cached = cache.get(toolCallId);
  if (!output?.success || !cached || !readsImages?.()) {
    return { type: 'json', value: output ?? { success: false, message: 'No result' } };
  }
  return {
    type: 'content',
    value: [
      { type: 'text', text: `${JSON.stringify(output)}\nA picture of the parts of the first findings follows (the numbers match the keys). If you see no image, rely on the text above.\n${cached.text}`.trim() },
      { type: 'image-data', data: cached.data, mediaType: cached.mediaType },
    ],
  };
}
