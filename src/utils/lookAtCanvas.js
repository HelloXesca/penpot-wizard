// look-at drawing (SRS-15 FR-24.4 to FR-24.6): the only look-at file that touches a canvas. Everything it draws is
// decided by planCell / sheetLayout in lookAt.js. Tests inject a fake factory (jsdom has no canvas).
import { mainColours } from './lookAt';

const SAMPLE = 32;
const HALO = '#ffffff';

/** Bytes after a structured clone may arrive as a plain object of numbers. */
export const toBytes = (data) => (data instanceof Uint8Array ? data : new Uint8Array(Object.values(data || {})));

const browserFactory = {
  async decode(bytes, mediaType = 'image/png') {
    const bmp = await createImageBitmap(new Blob([toBytes(bytes)], { type: mediaType }));
    return { width: bmp.width, height: bmp.height, source: bmp };
  },
  create(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return { width, height, ctx: canvas.getContext('2d', { willReadFrequently: true }), toBase64: () => canvas.toDataURL('image/png').split(',')[1] };
  },
};

let factory = browserFactory;
/** Tests inject a fake; null restores the browser one. */
export const setLookAtCanvasFactory = (f) => { factory = f || browserFactory; };
export const getLookAtCanvasFactory = () => factory;

/** The main colours of a decoded image, '#rrggbb' list (FR-24.6). */
export function sampleColours(image, f = factory, region = null) {
  const c = f.create(SAMPLE, SAMPLE);
  const x = region ? Math.max(0, Math.floor(region.x)) : 0;
  const y = region ? Math.max(0, Math.floor(region.y)) : 0;
  const w = region ? Math.min(image.width - x, Math.ceil(region.width)) : 0;
  const h = region ? Math.min(image.height - y, Math.ceil(region.height)) : 0;
  if (w > 0 && h > 0) c.ctx.drawImage(image.source, x, y, w, h, 0, 0, SAMPLE, SAMPLE);
  else c.ctx.drawImage(image.source, 0, 0, SAMPLE, SAMPLE);
  return mainColours(c.ctx.getImageData(0, 0, SAMPLE, SAMPLE).data);
}

const checker = (ctx, w, h) => {
  for (let y = 0; y < h; y += 8) {
    for (let x = 0; x < w; x += 8) {
      ctx.fillStyle = ((x + y) / 8) % 2 ? '#e6e6e6' : '#ffffff';
      ctx.fillRect(x, y, Math.min(8, w - x), Math.min(8, h - y));
    }
  }
};

const halo = (ctx, draw, colour) => {
  ctx.lineWidth = 3;
  ctx.strokeStyle = HALO;
  draw();
  ctx.lineWidth = 1;
  ctx.strokeStyle = colour;
  draw();
};

const text = (ctx, s, x, y, colour) => {
  ctx.font = '12px monospace';
  ctx.lineWidth = 3;
  ctx.strokeStyle = HALO;
  ctx.strokeText(s, x, y);
  ctx.fillStyle = colour;
  ctx.fillText(s, x, y);
};

/** Draws one planned cell at `at` (backdrop, image, dimmed areas, then the overlay ops). */
export function drawCell(ctx, plan, image, at = { x: 0, y: 0 }) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(at.x, at.y, plan.width, plan.height);
  ctx.clip();
  ctx.translate(at.x, at.y);
  if (plan.backdrop.kind === 'solid') {
    ctx.fillStyle = plan.backdrop.colour;
    ctx.fillRect(0, 0, plan.width, plan.height);
  } else checker(ctx, plan.width, plan.height);
  if (image && plan.image) ctx.drawImage(image.source, plan.image.dx, plan.image.dy);
  for (const d of plan.dim) {
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = plan.backdrop.kind === 'solid' ? plan.backdrop.colour : '#ffffff';
    ctx.fillRect(d.x, d.y, d.width, d.height);
    ctx.globalAlpha = 1;
  }
  for (const op of plan.ops) {
    if (op.op === 'rect') {
      ctx.setLineDash(op.dash ? [6, 4] : []);
      halo(ctx, () => ctx.strokeRect(op.box.x, op.box.y, op.box.width, op.box.height), op.colour);
      ctx.setLineDash([]);
    } else if (op.op === 'line') {
      halo(ctx, () => {
        ctx.beginPath();
        ctx.moveTo(op.x1, op.y1);
        ctx.lineTo(op.x2, op.y2);
        ctx.stroke();
      }, op.colour);
    } else if (op.op === 'label') text(ctx, op.text, op.x + 3, op.y - 3, op.colour);
    else if (op.op === 'marker') {
      ctx.fillStyle = op.colour;
      ctx.beginPath();
      ctx.arc(op.x + 8, op.y + 8, 9, 0, Math.PI * 2);
      ctx.fill();
      // a dark outline under the white digit (a white one would make a blob of it), so that 3, 5 and 6 differ
      ctx.font = 'bold 13px monospace';
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#111111';
      ctx.fillStyle = HALO;
      // centred, so that a number of two digits stays on the circle
      ctx.textAlign = 'center';
      ctx.strokeText(String(op.n), op.x + 8, op.y + 12.5);
      ctx.fillText(String(op.n), op.x + 8, op.y + 12.5);
      ctx.textAlign = 'start';
    } else if (op.op === 'grid') {
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = op.colour;
      ctx.lineWidth = 1;
      for (let x = op.offsetX; x < plan.width; x += op.step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, plan.height);
        ctx.stroke();
      }
      for (let y = op.offsetY; y < plan.height; y += op.step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(plan.width, y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
}

/** Legend lines (finding numbers and keys) under a picture. */
export function drawLegend(ctx, lines, at) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(at.x, at.y, at.width, lines.length * 16 + 8);
  lines.forEach((l, i) => {
    ctx.font = '12px monospace';
    ctx.fillStyle = '#111111';
    ctx.fillText(l, at.x + 6, at.y + 16 + i * 16);
  });
}

/** One picture, with a legend strip under it when there are legend lines. */
export function drawSingle({ plan, image, legend = [] }, f = factory) {
  const extra = legend.length ? legend.length * 16 + 8 : 0;
  const canvas = f.create(plan.width, plan.height + extra);
  drawCell(canvas.ctx, plan, image);
  if (extra) drawLegend(canvas.ctx, legend, { x: 0, y: plan.height, width: plan.width });
  return canvas;
}

/** A sheet: each cell's picture centred in its 512 x 480 area, its label below. */
export function drawSheet({ layout, cells }, f = factory) {
  const canvas = f.create(layout.width, layout.height);
  const { ctx } = canvas;
  ctx.fillStyle = '#f0f0f0';
  ctx.fillRect(0, 0, layout.width, layout.height);
  cells.forEach((c, i) => {
    const slot = layout.cells[i];
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(slot.x, slot.y, slot.width, slot.height);
    if (c.plan && c.image) {
      drawCell(ctx, c.plan, c.image, {
        x: Math.round(slot.picture.x + (slot.picture.width - c.plan.width) / 2),
        y: Math.round(slot.picture.y + (slot.picture.height - c.plan.height) / 2),
      });
    } else {
      ctx.font = '12px monospace';
      ctx.fillStyle = '#b00020';
      ctx.fillText('could not be rendered', slot.picture.x + 12, slot.picture.y + 24);
    }
    ctx.font = '12px monospace';
    ctx.fillStyle = '#111111';
    c.label.forEach((l, k) => ctx.fillText(l, slot.label.x + 6, slot.label.y + 13 + k * 14));
  });
  return canvas;
}

/**
 * SRS-24 FR-3.2: the picture of a judge request with its marks: per mark a thin outline of the part and a tag, a dark
 * square with a white border and the number. Sizes are fixed in picture px.
 */
export function drawMarked({ image, width, height, marks, colour }, f = factory) {
  const canvas = f.create(width, height);
  const { ctx } = canvas;
  ctx.drawImage(image.source, 0, 0);
  // the outlines first, so no outline runs through a tag
  for (const { outline: o } of marks) halo(ctx, () => ctx.strokeRect(o.x, o.y, o.width, o.height), colour);
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const { tag, n } of marks) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(tag.x, tag.y, tag.size, tag.size);
    ctx.fillStyle = '#111111';
    ctx.fillRect(tag.x + 1, tag.y + 1, tag.size - 2, tag.size - 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(n), tag.x + tag.size / 2, tag.y + tag.size / 2 + 1);
  }
  return canvas;
}
