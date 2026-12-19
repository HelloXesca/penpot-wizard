// Hue maths of B-8 (SRS-15 FR-15.2) and the board analysis (FR-18). Pure. Hues are whole degrees, 0..359 (Lean Hue).
import { rgbToHsv } from '../colourMath';

export const hueOf = (rgb) => Math.round(rgbToHsv(rgb).h) % 360;

/** Angle between two hues, 0..180 (Hue.angle). */
export const angle = (a, b) => {
  const d = (((a - b) % 360) + 360) % 360;
  return Math.min(d, 360 - d);
};

export const TEMPLATES = [[30, 'analogous'], [120, 'triadic'], [150, 'split-complementary'], [180, 'complementary']];

/** Distance in degrees from the nearest template (Hue.deviation), with that template and its angle. */
export function deviation(d) {
  if (d <= 30) return { dev: 0, template: 'analogous', target: d };
  let best = { dev: d - 30, template: 'analogous', target: 30 };
  for (const [t, name] of TEMPLATES.slice(1)) {
    const dev = Math.abs(d - t);
    if (dev < best.dev) best = { dev, template: name, target: t };
  }
  return best;
}

export const clash = (tol, a, b) => deviation(angle(a, b)).dev > tol;

export const chromatic = (rgb, minSat = 0.25, minValue = 0.2) => {
  const { s, v } = rgbToHsv(rgb);
  return s >= minSat && v >= minValue;
};
