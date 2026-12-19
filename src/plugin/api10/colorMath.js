// Pure colour helpers for SRS-10 FR-4.2 (extract-design-system) and FR-11.1. No Penpot access.

/** '#RGB' or '#RRGGBB' (with or without '#') -> { r, g, b } in 0..255, or null. */
export function parseHex(value) {
  const s = String(value ?? '').trim();
  let m = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(s);
  if (m) return { r: parseInt(m[1] + m[1], 16), g: parseInt(m[2] + m[2], 16), b: parseInt(m[3] + m[3], 16) };
  m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(s);
  return m ? { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) } : null;
}

export function toHex({ r, g, b }) {
  const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return ('#' + h(r) + h(g) + h(b)).toUpperCase();
}

const lin = (c) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

/** sRGB hex -> CIE Lab (D65). */
export function hexToLab(hex) {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const r = lin(rgb.r);
  const g = lin(rgb.g);
  const b = lin(rgb.b);
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  const y = r * 0.2126 + g * 0.7152 + b * 0.0722;
  const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

/** CIEDE2000 colour difference between two Lab colours. */
export function deltaE2000(l1, l2) {
  const { L: L1, a: a1, b: b1 } = l1;
  const { L: L2, a: a2, b: b2 } = l2;
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);
  const h = (b, a) => {
    if (a === 0 && b === 0) return 0;
    const v = deg(Math.atan2(b, a));
    return v >= 0 ? v : v + 360;
  };
  const h1p = h(b1, a1p);
  const h2p = h(b2, a2p);
  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(rad(dhp / 2));
  const Lmp = (L1 + L2) / 2;
  const Cmp = (C1p + C2p) / 2;
  let hmp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) > 180) hmp = h1p + h2p < 360 ? (h1p + h2p + 360) / 2 : (h1p + h2p - 360) / 2;
    else hmp = (h1p + h2p) / 2;
  }
  const T = 1 - 0.17 * Math.cos(rad(hmp - 30)) + 0.24 * Math.cos(rad(2 * hmp)) + 0.32 * Math.cos(rad(3 * hmp + 6)) - 0.2 * Math.cos(rad(4 * hmp - 63));
  const dTheta = 30 * Math.exp(-(((hmp - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cmp ** 7 / (Cmp ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lmp - 50) ** 2) / Math.sqrt(20 + (Lmp - 50) ** 2);
  const Sc = 1 + 0.045 * Cmp;
  const Sh = 1 + 0.015 * Cmp * T;
  const Rt = -Math.sin(rad(2 * dTheta)) * Rc;
  return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh));
}

export const deltaEHex = (h1, h2) => {
  const a = hexToLab(h1);
  const b = hexToLab(h2);
  return a && b ? deltaE2000(a, b) : Infinity;
};

/**
 * Merges colours closer than `distance` (ΔE2000). Input: [{ color, uses, shapeIds }]. The most-used
 * colour of a cluster is its representative. Output sorted by uses, descending:
 * [{ color, uses, shapeIds, merged: [hex...] }].
 */
export function mergePalette(entries, distance = 2) {
  const sorted = [...entries].sort((a, b) => b.uses - a.uses || String(a.color).localeCompare(String(b.color)));
  const clusters = [];
  for (const e of sorted) {
    const target = distance > 0 ? clusters.find((c) => deltaEHex(c.color, e.color) < distance) : null;
    if (target) {
      target.uses += e.uses;
      target.shapeIds = [...new Set([...target.shapeIds, ...e.shapeIds])];
      target.merged.push(e.color);
    } else {
      clusters.push({ color: e.color, uses: e.uses, shapeIds: [...e.shapeIds], merged: [] });
    }
  }
  return clusters.sort((a, b) => b.uses - a.uses);
}

/** sRGB hex -> { h (0..360), s (0..1), l (0..1) }. */
export function hexToHsl(hex) {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s, l };
}

const HUES = [[15, 'red'], [45, 'orange'], [70, 'yellow'], [160, 'green'], [195, 'teal'], [250, 'blue'], [290, 'purple'], [335, 'pink'], [360, 'red']];

/** A proposed token-style name such as "blue.500" or "neutral.900". */
export function proposeColorName(hex) {
  const hsl = hexToHsl(hex);
  if (!hsl) return 'color';
  const family = hsl.s < 0.12 ? 'neutral' : HUES.find(([max]) => hsl.h < max)[1];
  const step = Math.min(900, Math.max(50, Math.round((1 - hsl.l) * 10) * 100 || 50));
  return `${family}.${step}`;
}

/** Unique proposed names for a palette (adds -2, -3 on clashes). */
export function proposeColorNames(hexes) {
  const used = new Map();
  return hexes.map((h) => {
    const base = proposeColorName(h);
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  });
}
