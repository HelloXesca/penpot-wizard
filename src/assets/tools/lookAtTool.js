// look-at: show the model a picture of any object, zoomed and in context, with the lint's measurements drawn on it
// (SRS-15 FR-24). Read only. The plugin only inspects, reads a tree and exports (src/plugin/lookAtHandlers.js); the
// picture, the maths and the text are made here in the panel. The PNG goes to the model only (toModelOutput); the chat
// keeps a small summary and a thumbnail, as for render-preview.
import { z } from 'zod';
import { ClientQueryType } from '@/types/types';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { addPreviewImage } from '@/stores/previewImagesStore';
import { refundTurnBudget, takeTurnBudget, TURN_LIMITS } from '@/stores/turnBudget';
import { chatModelReadsImages } from './previewTools';
import {
  OVERLAY_KINDS, cellLabel, exportOrigin, lintContext, planCell, planTarget, planView, pngSize, pickOverlayColours, sheetLayout, textPart, zoomLabel,
} from '@/utils/lookAt';
import { drawSheet, drawSingle, getLookAtCanvasFactory, sampleColours } from '@/utils/lookAtCanvas';

export const LOOK_AT_LIMIT = TURN_LIMITS.lookAts;
// SRS-20 FR-7.6: exports of a picture with a time limit that run at the same time
export const PICTURE_EXPORTS_AT_ONCE = 3;
const TIMEOUT_MS = 60_000;
const CACHE_SIZE = 16;
const MAX_SIDE = 2048;
const MAX_TEXT = 2000;
const imageCache = new Map(); // toolCallId -> { data: base64, mediaType }

function remember(id, entry) {
  imageCache.set(id, entry);
  while (imageCache.size > CACHE_SIZE) imageCache.delete(imageCache.keys().next().value);
}

/** Test hook. */
export function clearLookAtCache() {
  imageCache.clear();
}

const fail = (message, extra = {}) => ({ ok: false, message, error: message, ...extra });
const step = (payload) =>
  sendMessageToPlugin(ClientQueryType.LOOK_AT, { ...payload, keepNotice: true }, { timeoutMs: TIMEOUT_MS }).catch((err) => ({
    success: false,
    // look-at is read only: the "change may have been applied" text of the generic timeout does not apply
    message: /did not respond/.test(err.message) ? 'Penpot did not answer in time' : err.message,
  }));

const LINT_OVERLAYS = ['bounds', 'centre', 'gaps', 'findings'];

const median = (list) => [...list].sort((a, b) => a - b)[(list.length - 1) >> 1];

/**
 * SRS-20 FR-7.6: one export per message, up to PICTURE_EXPORTS_AT_ONCE at a time, started in the order of `jobs`.
 * A part starts only if a typical export (the median of those finished) would end by `deadline`, and none once
 * `signal` is aborted (the user pressed Stop). At `deadline` the parts that have arrived are the answer; with none
 * yet, the first to arrive is waited for: the caller's own limit covers it. When an export that ran next to others
 * fails, it is tried again and every export from then on runs alone; if it fails alone too, that part is broken and
 * the rest run together again, once per picture.
 * @returns {Promise<object>} the export reply; jobs without an image in it were left out for time
 */
function exportInTime(jobs, deadline, signal) {
  return new Promise((resolve) => {
    const queue = [...jobs];
    const images = [];
    const times = [];
    const failed = new Set(); // jobs that failed next to others
    let atOnce = PICTURE_EXPORTS_AT_ONCE;
    let falls = 0; // times the exports went back to one at a time
    let running = 0;
    let done = false;
    let timer = null;
    const finish = () => {
      done = true;
      clearTimeout(timer);
      resolve({ success: true, payload: { images } });
    };
    const arrived = () => images.some((im) => !im.error);
    const start = async (job) => {
      const t = Date.now();
      const shared = atOnce > 1 && jobs.length > 1;
      running += 1;
      const res = await step({ step: 'export', exports: [job] });
      running -= 1;
      if (done) return;
      const image = (res.success && res.payload?.images?.[0]) || { ...job, error: (!res.success && res.message) || 'Penpot returned no image' };
      if (image.error && shared) {
        if (atOnce > 1) falls += 1;
        atOnce = 1;
        failed.add(job);
        queue.push(job);
        queue.sort((a, b) => jobs.indexOf(a) - jobs.indexOf(b));
      } else {
        images.push(image);
        if (!image.error) times.push(Date.now() - t);
        else if (failed.has(job) && falls < 2) atOnce = PICTURE_EXPORTS_AT_ONCE;
      }
      if (Date.now() >= deadline && arrived()) finish();
      else next();
    };
    function next() {
      while (queue.length && running < atOnce) {
        const left = deadline - Date.now();
        if (signal?.aborted || left <= 0 || (times.length && median(times) > left)) break;
        start(queue.shift());
      }
      if (!running) finish();
    }
    timer = setTimeout(() => { if (arrived()) finish(); }, Math.max(0, deadline - Date.now()));
    next();
  });
}

/**
 * The picture (or, with `textOnly`, only the text) for 1 to 6 shapes. No budget and no cache: the tool wraps it, and the
 * review round (FR-21.10) calls it directly with overlays ['findings'] and `findingKeys`. With `deadline` (ms since
 * 1970) the picture holds the parts exported by then and `missing` names the others (SRS-20 FR-7.6).
 */
export async function makeLookAtPicture(input, opts = {}) {
  try {
    return await pictureOf(input, opts);
  } catch (err) {
    return fail(`Could not look at the shapes (${err.message})`);
  }
}

async function pictureOf(input, { textOnly = false, findingKeys = null, frame = null, deadline = null, signal = null } = {}) {
  const shapeIds = [...new Set(input?.shapeIds ?? [])];
  const context = input?.context ?? 'surroundings';
  const overlays = input?.overlays ?? [];
  const maxSize = input?.maxSize ?? 1024;
  const sheet = shapeIds.length > 1;
  const areaW = sheet ? 512 : maxSize;
  const areaH = sheet ? 480 : maxSize;
  if (!shapeIds.length || shapeIds.length > 6) return fail('Give 1 to 6 shape ids.');

  const inspected = await step({ step: 'inspect', shapeIds });
  if (!inspected?.success) return fail(inspected?.message || 'Could not look at the shapes');
  const { page, shapes } = inspected.payload ?? {};
  if (!Array.isArray(shapes) || !shapes.length) return fail('Could not look at the shapes (Penpot gave no shapes)');
  // SRS-16 FR-4.1: a caller may frame a single picture (the first screen of a tall board, a wider margin)
  const framed = !sheet && typeof frame === 'function' ? frame(shapes[0], { page, areaW, areaH }) : null;
  if (framed?.skip) return fail(`Not shown (${framed.skip})`, { skipped: framed.skip });
  const margin = framed && framed.margin !== undefined ? framed.margin : input?.margin;
  const cells = shapes.map((s) => planTarget(s, { context, margin, areaW, areaH, page, minScale: sheet ? 0 : undefined }));
  if (framed?.box && !cells[0].error) cells[0].view = planView({ box: framed.box, margin: 0, areaW, areaH });
  const notes = [];

  let findings = [];
  const needLint = textOnly || overlays.some((o) => LINT_OVERLAYS.includes(o));
  const treeIds = [...new Set(cells.filter((c) => !c.error && !c.hidden).map((c) => c.unitId || c.id))];
  if (needLint && treeIds.length) {
    const tree = await step({ step: 'tree', shapeIds: treeIds });
    if (tree?.success) {
      try {
        const lc = lintContext(tree.payload, cells);
        for (const c of cells) c.lint = lc.byId.get(c.id) ?? null;
        findings = lc.findings;
        if (lc.truncated) notes.push('the measurements may be incomplete (a large design was read in part)');
        if (tree.payload.layout !== 'ok') notes.push('layout was not settled: text positions may be stale');
      } catch {
        notes.push('measurements unavailable');
      }
    } else notes.push('measurements unavailable');
  }
  for (const c of cells) c.lint ??= null;

  const textArgs = { cells, findings, overlays, textOnly, findingKeys };
  if (textOnly) return { ok: true, base64: null, mediaType: null, width: 0, height: 0, text: textPart(textArgs), summary: summaryOf(cells, [], [], notes, 0, textPart(textArgs)), notes };

  const jobs = new Map();
  for (const c of cells) if (!c.error) jobs.set(`${c.target.id}@${c.view.scale}`, { id: c.target.id, scale: c.view.scale });
  const exports = [...jobs.values()];
  const exported = deadline === null ? await step({ step: 'export', exports }) : await exportInTime(exports, deadline, signal);
  if (!exported?.success) return fail(exported?.message || 'Could not export the shapes');
  const factory = getLookAtCanvasFactory();
  const images = new Map();
  for (const im of exported.payload.images) {
    const key = `${im.id}@${im.scale}`;
    const size = im.error ? null : pngSize(im.data);
    if (!size) {
      images.set(key, { error: im.error || 'Penpot returned no readable image' });
      continue;
    }
    try {
      images.set(key, { ...im, size, decoded: await factory.decode(im.data, 'image/png') });
    } catch (err) {
      images.set(key, { error: `the image could not be decoded (${err.message})` });
    }
  }

  // parts left out for time are not drawn: they are named instead
  const late = (c) => deadline !== null && !c.error && !images.has(`${c.target.id}@${c.view.scale}`);
  const missing = cells.filter(late).map((c) => c.name);
  const shown = cells.filter((c) => !late(c));
  if (missing.length && !shown.some((c) => !c.error)) return fail('Penpot took too long to export', { timedOut: true });

  const plans = [];
  const drawn = [];
  for (const c of shown) {
    const im = c.error ? null : images.get(`${c.target.id}@${c.view.scale}`);
    if (im?.error) c.error = im.error;
    if (c.error) {
      plans.push(null);
      drawn.push(null);
      continue;
    }
    const origin = exportOrigin({ box: im.box ?? c.target.box, scale: c.view.scale, imgW: im.size.width, imgH: im.size.height, style: im.style });
    // overlay colours come from what the picture shows (the crop), not the whole exported ancestor
    const probe = planCell(c, { overlays: [], origin, findings: [] });
    const region = probe.image && { x: -probe.image.dx, y: -probe.image.dy, width: probe.width, height: probe.height };
    const colours = pickOverlayColours(await sampleColours(im.decoded, factory, region));
    const plan = planCell(c, { overlays, colours, origin, findings, findingKeys });
    plans.push(plan);
    drawn.push({ plan, image: im.decoded });
  }
  if (!plans.some(Boolean)) return fail(`Penpot returned no image (${shown.map((c) => c.error).filter(Boolean).join('; ')})`);

  let canvas;
  if (!sheet) {
    const f = findings.filter((x) => shown[0].lint?.findingKeys?.includes(x.key));
    const legend = overlays.includes('findings') ? f.map((x) => `${x.n} [${x.key}] ${x.rule}: ${x.message}`.slice(0, 110)).slice(0, 8) : [];
    const fits = plans[0].height + legend.length * 16 + 8 <= MAX_SIDE;
    canvas = drawSingle({ plan: plans[0], image: drawn[0].image, legend: fits ? legend : [] }, factory);
  } else {
    canvas = drawSheet({
      layout: sheetLayout(shown.length),
      cells: shown.map((c, i) => ({ plan: plans[i], image: drawn[i]?.image, label: cellLabel({ name: c.name, path: c.path, scale: c.error ? null : c.view?.scale }) })),
    }, factory);
  }
  const base64 = canvas.toBase64();
  const text = textPart({ ...textArgs, cells: shown, plans });
  const imageBytes = Math.floor((base64.length * 3) / 4) - (base64.match(/=*$/)[0].length);
  const allNotes = [...notes, ...plans.flatMap((p) => p?.notes ?? [])];
  return {
    ok: true, base64, mediaType: 'image/png', width: canvas.width, height: canvas.height, text, notes: allNotes,
    ...(missing.length ? { missing } : {}),
    view: sheet || !plans[0] ? null : { scale: plans[0].scale, crop: plans[0].crop, box: shown[0].box },
    summary: summaryOf(shown, plans, [...new Set(plans.flatMap((p) => p?.overlaysDrawn ?? []))], allNotes, imageBytes, text, canvas),
  };
}

function summaryOf(cells, plans, overlays, notes, imageBytes, text, canvas) {
  return {
    shapes: cells.map((c) => ({
      id: c.id, name: c.name, context: c.context,
      ...(c.view ? { zoom: zoomLabel(c.view.scale) } : {}),
      ...(c.hidden ? { hidden: true } : {}), ...(c.clip ? { clipped: true } : {}), ...(c.fallback ? { fallback: c.fallback } : {}),
      ...(c.error ? { error: c.error } : {}),
    })),
    width: canvas?.width ?? 0, height: canvas?.height ?? 0, overlays, notes, imageBytes, text: text.slice(0, MAX_TEXT),
  };
}

const HINT = 'Use check-layout or beauty-check.';

export async function lookAt(input, { toolCallId } = {}) {
  const textFirst = async (message, extra = {}) => {
    const r = await makeLookAtPicture(input, { textOnly: true });
    if (!r.ok) return { success: false, message: r.message, payload: { error: r.message, hint: HINT } };
    return { success: true, message: `${message}\n${r.text}`, payload: { ...r.summary, ...extra } };
  };
  if (!chatModelReadsImages()) {
    return textFirst('The chat model cannot read images, so no picture was made. Numbers below; use check-layout or beauty-check to review.');
  }
  if (takeTurnBudget('lookAts')) {
    return textFirst(`look-at limit reached (${LOOK_AT_LIMIT} pictures per user message). No picture; numbers below.`, { limitReached: true });
  }
  const r = await makeLookAtPicture(input);
  if (!r.ok) {
    refundTurnBudget('lookAts');
    return { success: false, message: r.message, payload: { error: r.message, hint: HINT } };
  }
  const s = r.summary;
  const named = s.shapes.length === 1 ? `"${s.shapes[0].name}" at ${s.shapes[0].zoom}` : `${s.shapes.length} objects`;
  if (toolCallId) {
    remember(toolCallId, { data: r.base64, mediaType: r.mediaType });
    addPreviewImage(toolCallId, { base64: r.base64, mediaType: r.mediaType, name: named, width: r.width, height: r.height });
  }
  const over = s.overlays.length ? `, overlays: ${s.overlays.join(', ')}` : '';
  const note = s.notes.length ? ` Notes: ${s.notes.join('; ')}.` : '';
  return {
    success: true,
    message: `Picture of ${named} (${r.width}×${r.height} px)${over}. Attached for the model.${note}`,
    payload: s,
  };
}

/** AI SDK toModelOutput: the text part plus the picture, when it is cached and the model reads images. */
export function lookAtToModelOutput({ toolCallId, output }) {
  const cached = imageCache.get(toolCallId);
  if (!output?.success || !cached || !chatModelReadsImages()) {
    return { type: 'json', value: output ?? { success: false, message: 'No picture' } };
  }
  return {
    type: 'content',
    value: [
      { type: 'text', text: `${output.message}\n${output.payload?.text ?? ''}` },
      { type: 'image-data', data: cached.data, mediaType: cached.mediaType },
    ],
  };
}

export const lookAtTools = [
  {
    id: 'look-at',
    name: 'lookAt',
    description: `
      Look at any object (an icon, a label, a button, a group, a card, a component, a whole screen) or up to 6 objects side
      by side, as a picture that is zoomed so small things are big (a 24 px icon at 16 ×) and shown on what is really behind them.
      Read only. context: "surroundings" (default: the object inside its nearest ancestor), "alone" (on a checkerboard),
      "unit" (the card, button or section it belongs to, with the object outlined). overlays draw the measurements on the
      picture: "bounds", "centre" (centre lines), "gaps" (spacing numbers), "grid" (pixel grid, 4 × or more), "findings"
      (numbered beauty findings). The result also lists the same numbers as text.
      Use it for small objects and for a row of cards; use render-preview for a whole board.
      At most ${LOOK_AT_LIMIT} per user message, each picture costs about 1-2k input tokens: look once per review round, not after every shape.
      Needs a chat model that accepts images; otherwise you get the numbers only. Not available in scripts.
    `,
    inputSchema: z.object({
      shapeIds: z.array(z.string().min(1)).min(1).max(6).describe('1 to 6 shape ids on the current page; 2 or more are shown on one sheet'),
      context: z.enum(['alone', 'surroundings', 'unit']).optional().describe('Default surroundings'),
      margin: z.number().min(0).max(1000).optional().describe('Margin around the object in px (default 25% of its longest side, 16 to 200)'),
      overlays: z.array(z.enum(OVERLAY_KINDS)).max(5).optional().describe('Measurements to draw on the picture'),
      maxSize: z.number().int().min(256).max(2048).optional().describe('Longest side of the picture in px (default 1024)'),
    }),
    function: lookAt,
    toModelOutput: lookAtToModelOutput,
  },
];
