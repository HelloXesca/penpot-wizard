// What is painted at a point of a screen (SRS-28 FR-1). Pure. Shared by Q-11 and Q-12.
// Same stack rules as B-4's backgroundUnder (b4Contrast.js), for any point, with one difference:
// a shape whose children were not read gives 'unread' (D-6), never its own fill.
import { blend, parseColour } from '../colourMath';

const OPAQUE = 0.999;
const UNKNOWN_TYPES = new Set(['path', 'boolean', 'svg-raw', 'image']);

export const OUTSIDE = Object.freeze({ kind: 'outside' });
export const UNKNOWN = Object.freeze({ kind: 'unknown' });
export const UNREAD = Object.freeze({ kind: 'unread' });

const validHex = (v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : null);
const isCut = (n) => n.cut === 'cap' || n.cut === 'time' || n.cut === 'depth' || n.cut === 'context';

/** Seam.sameColour: every channel within `tol` (0..255). */
export const sameColour = (a, b, tol) => Math.abs(a.r - b.r) <= tol && Math.abs(a.g - b.g) <= tol && Math.abs(a.b - b.b) <= tol;

/** The box of a shape that is seen: its box cut by the boards above that clip. */
export function visBox(info) {
  const b = info.box;
  const c = info.clip;
  if (!c) return b;
  const x0 = Math.max(b.x0, c.x0);
  const y0 = Math.max(b.y0, c.y0);
  const x1 = Math.min(b.x1, c.x1);
  const y1 = Math.min(b.y1, c.y1);
  return { x0, y0, x1, y1, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

/** The screen unit a shape is in, or null (the page, or a shape drawn straight on the page). */
export function screenOf(info) {
  for (let u = info.unit; u; u = u.parent) if (u.role === 'screen') return u;
  return null;
}

/**
 * The painters of the screen of `info`, bottom first: every shape that can paint (not a text, not a
 * group, with a fill) and every board or group whose children were not read. Cached per screen.
 * `cut` is true when a part of the screen was not read; the rules then leave the screen alone.
 */
export function sceneOf(ctx, info) {
  const screen = screenOf(info);
  if (!screen) return null;
  let scenes = ctx.cache.get('paint:scenes');
  if (!scenes) {
    scenes = new Map();
    ctx.cache.set('paint:scenes', scenes);
  }
  let scene = scenes.get(screen.id);
  if (scene) return scene;
  const root = screen.info;
  const painters = [];
  let cut = false;
  const masked = new Set();
  const order = ctx.index.order;
  for (let k = root.index; k < root.index + root.count && k < order.length; k += 1) {
    const e = order[k];
    const n = e.node;
    if (isCut(n)) cut = true;
    const under = !!e.parent && masked.has(e.parent);
    if (n.masked || under) masked.add(e);
    const unread = !!n.unread && (n.type === 'board' || n.type === 'group');
    if (unread || (n.type !== 'text' && n.type !== 'group' && (n.fills ?? []).length > 0)) painters.push({ e, vb: visBox(e), unknown: under || !!n.masked });
  }
  scene = { screen: root, box: root.box, painters, cut, pageBackground: validHex(ctx.pageBackground) };
  scenes.set(screen.id, scene);
  return scene;
}

const inside = (b, x, y) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;

/**
 * The colour seen at (x, y) of a scene: { kind: 'colour', colour, owner } where `owner` is the top
 * shape that paints there (null: the page), or OUTSIDE (not in the screen), UNKNOWN (a gradient,
 * an image, a path, a blend, a rotated or masked shape) or UNREAD (a shape whose children were not read).
 * `top`: only shapes with an index up to `top` paint (to ask what a shape itself shows).
 */
export function paintAt(scene, x, y, top = Infinity, minOpacity = 0.01) {
  if (!inside(scene.box, x, y)) return OUTSIDE;
  const layers = [];
  let owner = null;
  let base = null;
  for (let k = scene.painters.length - 1; k >= 0 && !base; k -= 1) {
    const { e, unknown } = scene.painters[k];
    if (e.index > top) continue;
    if (!inside(e.box, x, y) || (e.clip && !inside(e.clip, x, y))) continue;
    const n = e.node;
    // D-6: a shape whose children were not read is known only when its own fill is one opaque colour (as B-4 takes it)
    if (n.unread && !ownColour(e)) return UNREAD;
    if (unknown || e.rotated || e.blend || UNKNOWN_TYPES.has(n.type)) return UNKNOWN;
    if (n.type === 'ellipse') {
      const rx = e.box.w / 2;
      const ry = e.box.h / 2;
      const dx = (x - (e.box.x0 + rx)) / (rx || 1);
      const dy = (y - (e.box.y0 + ry)) / (ry || 1);
      if (dx * dx + dy * dy > 1) continue;
    }
    for (const f of n.fills) {
      if (f.kind !== 'solid') return UNKNOWN;
      const c = parseColour(f.color);
      if (!c) return UNKNOWN;
      const alpha = (Number.isFinite(f.opacity) ? f.opacity : 1) * e.opacity;
      if (alpha <= minOpacity) continue;
      if (!owner) owner = e;
      if (alpha >= OPAQUE) { base = c; break; }
      layers.push({ colour: c, alpha });
    }
  }
  if (!base) {
    if (!scene.pageBackground) return UNKNOWN;
    base = parseColour(scene.pageBackground);
  }
  let colour = base;
  for (let i = layers.length - 1; i >= 0; i -= 1) colour = blend(layers[i].colour, layers[i].alpha, colour);
  return { kind: 'colour', colour, owner };
}

/** The colour of a shape's own fill when it is one opaque solid colour, else null. */
export function ownColour(info) {
  const n = info.node;
  if (info.rotated || info.blend || UNKNOWN_TYPES.has(n.type) || n.type === 'text' || n.type === 'group' || n.type === 'ellipse') return null;
  const fills = n.fills ?? [];
  if (!fills.length) return null;
  const layers = [];
  for (const f of fills) {
    if (f.kind !== 'solid') return null;
    const c = parseColour(f.color);
    if (!c) return null;
    const alpha = (Number.isFinite(f.opacity) ? f.opacity : 1) * info.opacity;
    if (alpha >= OPAQUE) {
      let colour = c;
      for (let i = layers.length - 1; i >= 0; i -= 1) colour = blend(layers[i].colour, layers[i].alpha, colour);
      return colour;
    }
    layers.push({ colour: c, alpha });
  }
  return null;
}

/** A stroke that can be seen against `colour` (an unknown stroke colour counts), or a shadow of the kinds given. */
export function separates(info, colour, tol, { inner = true } = {}) {
  const n = info.node;
  for (const s of n.strokes ?? []) {
    if (!(s.width > 0) || (Number.isFinite(s.opacity) ? s.opacity : 1) * info.opacity < tol.strokeMin) continue;
    const c = s.color ? parseColour(s.color) : null;
    if (!c || !colour || !sameColour(c, colour, tol.colour)) return true;
  }
  for (const s of n.shadows ?? []) if (inner || !s.inner) return true;
  return false;
}
