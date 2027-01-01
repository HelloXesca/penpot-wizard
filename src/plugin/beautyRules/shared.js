// Shared helpers of the beauty rules (SRS-15 D-3, FR-1.4, FR-9). Pure.
import { safeName } from '../../utils/selectionContext';

export const TOLERANCES = Object.freeze({
  eps: 0.05,
  skip: Object.freeze({ minOpacity: 0.01, minSize: 2 }),
  b1: Object.freeze({ hFrac: 0.02, vFrac: 0.04, minPx: 1, bandSignal: 3, bandPlain: 1.5, maxHeight: 80, maxWidth: 480, iconMax: 32, iconFrac: 0.06 }),
  b2: Object.freeze({ near: 2, maxChildren: 200 }),
  b3: Object.freeze({ minTol: 4, frac: 0.25, minCount: 3, maxChildren: 200 }),
  b4: Object.freeze({ normal: 4.5, large: 3, largePx: 24, largeBoldPx: 18.66, boldWeight: 700, maxTexts: 300 }),
  b5: Object.freeze({ step: 1.15, spread: 0.08, minCpl: 30, maxCpl: 90, maxSize: 20, minLh: 1.2, maxLh: 2, minChars: 60 }),
  b6: Object.freeze({ attach: 1, clear: 2, minParts: 2 }),
  b7: Object.freeze({ x: 0.05, yMin: 0.42, yMax: 0.55, maxAspect: 2, minAspectY: 0.5, image: 0.5, minShapes: 2 }),
  b8: Object.freeze({ tol: 10, minShare: 0.05, minSat: 0.25, minValue: 0.2, textInk: 0.25 }),
  b9: Object.freeze({ near: 1, colour: 6, grid: 4, limits: Object.freeze({ colours: 6, radii: 3, sizes: 6, paddings: 6 }), bigFactor: 2, maxColours: 48 }),
  b10: Object.freeze({ group: 1.5, min: 4, score: 0.5, thirds: 0.08, centre: 0.04, minShare: 0.05, maxShare: 0.4 }),
  b11: Object.freeze({ near: 2, size: 0.2 }),
  // SRS-17 D-3
  q1: Object.freeze({ near: 2, anchor: 0.25, background: 0.9, centreFrac: 0.02, centreMin: 1, maxParts: 200 }),
  q2: Object.freeze({ lo: 8, loControl: 4 }),
  q3: Object.freeze({ factor: 2, slack: 8, image: 0.5, equalHeight: 2 }),
  q4: Object.freeze({ near: 1, limits: Object.freeze({ screen: 4, section: 4, card: 3 }), grid: 4, scale: 8, minParts: 3 }),
  q5: Object.freeze({ lo: 8, loControl: 4, maxChildren: 200, levels: 3 }),
  q6: Object.freeze({ maxTexts: 300 }),
  q7: Object.freeze({ size: 2, missing: 2 }),
  q8: Object.freeze({ near: 2 }),
  q9: Object.freeze({ warn: 24, hint: 44, textWarn: 10, textHint: 12, mobile: 480 }),
  q10: Object.freeze({ zone: 2, slackMin: 2, slackFrac: 0.25 }),
  // SRS-28 D-4
  q11: Object.freeze({ colour: 2, hair: 0.5, near: 1, minSize: 80, bandMin: 24, gap: 16, maxGap: 64, peerRatio: 2, strokeMin: 0.1, maxCards: 200, maxChildren: 200, maxRuns: 32 }),
  q12: Object.freeze({ pad: 16, padControl: 8, maxPad: 32, controlHeight: 80, maxTexts: 300, maxChildren: 200 }),
  // SRS-26 FR-1.2: how far the opacity of a paint may be from the asset's
  r1: Object.freeze({ opacity: 0.01 }),
  // SRS-26 FR-1.5, FR-1.2: the px of a strong match and the most layers of a part; the parts of one size and set
  r3: Object.freeze({ size: 1, layers: 60 }),
  r4: Object.freeze({ size: 1, count: 3 }),
  r5: Object.freeze({ notes: 200 }),
  r6: Object.freeze({ value: 0.001 }),
  r2: Object.freeze({ size: 2 }),
});

/** Per-rule shallow merge of `overrides` over TOLERANCES; the result is frozen. */
export function mergeTolerances(overrides) {
  const out = {};
  for (const [k, v] of Object.entries(TOLERANCES)) {
    const o = overrides?.[k];
    out[k] = typeof v === 'object' ? Object.freeze({ ...v, ...(o && typeof o === 'object' ? o : {}) }) : (typeof o === 'number' ? o : v);
  }
  return Object.freeze(out);
}

export const GUARD = 1e-9;
export const same = (a, b, eps) => Math.abs(a - b) <= eps + GUARD;
export const differs = (a, b, eps) => !same(a, b, eps);

const rnd = (v, k) => {
  const r = Math.round(v * k) / k;
  return Object.is(r, -0) ? 0 : r;
};
export const r0 = (v) => rnd(v, 1);
export const r1 = (v) => rnd(v, 10);
export const r2 = (v) => rnd(v, 100);
export const fmt = (v) => String(r1(v));

export function boxOf(n) {
  const w = Math.max(0, n.width);
  const h = Math.max(0, n.height);
  return { x0: n.x, y0: n.y, x1: n.x + w, y1: n.y + h, w, h };
}

export function union(boxes) {
  if (!boxes.length) return { x0: 0, y0: 0, x1: 0, y1: 0, w: 0, h: 0 };
  const x0 = Math.min(...boxes.map((b) => b.x0));
  const y0 = Math.min(...boxes.map((b) => b.y0));
  const x1 = Math.max(...boxes.map((b) => b.x1));
  const y1 = Math.max(...boxes.map((b) => b.y1));
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

export const containsBox = (outer, inner, eps) =>
  outer.x0 <= inner.x0 + eps + GUARD && outer.y0 <= inner.y0 + eps + GUARD && outer.x1 >= inner.x1 - eps - GUARD && outer.y1 >= inner.y1 - eps - GUARD;

export const containsPoint = (b, px, py) => px >= b.x0 && px <= b.x1 && py >= b.y0 && py <= b.y1;
export const overlap1d = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);

export const cleanName = (node) => safeName(node.name) || `Unnamed ${node.type || 'object'}`;

export function labelOf(node) {
  if (node.type === 'text' && node.characters) {
    const s = safeName(node.characters);
    if (s) return s + (node.charCount > 40 ? '…' : '');
  }
  return cleanName(node);
}

export function listNames(names) {
  const q = names.slice(0, 3).map((n) => `"${n}"`);
  const rest = names.length - q.length;
  if (rest > 0) return `${q.join(', ')} and ${rest} more`;
  return q.length > 1 ? `${q.slice(0, -1).join(', ')} and ${q[q.length - 1]}` : q[0] ?? '';
}

/** FR-7.2: identity of a finding. The same shapes with the same rounded numbers keep the same key. */
export function findingKey({ rule, variant, shapeIds, lengths = [], ratios = [], hues = [] }) {
  const s = [
    rule,
    variant,
    [...shapeIds].sort().join(','),
    'L:' + lengths.map((v) => r0(v)).join(','),
    'R:' + ratios.map((v) => rnd(v, 10)).join(','),
    'H:' + hues.map((v) => (((Math.round(v / 5) * 5) % 360) + 360) % 360).join(','),
  ].join('|');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return 'k' + (h >>> 0).toString(36);
}

/** Most common value after clustering values that are `same`; ties: nearest the mean, then the smaller. */
export function mode(values, eps) {
  const sorted = [...values].sort((a, b) => a - b);
  const clusters = [];
  for (const v of sorted) {
    const c = clusters[clusters.length - 1];
    if (c && same(v, c[c.length - 1], eps)) c.push(v);
    else clusters.push([v]);
  }
  const mean = sorted.reduce((a, b) => a + b, 0) / (sorted.length || 1);
  let best = null;
  for (const c of clusters) {
    const d = Math.abs(c[0] - mean);
    if (!best || c.length > best.c.length || (c.length === best.c.length && d < best.d - GUARD)) best = { c, d };
  }
  return best ? best.c[0] : 0;
}

/** Direction word of a move: dx or dy, in the words of a fix. */
export const moveWord = (dx, dy) => (dx ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down');

const hasIconAbove = (info) => {
  for (let u = info.unit; u; u = u.parent) if (u.role === 'icon') return true;
  return false;
};

/**
 * Parents whose children B-2 and B-3 compare (FR-3, FR-4, FR-19.7, FR-19.8): in scope, or a chain
 * node with an in-scope child; not inside an icon; children read. Counts a parent with too many
 * children once, whichever rule asks first.
 */
export function siblingGroups(ctx) {
  const hit = ctx.cache.get('siblingGroups');
  if (hit) return hit;
  const out = [];
  for (const p of ctx.index.order) {
    const n = p.node;
    if (!(p.inScope || (n.scope === 'chain' && p.children.some((c) => c.inScope)))) continue;
    if (n.cut === 'cap' || n.cut === 'time' || n.cut === 'depth' || hasIconAbove(p)) continue;
    const cands = p.children.filter((c) => !c.managed && !c.rotated);
    if (cands.length < 2) continue;
    if (cands.length > ctx.tol.b2.maxChildren) {
      ctx.skip('tooManyChildren');
      continue;
    }
    out.push({ parent: p, cands });
  }
  ctx.cache.set('siblingGroups', out);
  return out;
}

// ---------------------------------------------------------------- what lies on what (SRS-17 FR-2.1, SRS-34 FR-9.4)

const areaOf = (b) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);

/**
 * `b` lies on the surface `s`: it is not larger, and its centre or most of its area is on it. So a badge over a corner
 * and letters wider than their tile belong to it. Boxes are { x0, y0, x1, y1 }.
 */
export function liesOn(s, b) {
  const area = areaOf(b);
  if (area > areaOf(s)) return false;
  const x = (b.x0 + b.x1) / 2;
  const y = (b.y0 + b.y1) / 2;
  if (x >= s.x0 - 0.5 && x <= s.x1 + 0.5 && y >= s.y0 - 0.5 && y <= s.y1 + 0.5) return true;
  return 2 * areaOf({ x0: Math.max(s.x0, b.x0), y0: Math.max(s.y0, b.y0), x1: Math.min(s.x1, b.x1), y1: Math.min(s.y1, b.y1) }) > area;
}

/** A floating button: round, of button size, in the lower right corner of a far larger surface. It is not part of it. */
export function floats(node, b, s) {
  const [w, h] = [b.x1 - b.x0, b.y1 - b.y0];
  if (node.type === 'text' || Math.min(w, h) < 40 || Math.max(w, h) > 96 || areaOf(s) < 10 * areaOf(b)) return false;
  if (node.type !== 'ellipse' && !((node.borderRadius ?? 0) >= h / 2 - 0.5)) return false;
  const [right, bottom] = [s.x1 - b.x1, s.y1 - b.y1];
  return right >= 0 && right <= 32 && bottom >= 0 && bottom <= 32;
}

/** Two opposite insets that put a shape in the middle; `loose` also takes a roughly middle one. */
export const centred = (a, b, loose) => Math.abs(a - b) <= 2 || (loose && a >= 0 && b >= 0 && Math.abs(a - b) <= Math.max(4, Math.min(8, 0.25 * (a + b))));

/**
 * What a shape holds to on one axis of its surface, from its insets `a` (left or top) and `b`: 'a', 'b', 'centre', or
 * 'stretch' when a `plain` shape covers most of the surface's `size`, so that it holds both sides.
 */
export function anchorOf(a, b, size, loose, plain = false) {
  if (plain && a >= -0.5 && b >= -0.5 && a + b <= 0.5 * size) return 'stretch';
  if (centred(a, b, loose)) return 'centre';
  return a <= b ? 'a' : 'b';
}
