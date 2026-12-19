// SRS-15 AC-22 model test: ties src/utils/lookAt.js to specs/lean/srs15/Srs15/View.lean.
// @covers SRS-15 FR-24.3 FR-24.4 FR-24.5 FR-24.6
// Seeded random inputs (SEED 0x24A7, 2,000 cases per theorem). Bounded random testing, evidence, not proof;
// the proofs are the Lean theorems (npm run test:formal:srs15). Not modelled: what the export draws, ancestor choice,
// colours, labels, output, limits (unit and tool tests, S-6, V-12).
import { describe, it, expect } from 'vitest';
import { zoomQuarters, grow, planView, toPicture, cellX, cellY, contains } from '../lookAt';
import { rng } from '../../plugin/__tests__/beautyFixtures';

const SEED = 0x24a7;
const CASES = 2000;
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));

// Lean View.zoom, written from the definition.
const leanZoom = (maxPx, maxZoom, longest) => Math.min(4 * maxZoom, Math.max(1, Math.floor((4 * maxPx) / longest)));

describe('SRS-15 AC-22 model: View.lean zoom', () => {
  it('SRS-15 AC-22 model: zoom equals the Lean definition; zoom_pos, zoom_le_max', () => {
    const r = rng(SEED);
    for (let i = 0; i < CASES; i += 1) {
      const maxPx = int(r, 256, 2048);
      const maxZoom = int(r, 1, 16);
      const longest = int(r, 1, 10000);
      const z = zoomQuarters(maxPx, maxZoom, longest);
      expect(z).toBe(leanZoom(maxPx, maxZoom, longest));
      expect(z).toBeGreaterThanOrEqual(1);
      expect(z).toBeLessThanOrEqual(4 * maxZoom);
    }
  });

  it('SRS-15 AC-22 model: zoom_fits, the picture never exceeds maxPx when longest <= 4 * maxPx', () => {
    const r = rng(SEED + 1);
    for (let i = 0; i < CASES; i += 1) {
      const maxPx = int(r, 256, 2048);
      const maxZoom = int(r, 1, 16);
      const longest = int(r, 1, 4 * maxPx);
      expect(zoomQuarters(maxPx, maxZoom, longest) * longest).toBeLessThanOrEqual(4 * maxPx);
    }
  });

  it('SRS-15 AC-22 model: zoom_antitone, a smaller object is never shown smaller', () => {
    const r = rng(SEED + 2);
    for (let i = 0; i < CASES; i += 1) {
      const maxPx = int(r, 256, 2048);
      const maxZoom = int(r, 1, 16);
      const a = int(r, 1, 10000);
      const b = a + int(r, 0, 10000);
      expect(zoomQuarters(maxPx, maxZoom, b)).toBeLessThanOrEqual(zoomQuarters(maxPx, maxZoom, a));
    }
  });

  it('SRS-15 AC-22 model: the three Lean examples (64, 2, 1 quarters)', () => {
    expect([zoomQuarters(1024, 16, 24), zoomQuarters(1024, 16, 1440), zoomQuarters(1024, 16, 3000)]).toEqual([64, 2, 1]);
  });

  it('SRS-15 AC-22 model: planView on a square area is View.zoom of the crop (longest + 2m), and the picture fits', () => {
    const r = rng(SEED + 3);
    for (let i = 0; i < CASES; i += 1) {
      const maxPx = int(r, 256, 2048);
      const w = int(r, 1, 3 * maxPx);
      const h = int(r, 1, 3 * maxPx);
      const margin = int(r, 0, 300);
      const v = planView({ box: { x: 0, y: 0, width: w, height: h }, margin, areaW: maxPx });
      expect(v.belowFloor).toBe(false);
      const longest = Math.max(w, h) + 2 * v.margin;
      expect(v.quarters).toBe(leanZoom(maxPx, 16, longest));
      expect(longest * v.scale).toBeLessThanOrEqual(maxPx + 1e-6);
    }
  });
});

describe('SRS-15 AC-22 model: View.lean crop and overlay', () => {
  it('SRS-15 AC-22 model: object_in_crop and crop_margin_equal', () => {
    const r = rng(SEED + 4);
    for (let i = 0; i < CASES; i += 1) {
      const b = { x: int(r, -500, 500), y: int(r, -500, 500), width: int(r, 0, 800), height: int(r, 0, 800) };
      const m = int(r, 0, 200);
      const c = grow(m, b);
      expect(contains(c, b, 0)).toBe(true);
      expect([b.x - c.x, c.x + c.width - (b.x + b.width), b.y - c.y, c.y + c.height - (b.y + b.height)]).toEqual([m, m, m, m]);
      const v = planView({ box: { ...b, width: Math.max(b.width, 1), height: Math.max(b.height, 1) }, margin: m, areaW: 4096, areaH: 4096 });
      expect(contains(v.crop, { ...b, width: Math.max(b.width, 1), height: Math.max(b.height, 1) }, 0)).toBe(true);
    }
  });

  it('SRS-15 AC-22 model: overlay_faithful and gap_scaled, with integer boxes and integer k', () => {
    const r = rng(SEED + 5);
    let inside = 0;
    for (let i = 0; i < CASES; i += 1) {
      const mk = () => ({ x: int(r, -50, 50), y: int(r, -50, 50), width: int(r, 0, 60), height: int(r, 0, 60) });
      const a = mk();
      const b = r() < 0.5 ? mk() : { x: a.x - int(r, 0, 5), y: a.y - int(r, 0, 5), width: a.width + int(r, 0, 12), height: a.height + int(r, 0, 12) };
      const ox = int(r, -100, 100);
      const oy = int(r, -100, 100);
      const k = int(r, 1, 64);
      const design = contains(b, a, 0);
      if (design) inside += 1;
      expect(contains(toPicture(ox, oy, k, b), toPicture(ox, oy, k, a), 0)).toBe(design);
      const l = int(r, -40, 40);
      const rr = int(r, -40, 40);
      expect(l * k === rr * k).toBe(l === rr);
    }
    expect(inside).toBeGreaterThan(200);
  });

  it('SRS-15 AC-22 model: cells_disjoint and sheet_fits for all pairs of cells 0..5', () => {
    for (let i = 0; i < 6; i += 1) {
      expect(cellX(i) + 512).toBeLessThanOrEqual(1568);
      expect(cellY(i) + 512).toBeLessThanOrEqual(1040);
      for (let j = 0; j < 6; j += 1) {
        if (i === j) continue;
        expect(cellX(i) + 512 <= cellX(j) || cellX(j) + 512 <= cellX(i) || cellY(i) + 512 <= cellY(j) || cellY(j) + 512 <= cellY(i)).toBe(true);
      }
    }
  });
});
