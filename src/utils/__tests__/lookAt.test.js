// @covers SRS-15 FR-24.2 FR-24.3 FR-24.4 FR-24.5 FR-24.6 FR-24.11 R-19 (pure geometry, AC-22)
import { describe, it, expect } from 'vitest';
import {
  MAX_ZOOM, zoomQuarters, defaultMargin, grow, planView, zoomLabel, pickAncestor, contains, clampCrop, pictureSize, toPicture, pngSize,
  exportOrigin, paddingCandidates, cellX, cellY, sheetLayout, cellLabel, mainColours, pickOverlayColours, containerGaps, rowGaps, planCell, planTarget,
  OVERLAY_PALETTE, lintContext,
} from '../lookAt';
import { contrast, parseColour } from '../../plugin/colourMath';
import { pngHeader } from '../../plugin/__tests__/lookAtFixtures';
import { page as lintPage, board as lintBoard, group as lintGroup, path as lintPath } from '@/plugin/__tests__/beautyFixtures';

const box = (x, y, width, height) => ({ x, y, width, height });
const sq = (n) => box(0, 0, n, n);

describe('SRS-15 AC-22 zoom (FR-24.3)', () => {
  it('SRS-15 AC-22 a 24 px icon with 16 px margins is 16 × (896 px); a 1,440 px screen 1/2 ×; a 3,000 px object 1/4 ×', () => {
    const icon = planView({ box: sq(24), margin: 16, areaW: 1024 });
    expect(icon.crop.width).toBe(56);
    expect(icon.quarters).toBe(64);
    expect(zoomLabel(icon.scale)).toBe('16 ×');
    expect(pictureSize(icon.crop, icon.scale)).toEqual({ width: 896, height: 896 });
    const screen = planView({ box: sq(1440), areaW: 1024 });
    expect(screen.margin).toBe(200);
    expect(screen.quarters).toBe(2);
    expect(zoomLabel(screen.scale)).toBe('1/2 ×');
    expect(pictureSize(screen.crop, screen.scale).width).toBe(920);
    expect(planView({ box: sq(3000), areaW: 1024 }).quarters).toBe(1);
  });

  it('SRS-15 AC-22 never above 16 × (1 px, 2 px and 0 size objects) and never above maxSize', () => {
    for (const n of [0, 1, 2, 5]) expect(planView({ box: sq(n), margin: 0 }).scale).toBeLessThanOrEqual(MAX_ZOOM);
    for (const max of [256, 1024, 2048]) {
      for (let n = 1; n <= 4 * max; n += 37) {
        const v = planView({ box: sq(n), areaW: max });
        expect(v.crop.width * v.scale, `${n}@${max}`).toBeLessThanOrEqual(max + 1e-6);
      }
    }
  });

  it('SRS-15 AC-22 a smaller crop is never shown smaller (antitone)', () => {
    let last = Infinity;
    for (let n = 1; n < 5000; n += 13) {
      const q = zoomQuarters(1024, 16, n);
      expect(q).toBeLessThanOrEqual(last);
      last = q;
    }
  });

  it('SRS-15 AC-22 margins shrink first; an object over 4 × maxSize goes below 1/4 ×, down to 0.05', () => {
    const a = planView({ box: sq(4000), areaW: 1024 });
    expect(a).toMatchObject({ margin: 48, marginShrunk: true, quarters: 1 });
    const b = planView({ box: sq(5000), areaW: 1024 });
    expect(b).toMatchObject({ belowFloor: true, margin: 0 });
    expect(b.scale).toBeCloseTo(0.2048, 6);
    expect(planView({ box: sq(30000), areaW: 1024 }).scale).toBe(0.05);
    expect(zoomLabel(0.2048)).toBe('0.2 ×');
  });

  it('SRS-15 AC-22 default margin is 25 % clamped to 16..200; a given margin is used; zoom labels', () => {
    expect(defaultMargin(sq(10))).toBe(16);
    expect(defaultMargin(sq(400))).toBe(100);
    expect(defaultMargin(sq(2000))).toBe(200);
    expect(planView({ box: sq(100), margin: 7 }).margin).toBe(7);
    expect(['1/4', '3/4', '2.25'].map((x, i) => zoomLabel([0.25, 0.75, 2.25][i]))).toEqual(['1/4 ×', '3/4 ×', '2.25 ×']);
    expect(zoomQuarters(1024, 16, NaN)).toBe(64);
  });

  it('SRS-15 AC-22 a rectangular area (a sheet cell, 512 × 480) uses the tighter side', () => {
    const v = planView({ box: box(0, 0, 100, 400), margin: 0, areaW: 512, areaH: 480 });
    expect(v.quarters).toBe(Math.floor((4 * 480) / 400));
  });
});

describe('SRS-15 AC-22 crop and ancestor (FR-24.4)', () => {
  it('SRS-15 AC-22 the crop has equal margins on all four sides and holds the object', () => {
    for (const b of [box(10, 20, 24, 24), box(-5, 7, 300, 40), box(0, 0, 1, 1)]) {
      const c = grow(16, b);
      expect([b.x - c.x, c.x + c.width - b.x - b.width, b.y - c.y, c.y + c.height - b.y - b.height]).toEqual([16, 16, 16, 16]);
      expect(contains(c, b)).toBe(true);
    }
  });

  it('SRS-15 AC-22 clampCrop: no cut inside an ancestor that holds it; a cut on one side; on all sides', () => {
    const crop = box(100, 100, 56, 56);
    expect(clampCrop(crop, box(0, 0, 500, 500))).toEqual({ crop, cut: { left: 0, top: 0, right: 0, bottom: 0 } });
    expect(clampCrop(crop, box(116, 0, 500, 500)).cut).toEqual({ left: 16, top: 0, right: 0, bottom: 0 });
    const all = clampCrop(crop, box(116, 116, 24, 24));
    expect(all.crop).toEqual(box(116, 116, 24, 24));
    expect(all.cut).toEqual({ left: 16, top: 16, right: 16, bottom: 16 });
    expect(clampCrop(crop, box(900, 900, 5, 5)).crop).toEqual(box(900, 900, 5, 5));
  });

  it('SRS-15 AC-22 pickAncestor: the nearest that holds the crop; else the outermost that fits; a 24 px icon skips a 1,440 px screen; none fits gives -1', () => {
    const crop = box(100, 100, 56, 56);
    expect(pickAncestor([box(90, 90, 100, 100), box(0, 0, 500, 500)], crop, 1)).toBe(0);
    expect(pickAncestor([box(110, 110, 30, 30), box(120, 120, 20, 20)], crop, 1)).toBe(1);
    expect(pickAncestor([box(110, 110, 30, 36), box(0, 0, 240, 200), box(0, 0, 1440, 900)], crop, 16)).toBe(1);
    expect(pickAncestor([box(0, 0, 1440, 900)], crop, 16)).toBe(-1);
    expect(pickAncestor([], crop, 1)).toBe(-1);
  });

  it('SRS-15 AC-22 planTarget: surroundings, unit, alone, top-level, hidden and clipped decisions', () => {
    const anc = (id, type, b, extra = {}) => ({ id, name: id, type, box: b, hidden: false, clip: false, kids: 0, fill: null, ...extra });
    const shape = { id: 'i', name: 'Icon', type: 'rectangle', box: box(112, 112, 24, 24), hidden: false, ancestors: [anc('b', 'board', box(110, 110, 30, 36)), anc('c', 'board', box(100, 100, 240, 200), { clip: true, fill: '#eee' }), anc('s', 'board', box(0, 0, 1440, 900), { fill: '#fff' })] };
    const page = { name: 'Home', background: '#e8e9ea' };
    const base = { areaW: 1024, areaH: 1024, page };
    const a = planTarget(shape, { ...base, context: 'surroundings' });
    expect(a.target.id).toBe('c');
    expect(a.backdrop).toBe('#fff');
    expect(a.path).toEqual(['Home', 's', 'c', 'b']);
    expect(planTarget(shape, { ...base, context: 'unit' }).target.id).toBe('b');
    const alone = planTarget(shape, { ...base, context: 'alone' });
    expect(alone.target.id).toBe('i');
    expect(alone.backdrop).toBe('#eee');
    const top = planTarget({ ...shape, ancestors: [] }, { ...base, context: 'surroundings' });
    expect(top).toMatchObject({ fallback: 'top-level', context: 'alone', backdrop: '#e8e9ea' });
    const hid = planTarget({ ...shape, hidden: true }, { ...base, context: 'alone' });
    expect(hid).toMatchObject({ hidden: 'self', context: 'surroundings' });
    expect(hid.target.id).not.toBe('i');
    expect(planTarget({ ...shape, hidden: true, ancestors: [] }, base).error).toMatch(/hidden/);
    const wide = planTarget({ ...shape, box: box(300, 112, 100, 24) }, { ...base, context: 'alone' });
    expect(wide.clip).toMatchObject({ id: 'c', applied: false });
    expect(planTarget({ ...shape, box: box(300, 112, 100, 24) }, { ...base, context: 'surroundings', margin: 0 }).clip.applied).toBe(true);
    expect(planTarget({ ...shape, box: box(NaN, 0, 1, 1) }, base).error).toMatch(/unknown/);
  });
});

describe('SRS-15 AC-22 mapping and sheet (FR-24.5, FR-24.6)', () => {
  it('SRS-15 AC-22 toPicture maps (x - ox) * k; containment and equal gaps are kept', () => {
    expect(toPicture(100, 50, 4, box(110, 60, 5, 6))).toEqual(box(40, 40, 20, 24));
    const outer = box(0, 0, 100, 40);
    const inner = box(10, 5, 30, 20);
    for (const k of [0.25, 1, 16]) {
      expect(contains(toPicture(-3, 2, k, outer), toPicture(-3, 2, k, inner), 0)).toBe(true);
      const g1 = toPicture(-3, 2, k, box(0, 0, 10, 10)).width;
      expect(toPicture(-3, 2, k, box(20, 0, 10, 10)).x - toPicture(-3, 2, k, box(0, 0, 10, 10)).x - g1).toBeCloseTo((20 - 10) * k, 9);
    }
  });

  it('SRS-15 AC-22 sheet: cells never overlap, are 512 × 512, 16 px apart, and fit 1,568 × 1,040 for 1..6 objects', () => {
    const dims = [[512, 512], [1040, 512], [1568, 512], [1568, 1040], [1568, 1040], [1568, 1040]];
    for (let n = 1; n <= 6; n += 1) {
      const l = sheetLayout(n);
      expect([l.width, l.height]).toEqual(dims[n - 1]);
      l.cells.forEach((c, i) => {
        expect([c.width, c.height]).toEqual([512, 512]);
        expect(c.picture.y + c.picture.height).toBeLessThanOrEqual(c.label.y);
        expect(c.x + 512).toBeLessThanOrEqual(l.width);
        expect(c.y + 512).toBeLessThanOrEqual(l.height);
        l.cells.slice(i + 1).forEach((d) => expect(c.x + 512 <= d.x || d.x + 512 <= c.x || c.y + 512 <= d.y || d.y + 512 <= c.y).toBe(true));
      });
    }
    expect([cellX(1) - cellX(0), cellY(3) - cellY(0)]).toEqual([528, 528]);
    expect(cellLabel({ name: 'Buy', path: ['Home', 'Card'], scale: 16 })).toEqual(['"Buy" · 16 ×', 'Home › Card']);
    expect(cellLabel({ name: 'x'.repeat(100), path: [], scale: 1 })[0]).toHaveLength(70);
  });
});

describe('SRS-15 AC-22 export origin from the PNG (S-6, R-19)', () => {
  it('SRS-15 AC-22 pngSize reads the header, also after a structured clone; wrong signature or short data gives null', () => {
    const h = pngHeader(896, 640);
    expect(pngSize(h)).toEqual({ width: 896, height: 640 });
    expect(pngSize({ ...Object.fromEntries(Array.from(h, (v, i) => [i, v])) })).toEqual({ width: 896, height: 640 });
    const bad = pngHeader(1, 1);
    bad[0] = 0;
    expect(pngSize(bad)).toBeNull();
    expect(pngSize(new Uint8Array([137, 80, 78, 71]))).toBeNull();
    expect(pngSize(null)).toBeNull();
  });

  it('SRS-15 AC-22 an asymmetric shadow keeps its overlays through the wasm padding candidate', () => {
    const b = box(100, 100, 200, 100);
    const style = { shadows: [{ x: 0, y: 8, blur: 12, spread: 0 }] };
    const w = paddingCandidates(style).find((c) => c.name === 'wasm');
    expect(w).toMatchObject({ left: 12, right: 12, top: 4, bottom: 20 });
    expect(exportOrigin({ box: b, scale: 1, imgW: 224, imgH: 124, style })).toMatchObject({ exact: true, how: 'wasm', x: 88, y: 96 });
  });

  it('SRS-15 AC-22 a sheet cell never overflows (no 0.05 floor) and no picture is above 2,048 px', () => {
    const v = planView({ box: box(0, 0, 1440, 12000), margin: 0, areaW: 512, areaH: 480, minScale: 0 });
    expect(12000 * v.scale).toBeLessThanOrEqual(480 + 1e-9);
    expect(60000 * planView({ box: box(0, 0, 100, 60000), areaW: 1024 }).scale).toBeLessThanOrEqual(2048 + 1e-9);
    expect(cellLabel({ name: 'x', path: [], scale: null })[0]).toBe('"x" · —');
  });

  it('SRS-15 AC-22 exportOrigin: no padding; a 4 px outer stroke; a shadow; unknown extra; 1 px of slack', () => {
    const b = box(100, 100, 120, 36);
    expect(exportOrigin({ box: b, scale: 2, imgW: 240, imgH: 72, style: {} })).toMatchObject({ x: 100, y: 100, exact: true, how: 'none' });
    const stroke = { strokes: [{ width: 4, align: 'outer' }] };
    expect(exportOrigin({ box: b, scale: 1, imgW: 128, imgH: 44, style: stroke })).toMatchObject({ x: 96, y: 96, exact: true, how: 'stroke' });
    const shadow = { shadows: [{ x: 0, y: 8, blur: 12, spread: 0 }] };
    const pad = paddingCandidates(shadow).find((c) => c.name === 'exporter');
    expect(exportOrigin({ box: b, scale: 1, imgW: 120 + pad.left + pad.right, imgH: 36 + pad.top + pad.bottom, style: shadow }).exact).toBe(true);
    const guess = exportOrigin({ box: b, scale: 1, imgW: 152, imgH: 68, style: {} });
    expect(guess).toMatchObject({ exact: false, how: 'guess', x: 84, y: 84 });
    expect(exportOrigin({ box: b, scale: 1, imgW: 121, imgH: 37, style: {} }).exact).toBe(true);
    expect(exportOrigin({ box: b, scale: 1, imgW: 122, imgH: 36, style: {} }).exact).toBe(false);
  });
});

describe('SRS-15 AC-22 overlay colours (FR-24.6)', () => {
  const pixels = (spec) => {
    const out = [];
    for (const [rgb, n] of spec) for (let i = 0; i < n; i += 1) out.push(...rgb, 255);
    return new Uint8ClampedArray(out);
  };

  it('SRS-15 AC-22 mainColours: 70 % white, 25 % blue, 5 % noise gives white then blue; transparent pixels are ignored', () => {
    const noise = Array.from({ length: 5 }, (_, i) => [[(i * 53) % 256, (i * 97 + 20) % 256, (i * 31 + 7) % 256], 1]);
    const main = mainColours(pixels([[[255, 255, 255], 70], [[0, 0, 255], 25], ...noise]));
    expect(main).toEqual(['#ffffff', '#0000ff']);
    const withClear = new Uint8ClampedArray([...pixels([[[255, 0, 0], 10]]), ...new Array(4 * 100).fill(0)]);
    expect(mainColours(withClear)).toEqual(['#ff0000']);
  });

  it('SRS-15 AC-22 picks stand out from the main colours, differ, are deterministic; an empty image gives the first two of the palette', () => {
    const [a, b] = pickOverlayColours(['#ffffff', '#0000ff']);
    expect(a).not.toBe(b);
    const minContrast = (hex) => Math.min(...['#ffffff', '#0000ff'].map((m) => contrast(parseColour(hex), parseColour(m))));
    const ranked = [...OVERLAY_PALETTE].sort((x, y) => minContrast(y) - minContrast(x));
    expect(minContrast(a)).toBeCloseTo(minContrast(ranked[0]), 9);
    expect(minContrast(b)).toBeCloseTo(minContrast(ranked[1]), 9);
    for (const p of [a, b]) {
      expect(contrast(parseColour(p), parseColour('#ffffff'))).toBeGreaterThan(1.3);
      expect(contrast(parseColour(p), parseColour('#0000ff'))).toBeGreaterThan(1.3);
    }
    expect(pickOverlayColours(['#ffffff', '#0000ff'])).toEqual([a, b]);
    const [m1] = pickOverlayColours(['#ff00aa']);
    expect(m1).not.toBe('#ff00aa');
    expect(pickOverlayColours([])).toEqual(OVERLAY_PALETTE.slice(0, 2));
  });
});

describe('SRS-15 AC-22 gaps (FR-24.6)', () => {
  it('SRS-15 AC-22 containerGaps gives the four sides; rowGaps gives the gaps of the rows that hold the focus', () => {
    const g = containerGaps(box(100, 100, 120, 36), box(140, 110, 40, 16));
    expect(g.map((x) => [x.side, x.value])).toEqual([['left', 40], ['right', 40], ['top', 10], ['bottom', 10]]);
    const items = [0, 1, 2].map((i) => ({ id: `c${i}`, name: `C${i}`, box: box(i * 120, 0, 100, 50) }));
    items.push({ id: 'far', name: 'Far', box: box(0, 200, 100, 50) });
    const r = rowGaps(items, 'c1');
    expect(r.map((x) => [x.axis, x.value])).toEqual([['x', 20], ['x', 20]]);
    expect(rowGaps(items, 'far').map((x) => [x.axis, x.value])).toEqual([['y', 150]]);
    expect(rowGaps(items, 'c2').map((x) => x.axis)).toEqual(['x', 'x']);
    expect(rowGaps(items, null)).toHaveLength(3);
  });
});

describe('SRS-15 AC-22 draw plan (FR-24.4 to FR-24.6, FR-24.11)', () => {
  const anc = { id: 'btn', name: 'Button', type: 'board', box: box(100, 290, 120, 36), hidden: false, clip: false, kids: 0, fill: '#3366ff' };
  const lbl = { id: 'lbl', name: 'Buy', type: 'text', box: box(144, 300, 40, 16), hidden: false, ancestors: [anc] };
  const mk = (extra = {}, ctx = 'surroundings') => {
    const c = planTarget(lbl, { context: ctx, areaW: 1024, areaH: 1024, page: { name: 'Home', background: '#e8e9ea' }, margin: 16 });
    c.lint = {
      container: { id: 'btn', name: 'Button', box: anc.box }, content: { box: lbl.box },
      siblings: [], children: [], findingKeys: ['k1'], ...extra,
    };
    return c;
  };
  const origin = (c) => ({ x: c.target.box.x, y: c.target.box.y, exact: true, how: 'none' });
  const colours = ['#ff00aa', '#00c2ff'];

  it('SRS-15 AC-22 alone is a checkerboard with the image at its offset; surroundings a solid backdrop with the clamped crop and a note', () => {
    const c = planTarget({ ...lbl, ancestors: [] }, { context: 'alone', areaW: 1024, areaH: 1024, page: { name: 'Home', background: null }, margin: 16 });
    const p = planCell(c, { colours, origin: { x: 144, y: 300, exact: true } });
    expect(p.backdrop.kind).toBe('checker');
    expect(p.image).toEqual({ dx: 16 * p.scale, dy: 16 * p.scale });
    const s = planCell(mk(), { colours, origin: origin(mk()) });
    expect(s.backdrop).toEqual({ kind: 'solid', colour: '#e8e9ea' }); // what is behind the exported button
    expect(s.crop).toEqual(box(128, 290, 72, 36));
    expect(s.notes.join()).toMatch(/margin cut on the top, bottom \(edge of "Button"\)/);
    expect(s.image).toEqual({ dx: (100 - 128) * s.scale, dy: 0 });
  });

  it('SRS-15 AC-22 bounds, centre and gaps are drawn at their picture coordinates (a 120 × 36 button, label 4 px right of centre, 4 ×)', () => {
    const c = mk({}, 'surroundings');
    c.view = planView({ box: anc.box, margin: 0, areaW: 4 * 120, areaH: 4 * 36 });
    const p = planCell(c, { overlays: ['bounds', 'centre', 'gaps'], colours, origin: origin(c) });
    expect(p.scale).toBe(4);
    expect(p.ops.filter((o) => o.op === 'rect').map((o) => o.box)).toEqual([box(176, 40, 160, 64), box(0, 0, 480, 144)]);
    const labels = p.ops.filter((o) => o.op === 'label').map((o) => o.text);
    expect(labels).toEqual(['44', '36', '10', '10']);
    const centre = p.ops.filter((o) => o.op === 'line' && o.colour === colours[0] && (o.x1 === o.x2 || o.y1 === o.y2));
    expect(centre.some((o) => o.x1 === 4 * (164 - 100) && o.x2 === o.x1)).toBe(true); // the content's centre line (x 164)
    expect(p.overlaysDrawn).toEqual(['bounds', 'centre', 'gaps']);
  });

  it('SRS-15 AC-22 the grid is drawn only at 4 × or more', () => {
    const c = mk();
    c.view = planView({ box: lbl.box, margin: 16 });
    expect(planCell(c, { overlays: ['grid'], colours, origin: origin(c) }).ops.some((o) => o.op === 'grid')).toBe(true);
    const far = planTarget({ ...lbl, box: box(0, 0, 1000, 800), ancestors: [] }, { context: 'alone', areaW: 1024, areaH: 1024, page: {} });
    const p = planCell(far, { overlays: ['grid'], colours, origin: { x: 0, y: 0, exact: true } });
    expect(p.ops).toEqual([]);
    expect(p.notes.join()).toMatch(/grid needs 4 × or more \(now 1\/2 ×\)/);
  });

  it('SRS-15 AC-22 findings are marked with their numbers at the top left of their shapes, only for the asked keys', () => {
    const c = mk();
    const findings = [{ n: 1, key: 'k1', shapes: [{ id: 'lbl', box: lbl.box }] }, { n: 2, key: 'k2', shapes: [{ id: 'lbl', box: lbl.box }] }];
    const p = planCell(c, { overlays: ['findings'], colours, origin: origin(c), findings });
    expect(p.ops.filter((o) => o.op === 'marker').map((o) => o.n)).toEqual([1]);
    expect(planCell(c, { overlays: ['findings'], colours, origin: origin(c), findings, findingKeys: ['zzz'] }).ops).toEqual([]);
  });

  it('SRS-15 AC-22 the marks of one spot are side by side', () => {
    const c = mk();
    const findings = [1, 2, 3].map((n) => ({ n, key: 'k1', shapes: [{ id: 'lbl', box: lbl.box }] }));
    const found = planCell(c, { overlays: ['findings'], colours, origin: origin(c), findings });
    const marks = found.ops.filter((o) => o.op === 'marker');
    expect(marks.map((m) => m.y)).toEqual([marks[0].y, marks[0].y, marks[0].y]);
    expect(marks.map((m) => m.x - marks[0].x)).toEqual([0, 18, 36]);
  });

  it('SRS-15 AC-22 marks at the edge of the picture stay inside it', () => {
    const c = mk();
    const edge = planCell(c, { overlays: [], colours, origin: origin(c) }).crop;
    const findings = Array.from({ length: 6 }, (_, n) => ({ n, key: 'k1', shapes: [{ id: 'lbl', box: box(edge.x + edge.width - 0.1, edge.y + edge.height - 0.1, 2, 2) }] }));
    const p = planCell(c, { overlays: ['findings'], colours, origin: origin(c), findings });
    const marks = p.ops.filter((o) => o.op === 'marker');
    expect(marks).toHaveLength(6);
    for (const m of marks) expect([m.x >= 0, m.y >= 0, m.x <= p.width - 18, m.y <= p.height - 18]).toEqual([true, true, true, true]);
    expect(new Set(marks.map((m) => `${m.x},${m.y}`)).size).toBe(6);
  });

  it('SRS-15 AC-22 an unexplained export size turns the overlays off, even the outline, and says so', () => {
    const c = mk({}, 'unit');
    const p = planCell(c, { overlays: ['bounds', 'gaps'], colours, origin: { x: 0, y: 0, exact: false, how: 'guess' } });
    expect(p.ops).toEqual([]);
    expect(p.notes).toContain('overlays off: export bounds unknown');
  });

  it('SRS-15 AC-22 the object is outlined (dashed) in a unit picture with no overlay asked; a clip not applied dims the outside', () => {
    const c = mk({}, 'unit');
    const p = planCell(c, { colours, origin: origin(c) });
    expect(p.ops).toEqual([{ op: 'rect', box: expect.any(Object), colour: colours[0], dash: true }]);
    const d = mk();
    d.clip = { id: 'x', name: 'X', box: box(150, 295, 20, 20), applied: false };
    const q = planCell(d, { colours, origin: origin(d) });
    expect(q.dim.length).toBeGreaterThan(0);
  });
});

describe('SRS-15 L-6 measured export padding', () => {
  const box = { x: 100, y: 100, width: 120, height: 80 }
  const origin = (imgW, imgH, style) => exportOrigin({ box, scale: 1, imgW, imgH, style })

  it('SRS-15 L-6: layer blur 6 pads 24 px per side', () => {
    expect(origin(168, 128, { blur: 6 })).toMatchObject({ exact: true, x: 76, y: 76 })
  })

  it('SRS-15 L-6: a shadow without offset pads twice the exporter row', () => {
    expect(origin(256, 216, { shadows: [{ x: 0, y: 0, blur: 12, spread: 0 }] })).toMatchObject({ exact: true, x: 32, y: 32 })
  })

  it('SRS-15 L-6: a size that fits no row stays not exact', () => {
    // shadow 0/8 blur 12 as Penpot exports it: the split on the axis with an offset is not known
    expect(origin(256, 248, { shadows: [{ x: 0, y: 8, blur: 12, spread: 0 }] }).exact).toBe(false)
  })
})

describe('SRS-15 FR-24.6: the centre lines of an icon in its frame', () => {
  const tree = () => ({
    layout: 'ok',
    root: lintPage([lintBoard('Screen', 0, 0, 400, 400, [
      lintBoard('frame', 100, 100, 24, 24, [lintGroup('glyph', [lintPath('a', 104, 104, 10, 10), lintPath('b', 108, 108, 10, 10)])]),
    ])]),
  })

  it('SRS-15 FR-24.6: the frame is the container, for the frame itself and for its glyph', () => {
    for (const [id, ancestorIds] of [['frame', ['Screen']], ['glyph', ['frame', 'Screen']]]) {
      const l = lintContext(tree(), [{ id, ancestorIds }]).byId.get(id)
      expect(l.container, id).toMatchObject({ id: 'frame' })
      expect(l.content.box, id).toEqual({ x: 104, y: 104, width: 14, height: 14 })
    }
  })

  it('SRS-15 FR-19.6: a small group on a screen is no icon frame: only a board is one', () => {
    const t = { layout: 'ok', root: lintPage([lintBoard('Screen', 0, 0, 400, 400, [lintGroup('glyph', [lintPath('a', 104, 104, 10, 10), lintPath('b', 108, 108, 10, 10)])])]) }
    for (const [id, ancestorIds] of [['glyph', ['Screen']], ['a', ['glyph', 'Screen']]]) {
      expect(lintContext(t, [{ id, ancestorIds }]).byId.get(id).container, id).toBeNull()
    }
  })
})
