// Colour maths for the beauty lint (SRS-15 FR-11.3 to FR-11.5). Pure; runs in the panel, not in plugin.js. Colours are { r, g, b }, 0..255.
import { parseHex } from './api10/colorMath';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** '#rgb', '#rrggbb', with or without '#', any case -> { r, g, b } or null. */
export function parseColour(value) {
  return typeof value === 'string' ? parseHex(value) : null;
}

export function toHex({ r, g, b }) {
  const h = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return '#' + h(r) + h(g) + h(b);
}

const lin = (c) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

/** WCAG 2 relative luminance, 0..1. */
export const luminance = ({ r, g, b }) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);

const lumPair = (a, b) => {
  const x = luminance(a);
  const y = luminance(b);
  return x >= y ? [x, y] : [y, x];
};

export function contrast(a, b) {
  const [hi, lo] = lumPair(a, b);
  return (hi + 0.05) / (lo + 0.05);
}

/** contrast >= threshold, without a division (Lean Contrast.passes). */
export function passes(threshold, a, b) {
  const [hi, lo] = lumPair(a, b);
  return hi + 0.05 >= threshold * (lo + 0.05);
}

export const isLargeText = (fontSize, fontWeight) => fontSize >= 24 || (fontWeight >= 700 && fontSize >= 18.66);
export const contrastThreshold = (fontSize, fontWeight) => (isLargeText(fontSize, fontWeight) ? 3 : 4.5);

/** Source-over in sRGB: top * alpha + bottom * (1 - alpha). */
export function blend(top, alpha, bottom) {
  const a = clamp(alpha, 0, 1);
  return {
    r: top.r * a + bottom.r * (1 - a),
    g: top.g * a + bottom.g * (1 - a),
    b: top.b * a + bottom.b * (1 - a),
  };
}

/** layers: [{ colour, alpha }], bottom first, over `base`. */
export const composite = (base, layers) => layers.reduce((acc, l) => blend(l.colour, l.alpha, acc), base);

export function rgbToHsv({ r, g, b }) {
  const R = r / 255;
  const G = g / 255;
  const B = b / 255;
  const max = Math.max(R, G, B);
  const d = max - Math.min(R, G, B);
  let h = 0;
  if (d > 0) {
    if (max === R) h = ((G - B) / d) % 6;
    else if (max === G) h = (B - R) / d + 2;
    else h = (R - G) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

export function hsvToRgb({ h, s, v }) {
  const c = v * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r, g, b] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.min(5, Math.floor(hp))];
  const m = v - c;
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

/** Angle between two hues, 0..180. */
export function hueAngle(a, b) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

const rounded = ({ r, g, b }) => ({ r: clamp(Math.round(r), 0, 255), g: clamp(Math.round(g), 0, 255), b: clamp(Math.round(b), 0, 255) });

/**
 * The colour closest in brightness to `fg` (same hue and saturation) that passes `threshold`
 * against `bg` once drawn with `alpha`. Black or white when none does.
 */
export function nearestPassingColour(fg, bg, threshold, alpha = 1) {
  const { h, s, v: v0 } = rgbToHsv(fg);
  let best = null;
  for (let i = 0; i <= 255; i += 1) {
    const c = rounded(hsvToRgb({ h, s, v: i / 255 }));
    const eff = blend(c, alpha, bg);
    if (!passes(threshold, eff, bg)) continue;
    const dist = Math.abs(i / 255 - v0);
    const ratio = contrast(eff, bg);
    if (!best || dist < best.dist - 1e-12 || (Math.abs(dist - best.dist) <= 1e-12 && ratio > best.ratio)) best = { c, dist, ratio };
  }
  if (best) return { colour: toHex(best.c), ratio: best.ratio, kind: 'same-hue' };
  const black = { r: 0, g: 0, b: 0 };
  const white = { r: 255, g: 255, b: 255 };
  const rb = contrast(blend(black, alpha, bg), bg);
  const rw = contrast(blend(white, alpha, bg), bg);
  return rb >= rw ? { colour: '#000000', ratio: rb, kind: 'black' } : { colour: '#ffffff', ratio: rw, kind: 'white' };
}
