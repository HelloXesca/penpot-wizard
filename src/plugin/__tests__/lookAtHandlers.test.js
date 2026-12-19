// @covers SRS-15 FR-24.1 FR-24.4 FR-24.11 NFR-7 (plugin half: inspect, tree, export)
import { describe, it, expect, afterEach } from 'vitest';
import { handleLookAt } from '../lookAtHandlers';
import { dispatchClientQuery } from '../dispatch';
import { scene, fakePenpot } from './lookAtFixtures';

afterEach(() => { delete globalThis.penpot; });

describe('SRS-15 AC-23 look-at plugin handler: inspect', () => {
  it('SRS-15 AC-23 inspect gives each shape its box, hidden flag and ancestors nearest first, without the page root', async () => {
    const s = scene();
    globalThis.penpot = s.penpot;
    const r = await handleLookAt({ step: 'inspect', shapeIds: ['lbl', 'icon'] });
    expect(r.success).toBe(true);
    expect(r.payload.page).toEqual({ id: 'p1', name: 'Home', background: '#e8e9ea' });
    const [lbl, icon] = r.payload.shapes;
    expect(lbl).toMatchObject({ id: 'lbl', type: 'text', hidden: false, box: { x: 164, y: 240, width: 40, height: 16 } });
    expect(lbl.ancestors.map((a) => a.id)).toEqual(['btn', 'card', 'screen']);
    expect(lbl.ancestors[1]).toMatchObject({ clip: true, fill: '#eeeeee', type: 'board' });
    expect(icon.ancestors.map((a) => a.id)).toEqual(['card', 'screen']);
  });

  it('SRS-15 AC-23 a hidden shape and a hidden ancestor are flagged; a group counts its visible children', async () => {
    const s = scene();
    s.add({ id: 'g', name: 'Group', type: 'group', x: 0, y: 0, width: 50, height: 50 }, s.card);
    s.add({ id: 'g1', name: 'A', type: 'rectangle', x: 0, y: 0, width: 10, height: 10 }, s.byId.get('g'));
    s.add({ id: 'g2', name: 'B', type: 'rectangle', x: 20, y: 0, width: 10, height: 10, hidden: true }, s.byId.get('g'));
    globalThis.penpot = s.penpot;
    const r = await handleLookAt({ step: 'inspect', shapeIds: ['g2', 'g1'] });
    expect(r.payload.shapes[0].hidden).toBe(true);
    expect(r.payload.shapes[1].ancestors[0]).toMatchObject({ id: 'g', type: 'group', kids: 1 });
  });

  it('SRS-15 AC-23 a shape on another page is an error that names the page, and nothing is exported', async () => {
    const s = scene();
    globalThis.penpot = s.penpot;
    const r = await handleLookAt({ step: 'inspect', shapeIds: ['far'] });
    expect(r.success).toBe(false);
    expect(r.message).toMatch(/"Far" is on page "Other page"/);
    expect(s.icon.export).not.toHaveBeenCalled();
  });

  it('SRS-15 AC-23 bad input fails: no ids, 7 ids, the page root, an unknown step', async () => {
    const s = scene();
    globalThis.penpot = s.penpot;
    expect((await handleLookAt({ step: 'inspect', shapeIds: [] })).success).toBe(false);
    expect((await handleLookAt({ step: 'inspect', shapeIds: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] })).success).toBe(false);
    expect((await handleLookAt({ step: 'inspect', shapeIds: ['root'] })).message).toMatch(/render-preview/);
    expect((await handleLookAt({ step: 'nope', shapeIds: ['icon'] })).success).toBe(false);
    expect((await handleLookAt({ step: 'inspect', shapeIds: ['missing'] })).message).toMatch(/not found/);
  });
});

describe('SRS-15 AC-23 look-at plugin handler: tree and export', () => {
  it('SRS-15 AC-23 tree returns the plain lint tree of the shapes and waits for the layout', async () => {
    const s = scene();
    globalThis.penpot = s.penpot;
    const r = await handleLookAt({ step: 'tree', shapeIds: ['btn'] });
    expect(r.success).toBe(true);
    expect(s.penpot.waitForLayoutUpdate).toHaveBeenCalled();
    expect(r.payload.layout).toBe('ok');
    const find = (n, id) => (n.id === id ? n : (n.children ?? []).map((c) => find(c, id)).find(Boolean));
    expect(find(r.payload.root, 'lbl')).toMatchObject({ type: 'text', x: 164 });
    expect(JSON.parse(JSON.stringify(r.payload.root))).toBeTruthy();
  });

  it('SRS-15 AC-23 export renders each shape at its scale and returns its box and style; two shapes, two exports', async () => {
    const s = scene();
    globalThis.penpot = s.penpot;
    const r = await handleLookAt({ step: 'export', exports: [{ id: 'icon', scale: 16 }, { id: 'card', scale: 2 }] });
    expect(r.success).toBe(true);
    expect(s.icon.export).toHaveBeenCalledWith({ type: 'png', scale: 16 });
    expect(s.card.export).toHaveBeenCalledTimes(1);
    expect(r.payload.images[0]).toMatchObject({ id: 'icon', scale: 16, box: { width: 24 }, style: { strokes: [], shadows: [], blur: 0 } });
    expect(r.payload.images[0].data.length).toBeGreaterThan(24);
    expect(r.payload.images[1].error).toBeUndefined();
  });

  it('SRS-15 AC-23 export reads strokes and drop shadows for the padding', async () => {
    const f = fakePenpot();
    f.add({
      id: 'x', name: 'X', type: 'rectangle', x: 0, y: 0, width: 10, height: 10,
      strokes: [{ strokeWidth: 4, strokeAlignment: 'outer' }],
      shadows: [{ style: 'drop-shadow', offsetX: 0, offsetY: 8, blur: 12, spread: 0 }, { style: 'inner-shadow', offsetX: 1, offsetY: 1, blur: 1, spread: 0 }],
    }, f.root);
    globalThis.penpot = f.penpot;
    const r = await handleLookAt({ step: 'export', exports: [{ id: 'x', scale: 1 }] });
    expect(r.payload.images[0].style).toEqual({ strokes: [{ width: 4, align: 'outer' }], shadows: [{ x: 0, y: 8, blur: 12, spread: 0 }], blur: 0 });
  });

  it('SRS-15 AC-23 an export that throws fails that image only; a bad scale too', async () => {
    const s = scene({ exportFails: true });
    globalThis.penpot = s.penpot;
    const r = await handleLookAt({ step: 'export', exports: [{ id: 'icon', scale: 2 }, { id: 'card', scale: 0 }] });
    expect(r.success).toBe(true);
    expect(r.payload.images.map((i) => i.error)).toEqual(['export failed', 'scale must be between 0 and 16']);
  });

  it('SRS-15 AC-23 the handler never writes: any setter on a shape throws, and no step threw', async () => {
    const s = scene();
    globalThis.penpot = s.penpot;
    for (const p of [{ step: 'inspect', shapeIds: ['lbl'] }, { step: 'tree', shapeIds: ['lbl'] }, { step: 'export', exports: [{ id: 'lbl', scale: 1 }] }]) {
      expect((await handleLookAt(p)).success).toBe(true);
    }
  });

  it('SRS-15 AC-23 LOOK_AT is dispatched to the handler', async () => {
    const s = scene();
    globalThis.penpot = s.penpot;
    const r = await dispatchClientQuery('LOOK_AT', { step: 'inspect', shapeIds: ['icon'] });
    expect(r.success).toBe(true);
    expect(r.payload.shapes[0].id).toBe('icon');
  });
});
