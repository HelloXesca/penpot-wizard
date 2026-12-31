// @covers SRS-15 FR-24.2 FR-24.4 to FR-24.11 NFR-7 R-18 (the tool with a fake plugin: the real handler on a fake Penpot)
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const send = vi.fn();
vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: (...a) => send(...a) }));
vi.mock('@/stores/settingsStore', async (importOriginal) => {
  const { atom } = await import('nanostores');
  return { ...(await importOriginal()), $availableModels: atom([]), getLevelModelId: () => 'm' };
});

import { $availableModels } from '@/stores/settingsStore';
import { $previewImages, clearPreviewImages } from '@/stores/previewImagesStore';
import { resetTurnBudget, getTurnBudgetUse, isPictureSlow } from '@/stores/turnBudget';
import { makeReviewPicture } from '@/stores/beautyReview';
import { handleLookAt } from '@/plugin/lookAtHandlers';
import { lookAt, lookAtToModelOutput, lookAtTools, makeLookAtPicture, clearLookAtCache, LOOK_AT_LIMIT, PICTURE_EXPORTS_AT_ONCE } from '../tools/lookAtTool';
import { setLookAtCanvasFactory } from '@/utils/lookAtCanvas';
import { tools } from '../tools/index';
import { scriptableTools } from '../tools/scriptableTools';
import { agents } from '../agents/agents';
import { scene, fakeCanvasFactory } from '@/plugin/__tests__/lookAtFixtures';
import { guardrailPictureFor, withPictureLine, REASONS } from '@/utils/guardrailPicture';

let s;
let canvases;
const stepsSent = () => send.mock.calls.map((c) => c[1].step);

beforeEach(() => {
  s = scene();
  globalThis.penpot = s.penpot;
  send.mockReset();
  send.mockImplementation((_type, payload) => handleLookAt(payload));
  const f = fakeCanvasFactory();
  canvases = f.canvases;
  setLookAtCanvasFactory(f.factory);
  clearLookAtCache();
  clearPreviewImages();
  resetTurnBudget();
  $availableModels.set([]);
});
afterEach(() => {
  delete globalThis.penpot;
  setLookAtCanvasFactory(null);
});

const calls = (c, name) => c.calls.filter((x) => x[0] === name);

describe('SRS-15 AC-23 look-at tool: one object', () => {
  it('SRS-15 AC-23 alone: a checkerboard first, the image at its offset, a summary with name, zoom and size, the image only for the model', async () => {
    const out = await lookAt({ shapeIds: ['icon'], context: 'alone' }, { toolCallId: 't1' });
    expect(out.success).toBe(true);
    expect(out.payload.shapes[0]).toMatchObject({ name: 'Icon', zoom: '16 ×', context: 'alone' });
    expect(out.message).toMatch(/Picture of "Icon" at 16 × \(896×896 px\)/);
    expect(canvases.at(-1)).toMatchObject({ width: 896, height: 896 });
    const c = canvases.at(-1);
    const names = c.calls.map((x) => x[0]);
    expect(names.indexOf('fillRect')).toBeLessThan(names.indexOf('drawImage'));
    expect(calls(c, 'drawImage')[0].slice(2)).toEqual([16 * 16, 16 * 16]); // the 16 px margin at 16 ×
    expect(JSON.stringify(out)).not.toContain('PNG');
    expect(out.payload.imageBytes).toBeGreaterThan(0);
    const model = lookAtToModelOutput({ toolCallId: 't1', output: out });
    expect(model.type).toBe('content');
    expect(model.value[0].text).toMatch(/"Icon"/);
    expect(model.value[1]).toMatchObject({ type: 'image-data', mediaType: 'image/png' });
    expect($previewImages.get().t1).toMatchObject({ name: '"Icon" at 16 ×', width: 896, height: 896 });
    expect(getTurnBudgetUse().lookAts).toBe(1);
  });

  it('SRS-15 AC-23 surroundings: the card is exported (the button does not hold the crop, the screen does not fit) and the image sits at the offset the plan gives', async () => {
    const out = await lookAt({ shapeIds: ['icon'] }, { toolCallId: 't2' });
    expect(out.success).toBe(true);
    const exp = send.mock.calls.map((c) => c[1]).find((p) => p.step === 'export');
    expect(exp.exports).toEqual([{ id: 'card', scale: 16 }]);
    expect(s.screen.export).not.toHaveBeenCalled();
    const c = canvases.at(-1);
    // crop = icon grown by 16 (x 96..152), clamped to the card (x 100..): 4 px cut on the left and top
    expect(calls(c, 'drawImage')[0].slice(2)).toEqual([0, 0]); // the export starts at the crop's top left
    expect(out.message).toMatch(/margin cut on the left, top \(edge of "Card"\)/);
  });

  it('SRS-15 AC-23 unit: the label shows its button, with the label outlined although no overlay was asked', async () => {
    const out = await lookAt({ shapeIds: ['lbl'], context: 'unit' });
    expect(out.success).toBe(true);
    const exp = send.mock.calls.map((c) => c[1]).find((p) => p.step === 'export');
    expect(exp.exports[0].id).toBe('btn');
    expect(out.payload.shapes[0]).toMatchObject({ context: 'unit' });
    const c = canvases.at(-1);
    expect(c.calls.some((x) => x[0] === 'setLineDash' && x[1].length === 2)).toBe(true);
    expect(calls(c, 'strokeRect').length).toBeGreaterThan(0);
    expect(out.message).toMatch(/unit "Button"/);
  });

  it('SRS-15 AC-23 overlays: bounds, centre and gaps draw lines, and the text part lists the same numbers', async () => {
    const out = await lookAt({ shapeIds: ['lbl'], context: 'surroundings', overlays: ['bounds', 'centre', 'gaps'] }, { toolCallId: 't3' });
    expect(out.payload.overlays).toEqual(['bounds', 'centre', 'gaps']);
    expect(out.payload.text).toMatch(/Box: x 164, y 240, 40 × 16 px\. Container "Button": x 120, y 230, 120 × 36 px\./);
    expect(out.payload.text).toMatch(/Gaps \(px\): left 44, right 36, top 10, bottom 10\./);
    expect(calls(canvases.at(-1), 'lineTo').length).toBeGreaterThan(6);
    expect(calls(canvases.at(-1), 'fillText').map((x) => x[1])).toEqual(expect.arrayContaining(['44', '36', '10']));
  });

  it('SRS-15 AC-23 findings: the markers and the text use the same numbers and keys', async () => {
    const out = await lookAt({ shapeIds: ['lbl'], overlays: ['findings'] });
    expect(out.success).toBe(true);
    const m = out.payload.text.match(/Finding (\d+) \[(\w+)\] B-1 \(warning\)/);
    expect(m).toBeTruthy();
    const c = canvases.at(-1);
    expect(calls(c, 'arc')).toHaveLength(1);
    expect(calls(c, 'fillText').map((x) => x[1])).toEqual(expect.arrayContaining([m[1], expect.stringContaining(`${m[1]} [${m[2]}]`)]));
  });
});

describe('SRS-15 AC-23 look-at tool: a sheet', () => {
  it('SRS-15 AC-23 six objects make a 1,568 × 1,040 sheet, six images in six different cells, six labels with name and zoom, six exports', async () => {
    const ids = ['icon', 'lbl', 'btn', 'card', 'screen', 'icon2'];
    s.add({ id: 'icon2', name: 'Icon 2', type: 'rectangle', x: 150, y: 112, width: 24, height: 24, fills: [{ fillColor: '#111111', fillOpacity: 1 }] }, s.card);
    const out = await lookAt({ shapeIds: ids, context: 'alone' });
    expect(out.success).toBe(true);
    const c = canvases.at(-1);
    expect(c).toMatchObject({ width: 1568, height: 1040 });
    const imgs = calls(c, 'drawImage');
    expect(imgs).toHaveLength(6);
    const exp = send.mock.calls.map((x) => x[1]).find((p) => p.step === 'export');
    expect(exp.exports).toHaveLength(6);
    const labels = calls(c, 'fillText').map((x) => x[1]).filter((t) => t.includes(' · '));
    expect(labels).toHaveLength(6);
    expect(labels[0]).toMatch(/^"Icon" · 8.5 ×$/);
    expect(out.payload.shapes).toHaveLength(6);
  });

  it('SRS-15 AC-23 a tall object in a sheet stays inside its cell (no 0.05 floor); a single huge one stays within 2,048 px', async () => {
    s.add({ id: 'tall', name: 'Tall', type: 'rectangle', x: 0, y: 0, width: 1440, height: 12000, fills: [{ fillColor: '#111111', fillOpacity: 1 }] }, s.root);
    const out = await lookAt({ shapeIds: ['icon', 'tall'], context: 'alone', margin: 0 });
    expect(out.success).toBe(true);
    const sheetCalls = calls(canvases.at(-1), 'drawImage');
    expect(sheetCalls).toHaveLength(2);
    const exp = send.mock.calls.map((x) => x[1]).filter((p) => p.step === 'export').at(-1).exports.find((e) => e.id === 'tall');
    expect(12000 * exp.scale).toBeLessThanOrEqual(480 + 1e-6);
    const huge = s.add({ id: 'huge', name: 'Huge', type: 'rectangle', x: 0, y: 0, width: 100, height: 60000, fills: [] }, s.root);
    await lookAt({ shapeIds: ['huge'], context: 'alone' });
    expect(60000 * huge.export.mock.calls[0][0].scale).toBeLessThanOrEqual(2048 + 1e-6);
  });

  it('SRS-15 AC-23 a plugin answer without shapes (standalone mock) fails cleanly and gives the budget back; a timeout is not described as a change', async () => {
    send.mockResolvedValue({ success: true, payload: {} });
    const out = await lookAt({ shapeIds: ['icon'] });
    expect(out.success).toBe(false);
    expect(getTurnBudgetUse().lookAts).toBe(0);
    send.mockRejectedValue(new Error('Plugin did not respond to LOOK_AT within 60000 ms. The change may still have been applied: x'));
    const t = await lookAt({ shapeIds: ['icon'] });
    expect(t.message).toBe('Penpot did not answer in time');
    send.mockImplementation(() => { throw new Error('boom'); });
    expect((await lookAt({ shapeIds: ['icon'] })).success).toBe(false);
    expect(getTurnBudgetUse().lookAts).toBe(0);
  });

  it('SRS-15 AC-23 two ids that share a target and a scale are exported once', async () => {
    s.add({ id: 'icon2', name: 'Icon 2', type: 'rectangle', x: 150, y: 112, width: 24, height: 24, fills: [{ fillColor: '#111111', fillOpacity: 1 }] }, s.card);
    await lookAt({ shapeIds: ['btn', 'icon2'], context: 'unit' });
    // btn is a board: its unit is the card; icon2: the card too, at the card's own scale
    const exp = send.mock.calls.map((x) => x[1]).find((p) => p.step === 'export');
    expect(exp.exports.filter((e) => e.id === 'card')).toHaveLength(1);
  });
});

describe('SRS-15 AC-23 look-at tool: the limit and models without images', () => {
  it('SRS-15 AC-23 the 9th call answers the limit with the text part and no image; a new user message allows pictures again', async () => {
    for (let i = 0; i < LOOK_AT_LIMIT; i += 1) expect((await lookAt({ shapeIds: ['icon'] }, { toolCallId: `c${i}` })).payload.imageBytes).toBeGreaterThan(0);
    send.mockClear();
    const ninth = await lookAt({ shapeIds: ['icon'] }, { toolCallId: 'c9' });
    expect(ninth.success).toBe(true);
    expect(ninth.payload.limitReached).toBe(true);
    expect(ninth.message).toMatch(/limit reached \(8 pictures per user message\)/);
    expect(ninth.message).toMatch(/Box: x 112/);
    expect(stepsSent()).not.toContain('export');
    expect(lookAtToModelOutput({ toolCallId: 'c9', output: ninth }).type).toBe('json');
    resetTurnBudget();
    expect((await lookAt({ shapeIds: ['icon'] }, { toolCallId: 'c10' })).payload.imageBytes).toBeGreaterThan(0);
  });

  it('SRS-15 AC-23 a model that cannot read images gets the numbers, no export, no budget used, and a hint', async () => {
    $availableModels.set([{ id: 'm', vision: false }]);
    const out = await lookAt({ shapeIds: ['lbl'] }, { toolCallId: 'n1' });
    expect(out.success).toBe(true);
    expect(out.message).toMatch(/cannot read images/);
    expect(out.message).toMatch(/check-layout or beauty-check/);
    expect(out.message).toMatch(/Container "Button"/);
    expect(stepsSent()).not.toContain('export');
    expect(stepsSent()).toContain('tree');
    expect(getTurnBudgetUse().lookAts).toBe(0);
    expect(lookAtToModelOutput({ toolCallId: 'n1', output: out }).type).toBe('json');
    expect(out.payload.imageBytes).toBe(0);
  });

  it('SRS-15 AC-23 a failed call gives its unit back', async () => {
    const out = await lookAt({ shapeIds: ['far'] });
    expect(out.success).toBe(false);
    expect(getTurnBudgetUse().lookAts).toBe(0);
  });
});

describe('SRS-15 AC-23 look-at tool: edge cases', () => {
  it('SRS-15 AC-23 a hidden shape is shown in its surroundings with "hidden", outlined, and never exported itself', async () => {
    const hidden = s.add({ id: 'h', name: 'Ghost', type: 'rectangle', x: 200, y: 112, width: 24, height: 24, hidden: true }, s.card);
    const out = await lookAt({ shapeIds: ['h'], context: 'alone' });
    expect(out.success).toBe(true);
    expect(out.payload.shapes[0]).toMatchObject({ hidden: true, context: 'surroundings' });
    expect(out.message).toMatch(/hidden/);
    expect(hidden.export).not.toHaveBeenCalled();
    expect(s.card.export).toHaveBeenCalled();
    expect(calls(canvases.at(-1), 'setLineDash').some((x) => x[1].length === 2)).toBe(true);
  });

  it('SRS-15 AC-23 another page: the message names the page and no export is asked', async () => {
    const out = await lookAt({ shapeIds: ['far'] });
    expect(out.success).toBe(false);
    expect(out.message).toMatch(/page "Other page"/);
    expect(out.payload.hint).toMatch(/check-layout/);
    expect(stepsSent()).not.toContain('export');
  });

  it('SRS-15 AC-23 a shape cut by a clipping board: the note says so, the full box is outlined; shown alone the outside is dimmed', async () => {
    s.add({ id: 'wide', name: 'Wide', type: 'rectangle', x: 300, y: 112, width: 100, height: 24, fills: [{ fillColor: '#111111', fillOpacity: 1 }] }, s.card);
    const out = await lookAt({ shapeIds: ['wide'], context: 'alone' });
    expect(out.success).toBe(true);
    expect(out.payload.shapes[0].clipped).toBe(true);
    expect(out.message).toMatch(/shown unclipped; on the canvas it is cut by "Card"/);
    const c = canvases.at(-1);
    expect(calls(c, 'strokeRect').length).toBeGreaterThan(0);
    expect(calls(c, 'fillRect').length).toBeGreaterThan(calls(canvases.at(-1), 'drawImage').length);
  });

  it('SRS-15 AC-23 an export padded by 16 px that no stroke or shadow explains: the picture is made, no overlay is drawn, the note says why', async () => {
    const t = scene({ pad: () => 16 });
    globalThis.penpot = t.penpot;
    const out = await lookAt({ shapeIds: ['lbl'], overlays: ['bounds', 'gaps'] });
    expect(out.success).toBe(true);
    expect(out.message).toMatch(/overlays off: export bounds unknown/);
    expect(calls(canvases.at(-1), 'strokeRect')).toHaveLength(0);
    expect(calls(canvases.at(-1), 'drawImage')).toHaveLength(1);
  });

  it('SRS-15 AC-23 a plugin timeout fails with the hint; an evicted cache entry gives the JSON only', async () => {
    send.mockRejectedValue(new Error('Plugin did not respond'));
    const out = await lookAt({ shapeIds: ['icon'] }, { toolCallId: 'x' });
    expect(out).toMatchObject({ success: false, payload: { hint: expect.stringMatching(/check-layout/) } });
    expect(lookAtToModelOutput({ toolCallId: 'x', output: out }).type).toBe('json');
    expect(lookAtToModelOutput({ toolCallId: 'never', output: { success: true, message: 'm' } }).type).toBe('json');
  });

  it('SRS-15 AC-23 every export failing fails the call', async () => {
    const t = scene({ exportFails: true });
    globalThis.penpot = t.penpot;
    const out = await lookAt({ shapeIds: ['icon'] });
    expect(out.success).toBe(false);
    expect(out.message).toMatch(/no image/);
  });
});

describe('SRS-15 AC-23 look-at tool: review entry point and registration', () => {
  it('SRS-15 AC-23 makeLookAtPicture with findingKeys marks only those findings and touches neither the budget nor the cache', async () => {
    const r = await makeLookAtPicture({ shapeIds: ['lbl'], overlays: ['findings'] }, { findingKeys: ['no-such-key'] });
    expect(r.ok).toBe(true);
    expect(r.text).not.toMatch(/Finding \d/);
    expect(calls(canvases.at(-1), 'arc')).toHaveLength(0);
    const key = (await makeLookAtPicture({ shapeIds: ['lbl'], overlays: ['findings'] })).text.match(/\[(\w+)\] B-1/)[1];
    const only = await makeLookAtPicture({ shapeIds: ['lbl'], overlays: ['findings'] }, { findingKeys: [key] });
    expect(only.text).toMatch(/Finding 1/);
    expect(calls(canvases.at(-1), 'arc')).toHaveLength(1);
    expect(getTurnBudgetUse().lookAts).toBe(0);
    expect(lookAtToModelOutput({ toolCallId: 'anything', output: { success: true, message: 'm' } }).type).toBe('json');
  });

  it('SRS-15 AC-23 registered once, with toModelOutput, not scriptable; drawing agents offer it and their prompts mention it', () => {
    expect(tools.filter((t) => t.id === 'look-at')).toHaveLength(1);
    expect(lookAtTools[0].toModelOutput).toBe(lookAtToModelOutput);
    expect(scriptableTools.some((t) => t.id === 'look-at')).toBe(false);
    for (const a of agents.filter((x) => (x.toolIds ?? []).includes('check-layout'))) {
      expect(a.toolIds, a.id).toContain('look-at');
    }
    for (const id of ['drawer', 'modifier', 'component-builder']) {
      const a = agents.find((x) => x.id === id);
      expect(a?.instructions ?? a?.prompt ?? JSON.stringify(a)).toMatch(/look-at/);
    }
  });
});

describe('SRS-20 AC-19 a picture with a time limit (FR-7.6, FR-7.7)', () => {
  const ids = ['icon', 'lbl', 'btn', 'card', 'screen', 'icon2'];
  const input = { shapeIds: ids, context: 'alone' };
  const after = (ms) => new Promise((r) => setTimeout(r, ms));
  const exportsSent = () => stepsSent().filter((x) => x === 'export').length;
  /** Each export message takes `times(n)` ms (n from 0); the other steps are at once. Returns the start times. */
  const slow = (times, t0 = Date.now()) => {
    const starts = [];
    send.mockImplementation(async (_type, payload) => {
      if (payload.step === 'export') {
        starts.push(Date.now() - t0);
        await after(times(starts.length - 1));
      }
      return handleLookAt(payload);
    });
    return starts;
  };
  const picture = async (opts) => {
    const p = makeLookAtPicture(input, opts);
    await vi.advanceTimersByTimeAsync(60_000);
    return p;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    s.add({ id: 'icon2', name: 'Icon 2', type: 'rectangle', x: 150, y: 112, width: 24, height: 24, fills: [] }, s.card);
  });
  afterEach(() => vi.useRealTimers());

  const inFlight = () => {
    const seen = { now: 0, most: 0 };
    const inner = send.getMockImplementation();
    send.mockImplementation(async (type, payload) => {
      if (payload.step !== 'export') return inner(type, payload);
      seen.now += 1;
      seen.most = Math.max(seen.most, seen.now);
      try { return await inner(type, payload); } finally { seen.now -= 1; }
    });
    return seen;
  };
  const sentIds = () => send.mock.calls.filter((c) => c[1].step === 'export').map((c) => c[1].exports[0].id);

  it('at 2.4 s a part: three at a time, one part per message, started in the order of the findings, all six in 4.8 s', async () => {
    const starts = slow(() => 2400);
    const seen = inFlight();
    const r = await picture({ deadline: Date.now() + 11_500 });
    expect(r.ok).toBe(true);
    expect(starts).toEqual([0, 0, 0, 2400, 2400, 2400]);
    expect(seen.most).toBe(PICTURE_EXPORTS_AT_ONCE);
    expect(sentIds()).toEqual(ids);
    expect(send.mock.calls.map((c) => c[1]).filter((p) => p.step === 'export').every((p) => p.exports.length === 1)).toBe(true);
    expect(r.missing).toBeUndefined();
    expect(calls(canvases.at(-1), 'drawImage')).toHaveLength(6);
  });

  it('a part starts only when a typical export still fits: at 6 s, three are drawn and three named', async () => {
    const starts = slow(() => 6000);
    const r = await picture({ deadline: Date.now() + 11_500 });
    expect(starts).toEqual([0, 0, 0]);
    expect(r.missing).toEqual(['Card', 'Screen', 'Icon 2']);
    expect(calls(canvases.at(-1), 'drawImage')).toHaveLength(3);
    expect(r.summary.shapes).toHaveLength(3);
    expect(r.text).not.toContain('"Icon 2"');
  });

  it('one slow first export does not cost the others: it is judged by the typical one, not the slowest', async () => {
    slow((n) => (n === 0 ? 7000 : 2300));
    const r = await picture({ deadline: Date.now() + 11_500 });
    expect(r.missing).toBeUndefined();
    expect(exportsSent()).toBe(6);
  });

  it('judged by the median, not the slowest: a first export of 6 s among 3.1 s ones costs no part', async () => {
    slow((n) => (n === 0 ? 6000 : 3100));
    const r = await picture({ deadline: Date.now() + 11_500 });
    expect(r.missing).toBeUndefined();
    expect(exportsSent()).toBe(6);
  });

  it('nothing by the deadline: the picture is made when the first part arrives, without waiting for the others', async () => {
    slow((n) => (n === 0 ? 11_700 : 20_000));
    let finished;
    const t0 = Date.now();
    const p = makeLookAtPicture(input, { deadline: t0 + 11_500 }).then((v) => { finished = Date.now() - t0; return v; });
    await vi.advanceTimersByTimeAsync(60_000);
    const r = await p;
    expect(r.ok).toBe(true);
    expect(finished).toBe(11_700);
    expect(r.missing).toHaveLength(5);
    expect(exportsSent()).toBe(3);
  });

  it('a success reply without images is a failed part, and the others are kept', async () => {
    slow(() => 500);
    const inner = send.getMockImplementation();
    send.mockImplementation(async (type, payload) => (payload.step === 'export' && payload.exports[0].id === 'lbl'
      ? { success: true, message: 'Exported', payload: {} }
      : inner(type, payload)));
    const r = await picture({ deadline: Date.now() + 11_500 });
    expect(r.ok).toBe(true);
    expect(calls(canvases.at(-1), 'drawImage')).toHaveLength(5);
    expect(r.text).toContain('could not be shown: Penpot returned no image');
  });

  it('a part that fails alone too is broken, not the parallelism: the rest run three at a time again', async () => {
    const starts = slow(() => 500);
    const inner = send.getMockImplementation();
    send.mockImplementation(async (type, payload) => (payload.step === 'export' && payload.exports[0].id === 'icon'
      ? (await after(100), { success: false, message: 'boom' })
      : inner(type, payload)));
    const seen = inFlight();
    const r = await picture({ deadline: Date.now() + 11_500 });
    expect(calls(canvases.at(-1), 'drawImage')).toHaveLength(5);
    expect(r.missing).toBeUndefined();
    expect(sentIds().filter((id) => id === 'icon')).toHaveLength(2);
    expect(seen.most).toBe(3);
    // lbl and btn run with the first try; the retry runs alone; then card, screen and icon2 together
    expect(starts).toEqual([0, 0, 600, 600, 600]);
  });

  it('every part fails: three at a time again only once, so few extra exports are sent', async () => {
    slow(() => 100);
    const inner = send.getMockImplementation();
    send.mockImplementation(async (type, payload) => (payload.step === 'export'
      ? (await after(100), { success: false, message: 'busy' })
      : inner(type, payload)));
    await picture({ deadline: Date.now() + 11_500 });
    expect(exportsSent()).toBeLessThanOrEqual(12);
  });

  it('a part that does not come is not waited for past the deadline', async () => {
    slow((n) => (n === 3 ? 30_000 : 2000));
    let finished;
    const t0 = Date.now();
    const p = makeLookAtPicture(input, { deadline: t0 + 11_500 }).then((v) => { finished = Date.now() - t0; return v; });
    await vi.advanceTimersByTimeAsync(60_000);
    expect((await p).missing).toEqual(['Card']);
    expect(finished).toBe(11_500);
  });

  it('no deadline (look-at itself): one export message with every part, nothing left out', async () => {
    slow(() => 30_000);
    const r = await picture();
    expect(r.missing).toBeUndefined();
    expect(exportsSent()).toBe(1);
  });

  it('Penpot refuses exports that run together: they go on one at a time and no part is lost', async () => {
    slow(() => 500);
    const inner = send.getMockImplementation();
    let now = 0;
    const during = [];
    send.mockImplementation(async (type, payload) => {
      if (payload.step !== 'export') return inner(type, payload);
      now += 1;
      during.push(now);
      const refused = now > 1;
      const reply = await inner(type, payload);
      now -= 1;
      return refused ? { success: false, message: 'too many exports' } : reply;
    });
    const r = await picture({ deadline: Date.now() + 11_500 });
    expect(r.missing).toBeUndefined();
    expect(calls(canvases.at(-1), 'drawImage')).toHaveLength(6);
    expect(during).toEqual([1, 2, 3, 3, 1, 1, 1, 1, 1]); // three, one more before the refusals arrive, then the rest alone
  });

  it('a part that always fails is tried once more, alone, and the others are kept', async () => {
    slow(() => 500);
    const inner = send.getMockImplementation();
    send.mockImplementation(async (type, payload) => (payload.step === 'export' && payload.exports[0].id === 'lbl'
      ? (await after(100), { success: false, message: 'boom' })
      : inner(type, payload)));
    const r = await picture({ deadline: Date.now() + 11_500 });
    expect(r.ok).toBe(true);
    expect(r.missing).toBeUndefined();
    expect(sentIds().filter((id) => id === 'lbl')).toHaveLength(2);
    expect(calls(canvases.at(-1), 'drawImage')).toHaveLength(5);
    expect(r.text).toContain('could not be shown: boom');
  });

  it('seeds 1 to 30: at most three at once, every start and the end by the deadline, parts shown + named = 6', async () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      let x = seed;
      const rand = (n) => { x = (x * 48271) % 2147483647; return x % n; };
      send.mockReset();
      const t0 = Date.now();
      const starts = slow(() => rand(8000), t0);
      const inner = send.getMockImplementation();
      send.mockImplementation(async (type, payload) => {
        const reply = await inner(type, payload);
        return payload.step === 'export' && seed % 2 && rand(5) === 0 ? { success: false, message: 'no' } : reply;
      });
      const seen = inFlight();
      let finished;
      const p = makeLookAtPicture(input, { deadline: t0 + 11_500 }).then((v) => { finished = Date.now() - t0; return v; });
      await vi.advanceTimersByTimeAsync(60_000);
      const r = await p;
      expect(seen.most).toBeLessThanOrEqual(PICTURE_EXPORTS_AT_ONCE);
      expect(starts.every((t) => t < 11_500)).toBe(true);
      expect(finished).toBeLessThanOrEqual(11_500);
      expect(r.summary.shapes.length + (r.missing?.length ?? 0)).toBe(6);
    }
  });

  it('through the guardrail limit of 12 s: partial picture in time; first parts too slow give no picture, and the next check does not wait', async () => {
    const ask = async (toolCallId, ms) => {
      let res;
      guardrailPictureFor({ shapeIds: ids, slot: 'turn', toolCallId }).then((r) => { res = r; });
      await vi.advanceTimersByTimeAsync(ms);
      return res;
    };
    slow(() => 6000);
    const part = await ask('t1', 10_000);
    expect(part.picture.missing).toEqual(['Card', 'Screen']); // surroundings: 5 exports for the 6 parts
    expect(withPictureLine('T', part)).toBe('T\nNot in the picture (no time): "Card", "Screen".');

    send.mockClear();
    slow(() => 13_000);
    expect(await ask('t2', 12_001)).toEqual({ reason: REASONS.TIMEOUT });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(exportsSent()).toBe(3); // nothing goes on after the panel gave up
    expect(getTurnBudgetUse().guardrailPictures).toBe(1);

    send.mockClear();
    expect(await ask('t3', 0)).toEqual({ reason: REASONS.SLOW });
    resetTurnBudget({ keepLookAts: true }); // the review turn of the same message
    expect(await ask('t4', 0)).toEqual({ reason: REASONS.SLOW });
    expect(send).not.toHaveBeenCalled();
    resetTurnBudget();
    slow(() => 100);
    expect((await ask('t5', 5000)).picture.missing).toBeUndefined();
  });

  it('Stop: no export starts after it, on the tool path and on the review path', async () => {
    for (const [slot, make] of [['turn', undefined], ['end', (o) => makeReviewPicture({ shapeIds: ids, keys: [] }, o)]]) {
      send.mockClear();
      slow(() => 2400);
      const stop = new AbortController();
      let res;
      guardrailPictureFor({ shapeIds: ids, slot, toolCallId: `stop-${slot}`, signal: stop.signal, make }).then((r) => { res = r; });
      await vi.advanceTimersByTimeAsync(1000);
      stop.abort();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(res).toEqual({ reason: REASONS.FAILED });
      expect(exportsSent()).toBe(3);
    }
    expect(isPictureSlow()).toBe(false);
  });

  it('the review picture: parts in time with the others named, and too slow passed on (the real makeReviewPicture)', async () => {
    const ask = async () => {
      const p = makeReviewPicture({ shapeIds: ids, keys: [] }, { deadline: Date.now() + 10_500 });
      await vi.advanceTimersByTimeAsync(60_000);
      return p;
    };
    slow(() => 6000);
    const part = await ask();
    expect(part.base64).toBeTruthy();
    expect(part.missing).toEqual(['Card', 'Screen']);
    expect(exportsSent()).toBe(3);
    send.mockImplementation(async (_type, payload) => {
      if (payload.step === 'inspect') await after(11_000);
      return handleLookAt(payload);
    });
    expect(await ask()).toMatchObject({ ok: false, timedOut: true });
  });

  it('parts ready but the sheet not drawn within 12 s: no picture, and the next check does not try (FR-7.7)', async () => {
    const f = fakeCanvasFactory().factory;
    setLookAtCanvasFactory({ ...f, decode: async (...a) => { await after(13_000); return f.decode(...a); } });
    slow(() => 100);
    let res;
    guardrailPictureFor({ shapeIds: ids, slot: 'turn', toolCallId: 'draw' }).then((r) => { res = r; });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(res).toEqual({ reason: REASONS.TIMEOUT });
    expect(isPictureSlow()).toBe(true);
  });

  it('inspect takes the whole time: no export at all, reported as too slow', async () => {
    send.mockImplementation(async (_type, payload) => {
      if (payload.step === 'inspect') await after(11_000);
      return handleLookAt(payload);
    });
    const r = await picture({ deadline: Date.now() + 10_500 });
    expect(r).toMatchObject({ ok: false, timedOut: true });
    expect(exportsSent()).toBe(0);
  });
});
