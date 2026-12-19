// Board analysis (SRS-15 FR-18): numbers about a rendered board, for the Analyse button. Panel only; nothing here goes into plugin.js.
// Plain data, no finding key: it is information, not a finding (FR-18.2).
import { contrast, luminance, parseColour, toHex } from '../plugin/colourMath';
import { chromatic, deviation, angle, hueOf } from '../plugin/beautyRules/hue';
import { ClientQueryType } from '../types/types';
import { sendMessageToPlugin } from './pluginUtils';

export const RANGES = {
  whitespace: { min: 0.25, max: 0.7 },
  balance: { max: 0.05 },
  colourfulness: { min: 10, max: 65 },
  complexity: { max: 0.12 },
  harmony: { max: 10 },
  contrast: { min: 4.5 },
};
const LABELS = { whitespace: 'Whitespace', balance: 'Balance', colourfulness: 'Colourfulness', complexity: 'Complexity', harmony: 'Colour harmony', contrast: 'Contrast' };
const round = (v, k = 1000) => Math.round(v * k) / k;
const NEAR = 28;

const rangeText = (r) =>
  r.min !== undefined && r.max !== undefined ? `${r.min} to ${r.max}` : r.max !== undefined ? `at most ${r.max}` : `at least ${r.min}`;

/** RGBA pixels -> Report. Transparent pixels are blended over `backdrop`. Large images are sampled on a grid. */
export function analyseBoard({ data, width, height }, { backdrop = '#ffffff', maxPixels = 300000 } = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!data || !Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || data.length !== width * height * 4) throw new Error('Bad image data');
  const back = parseColour(backdrop) ?? { r: 255, g: 255, b: 255 };
  const step = width * height > maxPixels ? Math.ceil(Math.sqrt((width * height) / maxPixels)) : 1;
  const cols = Math.ceil(width / step);
  const rows = Math.ceil(height / step);
  const n = cols * rows;
  const R = new Float64Array(n);
  const G = new Float64Array(n);
  const B = new Float64Array(n);
  const PX = new Float64Array(n);
  const PY = new Float64Array(n);
  let k = 0;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const o = (y * width + x) * 4;
      const a = data[o + 3] / 255;
      R[k] = data[o] * a + back.r * (1 - a);
      G[k] = data[o + 1] * a + back.g * (1 - a);
      B[k] = data[o + 2] * a + back.b * (1 - a);
      PX[k] = (x + 0.5) / width;
      PY[k] = (y + 0.5) / height;
      k += 1;
    }
  }

  const bins = new Map();
  for (let i = 0; i < n; i += 1) {
    const key = ((Math.round(R[i]) >> 4) << 8) | ((Math.round(G[i]) >> 4) << 4) | (Math.round(B[i]) >> 4);
    const b = bins.get(key) ?? { key, n: 0, r: 0, g: 0, b: 0 };
    b.n += 1;
    b.r += R[i];
    b.g += G[i];
    b.b += B[i];
    bins.set(key, b);
  }
  const all = [...bins.values()].sort((a, b) => b.n - a.n || a.key - b.key);
  const colourOf = (b) => ({ r: b.r / b.n, g: b.g / b.n, b: b.b / b.n });
  const bg = colourOf(all[0]);
  const bgHex = toHex(bg);

  let near = 0;
  let wsum = 0;
  let wx = 0;
  let wy = 0;
  const lb = luminance(bg);
  let sRg = 0;
  let sYb = 0;
  let sRg2 = 0;
  let sYb2 = 0;
  const grey = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    if (Math.hypot(R[i] - bg.r, G[i] - bg.g, B[i] - bg.b) <= NEAR) near += 1;
    const w = Math.abs(luminance({ r: R[i], g: G[i], b: B[i] }) - lb);
    wsum += w;
    wx += w * PX[i];
    wy += w * PY[i];
    const rg = R[i] - G[i];
    const yb = (R[i] + G[i]) / 2 - B[i];
    sRg += rg;
    sYb += yb;
    sRg2 += rg * rg;
    sYb2 += yb * yb;
    grey[i] = (0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i]) / 255;
  }
  const mRg = sRg / n;
  const mYb = sYb / n;
  const colourfulness = Math.sqrt(Math.max(0, sRg2 / n - mRg * mRg) + Math.max(0, sYb2 / n - mYb * mYb)) + 0.3 * Math.hypot(mRg, mYb);

  const at = (x, y) => grey[Math.min(rows - 1, Math.max(0, y)) * cols + Math.min(cols - 1, Math.max(0, x))];
  let edges = 0;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
      const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
      if (Math.hypot(gx, gy) / 4 > 0.35) edges += 1;
    }
  }

  const palette = all
    .filter((b) => b.n * 100 > n)
    .slice(0, 12)
    .map((b) => ({ color: toHex(colourOf(b)), share: round(b.n / n) }));
  const chroma = palette.map((p) => ({ ...p, hue: hueOf(parseColour(p.color)), rgb: parseColour(p.color) })).filter((p) => chromatic(p.rgb));
  let worst = 0;
  let pair = null;
  for (let i = 0; i < chroma.length; i += 1) {
    for (let j = i + 1; j < chroma.length; j += 1) {
      const dev = deviation(angle(chroma[i].hue, chroma[j].hue)).dev;
      if (dev > worst) { worst = dev; pair = [chroma[i].color, chroma[j].color]; }
    }
  }
  const bestContrast = palette.reduce((m, p) => Math.max(m, contrast(parseColour(p.color), bg)), 1);

  const report = {
    width,
    height,
    pixels: width * height,
    step,
    background: bgHex,
    whitespace: round(near / n),
    balance: { x: wsum > 0 ? round(wx / wsum - 0.5) : 0, y: wsum > 0 ? round(wy / wsum - 0.5) : 0 },
    colourfulness: round(colourfulness, 100),
    complexity: round(edges / n),
    palette,
    harmony: { hues: chroma.map((p) => p.hue).sort((a, b) => a - b), worst, pair },
    contrast: round(bestContrast, 100),
  };
  const val = { whitespace: report.whitespace, balance: Math.abs(report.balance.x), colourfulness: report.colourfulness, complexity: report.complexity, harmony: worst, contrast: report.contrast };
  report.checks = Object.keys(RANGES).map((id) => {
    const r = RANGES[id];
    const v = val[id];
    return { id, value: v, range: r, ok: (r.min === undefined || v >= r.min - 1e-9) && (r.max === undefined || v <= r.max + 1e-9) };
  });
  report.ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  return report;
}

/** Browser only: PNG bytes -> RGBA pixels. */
export async function decodePng(bytes) {
  const blob = new Blob([bytes], { type: 'image/png' });
  const bitmap = await createImageBitmap(blob);
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(bitmap.width, bitmap.height) : Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0);
  const img = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
  bitmap.close?.();
  return { data: img.data, width: img.width, height: img.height };
}

const toBytes = (b) => (b instanceof Uint8Array ? b : new Uint8Array(Array.isArray(b) ? b : Object.values(b || {})));

/** `bytes` is the payload.data of RENDER_PREVIEW (a Uint8Array, or the plain object it becomes after postMessage). */
export async function analysePng(bytes, { decode = decodePng, ...options } = {}) {
  return analyseBoard(await decode(toBytes(bytes)), options);
}

/**
 * The function the panel hands to setBoardAnalyser (FR-18.4): exports the unit and analyses it.
 * Returns { values: [{ id, label, value, range, ok }], note? }.
 */
export function createBoardAnalyser({ send = sendMessageToPlugin, decode = decodePng, backdrop } = {}) {
  return async ({ id, name, role }) => {
    if (role === 'page') throw new Error('Analyse works on boards and groups, not on the page');
    const res = await send(ClientQueryType.RENDER_PREVIEW, { shapeId: id, maxSize: 1024, fromPanel: true });
    if (!res?.success || !res.payload?.data) throw new Error(res?.payload?.error ?? res?.message ?? `Could not render "${name ?? id}"`);
    const report = await analysePng(res.payload.data, { decode, ...(backdrop ? { backdrop } : {}) });
    return {
      values: report.checks.map((c) => ({ id: c.id, label: LABELS[c.id], value: c.value, range: rangeText(c.range), ok: c.ok })),
      note: `Measured on a ${report.width} x ${report.height} px picture of "${name ?? id}".`,
    };
  };
}
