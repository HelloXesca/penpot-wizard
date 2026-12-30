// @covers SRS-16 AC-4
// SRS-16 FR-4.1, D-10: the picture of a screen or a unit for the judge. The first part is pure (frames
// from hand-made inspected shapes); the second runs the real makeLookAtPicture on a fake Penpot and a
// fake canvas (the pattern of src/assets/__tests__/lookAtTool.test.js).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const send = vi.fn();
vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: (...a) => send(...a) }));
vi.mock('@/stores/settingsStore', async (importOriginal) => {
  const { atom } = await import('nanostores');
  return { ...(await importOriginal()), $availableModels: atom([]), getLevelModelId: () => 'm' };
});

import { handleLookAt } from '@/plugin/lookAtHandlers';
import { makeLookAtPicture } from '@/assets/tools/lookAtTool';
import { setLookAtCanvasFactory } from '@/utils/lookAtCanvas';
import { scene, fakeCanvasFactory } from '@/plugin/__tests__/lookAtFixtures';
import {
  PICTURE_MAX, PICTURE_MIN, MARGIN_LADDER, fitsLimits, firstScreenCut, plannedSize, screenFrame, unitFrame, makeJudgePicture, pictureText, markPicture, sameBox,
} from '../judgePicture';

const ctx = { page: { name: 'Home' }, areaW: PICTURE_MAX, areaH: PICTURE_MAX };
const shape = (id, w, h, ancestors = [], x = 0, y = 0) => ({ id, name: id, type: 'board', box: { x, y, width: w, height: h }, hidden: false, ancestors });
const anc = (id, w, h, over = {}) => ({ id, name: id, type: 'board', box: { x: 0, y: 0, width: w, height: h }, hidden: false, clip: true, kids: 3, fill: '#ffffff', ...over });

describe('SRS-16 AC-4 the first screen of a tall board (D-10)', () => {
  it('SRS-16 AC-4 a board more than twice as high as wide is cut to 0.625 x its width, 2.17 x when narrower than 768', () => {
    expect(firstScreenCut({ x: 5, y: 7, width: 1440, height: 3200 })).toEqual({ x: 5, y: 7, width: 1440, height: 900 });
    expect(firstScreenCut({ x: 0, y: 0, width: 768, height: 2000 }).height).toBe(480);
    expect(firstScreenCut({ x: 0, y: 0, width: 767, height: 2000 }).height).toBeCloseTo(2.17 * 767);
    expect(firstScreenCut({ x: 0, y: 0, width: 390, height: 2000 }).height).toBeCloseTo(846.3);
  });

  it('SRS-16 AC-4 exactly twice as high, a short board and garbage are not cut', () => {
    expect(firstScreenCut({ x: 0, y: 0, width: 1440, height: 2880 })).toBeNull();
    expect(firstScreenCut({ x: 0, y: 0, width: 1440, height: 900 })).toBeNull();
    for (const g of [null, undefined, {}, { x: 0, y: 0, width: 0, height: 10 }, { x: 0, y: 0, width: NaN, height: 10 }, { x: 0, y: 0, width: -5, height: 100 }]) expect(firstScreenCut(g)).toBeNull();
  });
});

describe('SRS-16 D-10: phone screens', () => {
  const phones = [[390, 844], [375, 812], [393, 852], [360, 800], [412, 915], [430, 932]];

  it.each(phones)('SRS-16 D-10: phone screens are judged whole and not called cut (%i x %i)', (width, height) => {
    expect(firstScreenCut({ x: 0, y: 0, width, height })).toBeNull();
  });

  it('SRS-16 D-10: 390 x 2,000 is still cut to 390 x 846', () => {
    const cut = firstScreenCut({ x: 0, y: 0, width: 390, height: 2000 });
    expect(cut.width).toBe(390);
    expect(Math.round(cut.height)).toBe(846);
  });

  it('SRS-16 D-10: a cut is always shorter than the board', () => {
    let cuts = 0;
    for (let width = 100; width <= 2000; width += 7) {
      for (let height = 50; height <= 6000; height += 13) {
        const cut = firstScreenCut({ x: 0, y: 0, width, height });
        if (!cut) continue;
        cuts += 1;
        expect(cut.height < height, `${width} x ${height}`).toBe(true);
      }
    }
    expect(cuts).toBeGreaterThan(1000);
  });
});

describe('SRS-16 AC-4 the size limits (FR-4.1)', () => {
  it('SRS-16 AC-4 280 to 1,568 px on both sides', () => {
    expect(PICTURE_MAX).toBe(1568);
    expect(PICTURE_MIN).toBe(280);
    expect(fitsLimits({ width: 1568, height: 280 })).toBe(true);
    expect(fitsLimits({ width: 1569, height: 900 })).toBe(false);
    expect(fitsLimits({ width: 1440, height: 255 })).toBe(false);
    expect(fitsLimits({ width: NaN, height: 900 })).toBe(false);
    expect(fitsLimits(null)).toBe(false);
  });

  it('SRS-16 FR-4.1: a side of 279 px is outside the limits, 280 is inside', () => {
    expect(fitsLimits({ width: 279, height: 900 })).toBe(false);
    expect(fitsLimits({ width: 900, height: 279 })).toBe(false);
    expect(fitsLimits({ width: 280, height: 280 })).toBe(true);
  });

  it('SRS-16 FR-4.1: a 1,440 x 24 bar gets a margin that gives at least 280 px', () => {
    const bar = shape('bar', 1440, 24);
    for (const f of [screenFrame(bar, ctx), unitFrame(bar, ctx)]) {
      const p = plannedSize(bar, ctx, f?.margin); // null: look-at's default margin
      expect(Math.min(p.width, p.height)).toBeGreaterThanOrEqual(280);
    }
  });
});

describe('SRS-16 AC-4 frames', () => {
  it('SRS-16 AC-4 a screen that fits is shown whole with margin 0', () => {
    expect(screenFrame(shape('s', 1440, 900), ctx)).toEqual({ margin: 0 });
  });

  it('SRS-16 AC-4 a screen too flat for 280 px gets the smallest ladder margin that fits, on the page background', () => {
    const s = shape('flat', 1440, 200);
    const f = screenFrame(s, ctx);
    expect(MARGIN_LADDER).toContain(f.margin);
    expect(fitsLimits(plannedSize(s, ctx, f.margin))).toBe(true);
    for (const m of [0, ...MARGIN_LADDER.filter((x) => x < f.margin)]) expect(fitsLimits(plannedSize(s, ctx, m) ?? {})).toBe(false);
  });

  it('SRS-16 AC-4 a tall screen is framed on its first screen; one that cannot reach 280 px is skipped', () => {
    expect(screenFrame(shape('tall', 1440, 3200, [], 10, 20), ctx)).toEqual({ box: { x: 10, y: 20, width: 1440, height: 900 }, margin: 0 });
    expect(screenFrame(shape('thin', 10, 20000), ctx)).toEqual({ skip: 'size' });
    expect(screenFrame(shape('line', 6000, 4), ctx)).toEqual({ skip: 'size' });
  });

  it('SRS-16 AC-4 a unit at the top of a clipped screen gets a larger ladder margin; an ordinary card is left as look-at has it', () => {
    const bar = shape('bar', 1440, 64, [anc('screen', 1440, 900)]);
    const f = unitFrame(bar, ctx);
    expect(f.margin).toBeGreaterThan(200);
    expect(MARGIN_LADDER).toContain(f.margin);
    expect(fitsLimits(plannedSize(bar, ctx, f.margin))).toBe(true);
    expect(fitsLimits(plannedSize(bar, ctx, undefined) ?? {})).toBe(false);
    const card = shape('card', 240, 200, [anc('screen', 1440, 900)], 100, 100);
    expect(unitFrame(card, ctx)).toBeNull();
    const sliver = shape('sliver', 1400, 4, [anc('strip', 1400, 40)]);
    expect(unitFrame(sliver, ctx)).toEqual({ skip: 'size' });
  });
});

describe('SRS-16 AC-4 pictureText', () => {
  it('SRS-16 AC-4 the description of the picture in design px', () => {
    expect(pictureText({ cut: true, shown: { width: 1440, height: 900 }, full: { width: 1440, height: 3200 } })).toBe('first 1,440 × 900 px of 1,440 × 3,200');
    expect(pictureText({ cut: false, full: { width: 1440, height: 900 } })).toBe('1,440 × 900 px');
    expect(pictureText({ cut: true, shown: { width: 390, height: 846.3 }, full: { width: 390, height: 2000 } })).toBe('first 390 × 846 px of 390 × 2,000');
  });
});

describe('SRS-16 AC-4 makeJudgePicture on a fake Penpot', () => {
  let s;
  let canvases;
  const stepsSent = () => send.mock.calls.map((c) => c[1].step);
  const exportsOf = (id) => s.byId.get(id).export.mock.calls.map((c) => c[0]);
  beforeEach(() => {
    s = scene();
    s.add({ id: 'tall', name: 'Tall', type: 'board', x: 2000, y: 0, width: 1440, height: 3200, clipContent: true, fills: s.fill('#ffffff') }, s.root);
    s.add({ id: 'narrow', name: 'Narrow', type: 'board', x: 4000, y: 0, width: 390, height: 2000, clipContent: true, fills: s.fill('#ffffff') }, s.root);
    s.add({ id: 'short', name: 'Short', type: 'board', x: 5000, y: 0, width: 1440, height: 200, clipContent: true, fills: s.fill('#ffffff') }, s.root);
    const strip = s.add({ id: 'strip', name: 'Strip', type: 'board', x: 0, y: 2000, width: 1400, height: 40, clipContent: true, fills: s.fill('#ffffff') }, s.root);
    s.add({ id: 'sliver', name: 'Sliver', type: 'rectangle', x: 0, y: 2010, width: 1400, height: 4, fills: s.fill('#222222') }, strip);
    globalThis.penpot = s.penpot;
    send.mockReset();
    send.mockImplementation((_type, payload) => handleLookAt(payload));
    const f = fakeCanvasFactory();
    canvases = f.canvases;
    setLookAtCanvasFactory(f.factory);
  });
  afterEach(() => {
    delete globalThis.penpot;
    setLookAtCanvasFactory(null);
  });

  it('SRS-16 AC-4 a whole screen: 1,440 x 900, one export at 1 x, the board drawn at the corner, no overlay', async () => {
    const p = await makeJudgePicture({ kind: 'screen', shapeId: 'screen' });
    expect(p).toMatchObject({ ok: true, format: 'png', width: 1440, height: 900, cut: false, name: 'Screen' });
    expect(exportsOf('screen')).toHaveLength(1);
    expect(exportsOf('screen')[0].scale).toBe(1);
    const c = canvases.at(-1);
    expect(c.calls.filter((x) => x[0] === 'drawImage')[0].slice(2)).toEqual([0, 0]);
    expect(c.calls.filter((x) => ['strokeRect', 'fillText', 'stroke', 'setLineDash'].includes(x[0]))).toEqual([]);
  });

  it('SRS-16 AC-4 a tall screen is cut at planning time: 1,440 x 900 of 1,440 x 3,200, exported once at 1 x', async () => {
    const p = await makeJudgePicture({ kind: 'screen', shapeId: 'tall' });
    expect(p).toMatchObject({ ok: true, width: 1440, height: 900, cut: true, shown: { width: 1440, height: 900 }, full: { width: 1440, height: 3200 } });
    expect(exportsOf('tall')).toHaveLength(1);
    expect(exportsOf('tall')[0].scale).toBe(1);
    expect(canvases.at(-1).calls.filter((x) => x[0] === 'drawImage')[0].slice(2)).toEqual([0, 0]);
    expect(pictureText(p)).toBe('first 1,440 × 900 px of 1,440 × 3,200');
  });

  it('SRS-16 AC-4 a narrow tall screen: 390 x 2,000 becomes 683 x 1,481 px at 1.75 x', async () => {
    const p = await makeJudgePicture({ kind: 'screen', shapeId: 'narrow' });
    expect(p).toMatchObject({ ok: true, width: 683, height: 1481, cut: true });
    expect(exportsOf('narrow')[0].scale).toBe(1.75);
  });

  it('SRS-16 D-10: a 390 x 844 phone screen is pictured whole and not called cut', async () => {
    s.add({ id: 'phone', name: 'Phone', type: 'board', x: 6000, y: 0, width: 390, height: 844, clipContent: true, fills: s.fill('#ffffff') }, s.root);
    const p = await makeJudgePicture({ kind: 'screen', shapeId: 'phone' });
    expect(p).toMatchObject({ ok: true, cut: false, full: { width: 390, height: 844 } });
  });

  it('SRS-16 AC-4 a flat screen gets a margin so that it reaches 280 px', async () => {
    const p = await makeJudgePicture({ kind: 'screen', shapeId: 'short' });
    expect(p.ok).toBe(true);
    expect(fitsLimits(p)).toBe(true);
    expect(p.height).toBeGreaterThan(200);
    expect(p.cut).toBe(false);
    expect(p.full).toEqual({ width: 1440, height: 200 });
  });

  it('SRS-16 AC-4 every picture made is within 280 to 1,568 px on both sides', async () => {
    const made = [];
    for (const [kind, shapeId] of [['screen', 'screen'], ['screen', 'tall'], ['screen', 'narrow'], ['screen', 'short'], ['unit', 'card'], ['unit', 'btn'], ['unit', 'icon'], ['unit', 'lbl']]) {
      const p = await makeJudgePicture({ kind, shapeId });
      expect(p.ok, `${kind} ${shapeId}`).toBe(true);
      expect(fitsLimits(p), `${kind} ${shapeId} ${p.width}x${p.height}`).toBe(true);
      made.push(p);
    }
    expect(made).toHaveLength(8);
  });

  it('SRS-16 AC-4 a unit is shown in its surroundings', async () => {
    const p = await makeJudgePicture({ kind: 'unit', shapeId: 'icon' });
    expect(p).toMatchObject({ ok: true, cut: false, name: 'Icon', width: 832, height: 832 }); // the crop is clamped to the card: 4 px cut on the left and top
    const inspect = send.mock.calls.map((c) => c[1]).find((x) => x.step === 'export');
    expect(inspect.exports).toEqual([{ id: 'card', scale: 16 }]);
  });

  it('SRS-16 AC-4 a picture that cannot reach 280 px is not made and nothing is exported', async () => {
    const p = await makeJudgePicture({ kind: 'unit', shapeId: 'sliver' });
    expect(p).toMatchObject({ ok: false, reason: 'size' });
    expect(stepsSent()).not.toContain('export');
  });

  it('SRS-16 AC-4 a failed export is reason error; the function never throws', async () => {
    s = scene({ exportFails: true });
    globalThis.penpot = s.penpot;
    expect(await makeJudgePicture({ kind: 'screen', shapeId: 'screen' })).toMatchObject({ ok: false, reason: 'error' });
    send.mockImplementation(() => Promise.reject(new Error('plugin gone')));
    expect(await makeJudgePicture({ kind: 'screen', shapeId: 'screen' })).toMatchObject({ ok: false, reason: 'error' });
    expect(await makeJudgePicture({ kind: 'screen', shapeId: 'nope' })).toMatchObject({ ok: false, reason: 'error' });
    expect(await makeJudgePicture()).toMatchObject({ ok: false, reason: 'error' });
  });

  it('SRS-16 AC-4 look-at without a frame is unchanged; its result carries the view of a single shape only', async () => {
    const one = await makeLookAtPicture({ shapeIds: ['icon'], context: 'alone' });
    expect(one.view).toMatchObject({ scale: 16, box: { x: 112, y: 112, width: 24, height: 24 } });
    expect(one.summary).not.toHaveProperty('view');
    const two = await makeLookAtPicture({ shapeIds: ['icon', 'btn'] });
    expect(two.ok).toBe(true);
    expect(two.view).toBeNull();
  });

  it('SRS-16 AC-4 a frame that throws makes look-at fail, not throw', async () => {
    const r = await makeLookAtPicture({ shapeIds: ['icon'] }, { frame: () => { throw new Error('bad frame'); } });
    expect(r).toMatchObject({ ok: false });
    const skipped = await makeLookAtPicture({ shapeIds: ['icon'] }, { frame: () => ({ skip: 'size' }) });
    expect(skipped).toMatchObject({ ok: false, skipped: 'size' });
  });
});

describe('SRS-24 AC-6 FR-3.2 the marked picture', () => {
  const png = (w, h) => {
    const b = new Uint8Array(24);
    new DataView(b.buffer).setUint32(16, w);
    new DataView(b.buffer).setUint32(20, h);
    return btoa(String.fromCharCode(...b));
  };
  const marks = [1, 2].map((n) => ({ n, outline: { x: 10 * n, y: 10, width: 100, height: 50 }, tag: { x: 10 * n, y: 70, size: 22 } }));

  it('SRS-24 AC-6 FR-3.2: a copy with an outline and a numbered tag per mark; the picture itself is unchanged', async () => {
    const { factory, canvases } = fakeCanvasFactory();
    const original = { ok: true, base64: png(600, 400), width: 600, height: 400 };
    const copy = { ...original };
    const got = await markPicture(original, marks, { factory });
    expect(original).toEqual(copy);
    expect(got).toMatchObject({ ok: true, width: 600, height: 400, marked: true });
    expect(got.base64).not.toBe(original.base64);
    const calls = canvases.at(-1).calls;
    const at = (name) => calls.filter((c) => c[0] === name);
    expect(at('fillText').map((c) => c[1])).toEqual(['1', '2']);
    expect(at('strokeRect').map((c) => c[1])).toEqual([10, 10, 20, 20]); // the halo and the line of each outline
    expect(calls.findIndex((c) => c[0] === 'fillRect')).toBeGreaterThan(calls.map((c) => c[0]).lastIndexOf('strokeRect'));
  });

  it('SRS-24 AC-2: another size or a broken canvas gives no picture and never throws', async () => {
    const { factory } = fakeCanvasFactory();
    expect(await markPicture({ base64: png(10, 10), width: 600, height: 400 }, marks, { factory })).toEqual({ ok: false, reason: 'size' });
    expect(await markPicture({ base64: 'x', width: 1, height: 1 }, marks, { factory: { decode: async () => { throw new Error('no'); } } }))
      .toEqual({ ok: false, reason: 'error' });
  });

  it('SRS-24 FR-3.3: a box of the picture and of the tree match within 1 px', () => {
    const box = { x: 0, y: 300, width: 700, height: 300 };
    expect(sameBox(box, { ...box, x: 1, height: 299 })).toBe(true);
    expect(sameBox(box, { ...box, width: 702 })).toBe(false);
    expect(sameBox(box, null)).toBe(false);
    expect(sameBox(undefined, box)).toBe(false);
  });
});
