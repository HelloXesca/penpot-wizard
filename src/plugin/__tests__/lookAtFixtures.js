// Test helpers for look-at (SRS-15 FR-24): a fake Penpot with shapes that record exports, PNG headers, a fake canvas.
import { vi } from 'vitest';

export function pngHeader(width, height) {
  const b = new Uint8Array(33);
  b.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  const put = (o, v) => { b[o] = (v >>> 24) & 255; b[o + 1] = (v >>> 16) & 255; b[o + 2] = (v >>> 8) & 255; b[o + 3] = v & 255; };
  put(16, width);
  put(20, height);
  return b;
}

const fill = (hex) => [{ fillColor: hex, fillOpacity: 1 }];

/**
 * A page with shapes. `add(spec, parent)` returns the shape. A write to any shape throws (look-at is read only).
 * `pad(shape)` gives the export padding per side (default 0).
 */
export function fakePenpot({ pad = () => 0, background = '#e8e9ea', exportFails = false } = {}) {
  const byId = new Map();
  const mk = (spec, parent) => {
    const target = {
      type: 'rectangle', hidden: false, rotation: 0, opacity: 1, blendMode: 'normal', fills: [], children: undefined, ...spec, parent,
    };
    if (spec.type === 'board' || spec.type === 'group') target.children = [];
    target.export = vi.fn(async ({ scale }) => {
      if (exportFails) throw new Error('export failed');
      const p = pad(target);
      return pngHeader(Math.round((target.width + 2 * p) * scale), Math.round((target.height + 2 * p) * scale));
    });
    const shape = new Proxy(target, {
      set(_o, k) { throw new Error(`look-at must not write (${String(k)})`); },
    });
    byId.set(spec.id, shape);
    if (parent) parent.children.push(shape);
    return shape;
  };
  const root = mk({ id: 'root', name: 'Root', type: 'board', x: 0, y: 0, width: 0, height: 0 }, null);
  const other = { id: 'p2', name: 'Other page', getShapeById: (id) => (id === 'far' ? { id: 'far', name: 'Far' } : null) };
  const currentPage = { id: 'p1', name: 'Home', root, background, getShapeById: (id) => byId.get(id) ?? null };
  const penpot = { currentPage, currentFile: { pages: [currentPage, other] }, selection: [], waitForLayoutUpdate: vi.fn(async () => {}) };
  return { penpot, add: mk, root, byId, fill };
}

/** screen > card > (icon, button > label): the usual scene. */
export function scene(opts) {
  const f = fakePenpot(opts);
  const { add, root } = f;
  const screen = add({ id: 'screen', name: 'Screen', type: 'board', x: 0, y: 0, width: 1440, height: 900, clipContent: true, fills: fill('#ffffff') }, root);
  const card = add({ id: 'card', name: 'Card', type: 'board', x: 100, y: 100, width: 240, height: 200, clipContent: true, fills: fill('#eeeeee') }, screen);
  const icon = add({ id: 'icon', name: 'Icon', type: 'rectangle', x: 112, y: 112, width: 24, height: 24, fills: fill('#222222') }, card);
  const btn = add({ id: 'btn', name: 'Button', type: 'board', x: 120, y: 230, width: 120, height: 36, clipContent: true, fills: fill('#3366ff') }, card);
  const label = add({
    id: 'lbl', name: 'Buy', type: 'text', x: 164, y: 240, width: 40, height: 16, fills: fill('#ffffff'), characters: 'Buy', align: 'center',
    growType: 'fixed', textBounds: { x: 164, y: 240, width: 40, height: 16 }, fontSize: 14, fontWeight: '400', lineHeight: 1.2, verticalAlign: 'center',
  }, btn);
  return { ...f, screen, card, icon, btn, label };
}

/** A canvas factory whose contexts record every call; `decode` reports the PNG header's size. */
export function fakeCanvasFactory() {
  const canvases = [];
  const factory = {
    decode: async (bytes) => {
      const dv = (o) => ((bytes[o] * 256 + bytes[o + 1]) * 256 + bytes[o + 2]) * 256 + bytes[o + 3];
      return { width: dv(16), height: dv(20), source: { w: dv(16), h: dv(20) } };
    },
    create: (width, height) => {
      const calls = [];
      const ctx = new Proxy({}, {
        get: (_o, k) => {
          if (k === 'getImageData') return (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) });
          if (k === 'calls') return calls;
          return (...args) => { calls.push([k, ...args]); };
        },
        set: () => true,
      });
      const c = { width, height, ctx, calls, toBase64: () => `PNG${canvases.length}` };
      canvases.push(c);
      return c;
    },
  };
  return { factory, canvases };
}
