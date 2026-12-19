// B-4 Text contrast (SRS-15 FR-11). Pure.
import { blend, composite, contrast, nearestPassingColour, parseColour, passes, toHex } from '../colourMath';
import { containsPoint, labelOf, r1, r2 } from './shared';

const OPAQUE = 0.999;
export const UNKNOWN = Symbol('unknown');
const OPAQUE_TYPES = new Set(['path', 'boolean', 'svg-raw', 'image']);

const validHex = (v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : null);

/** What is painted under the centre of a text: { base, layers } or UNKNOWN (FR-11.2). */
export function backgroundUnder(ctx, info) {
  const px = (info.box.x0 + info.box.x1) / 2;
  const py = (info.box.y0 + info.box.y1) / 2;
  const layers = [];
  let base = null;
  for (let k = info.index - 1; k >= 0 && !base; k -= 1) {
    const e = ctx.index.order[k];
    const n = e.node;
    if (!containsPoint(e.box, px, py) || (e.clip && !containsPoint(e.clip, px, py))) continue;
    const fills = n.fills ?? [];
    if (n.unread && (n.type === 'board' || n.type === 'group')) {
      const solid = fills.some((f) => f.kind === 'solid' && (Number.isFinite(f.opacity) ? f.opacity : 1) * e.opacity >= OPAQUE);
      if (!solid) return UNKNOWN;
    }
    if (n.type === 'text' || n.type === 'group' || !fills.length) continue;
    if (e.rotated || e.blend || OPAQUE_TYPES.has(n.type)) return UNKNOWN;
    if (n.type === 'ellipse') {
      const rx = e.box.w / 2;
      const ry = e.box.h / 2;
      const dx = (px - (e.box.x0 + rx)) / (rx || 1);
      const dy = (py - (e.box.y0 + ry)) / (ry || 1);
      if (dx * dx + dy * dy > 1) continue;
    }
    for (const f of fills) {
      if (f.kind !== 'solid') return UNKNOWN;
      const c = parseColour(f.color);
      if (!c) return UNKNOWN;
      const alpha = (Number.isFinite(f.opacity) ? f.opacity : 1) * e.opacity;
      layers.push({ colour: c, alpha });
      if (alpha >= OPAQUE) { base = { colour: c, source: 'shape' }; break; }
    }
  }
  if (!base) {
    for (let p = info.parent; p; p = p.parent) if (p.node.cut === 'cap' || p.node.cut === 'time' || p.node.cut === 'depth') return UNKNOWN;
    const bg = validHex(ctx.pageBackground);
    base = { colour: parseColour(bg ?? '#ffffff'), source: bg ? 'page' : 'default' };
  } else {
    layers.pop();
  }
  return { base, layers: layers.reverse() };
}

const hasMaskedAncestor = (info) => {
  for (let p = info.parent; p; p = p.parent) if (p.node.masked) return true;
  return false;
};

export const b4 = {
  id: 'B-4',
  name: 'Text contrast',
  levels: ['warning'],
  need: ['text'],
  siblings: false,
  run(ctx) {
    const t = ctx.tol.b4;
    let seen = 0;
    for (const info of ctx.index.order) {
      const n = info.node;
      if (n.type !== 'text' || !info.inScope) continue;
      seen += 1;
      if (seen > t.maxTexts) { ctx.skip('contrastCap'); continue; }
      if (n.mixedUnknown) continue;
      if (!Number.isFinite(n.fontSize)) { ctx.skip('contrastUnknown'); continue; }
      const fill = n.fills?.[0];
      if (!fill || fill.kind !== 'solid' || info.blend || hasMaskedAncestor(info)) { ctx.skip('contrastUnknown'); continue; }
      const fg0 = parseColour(fill.color);
      const bgInfo = fg0 ? backgroundUnder(ctx, info) : UNKNOWN;
      if (bgInfo === UNKNOWN) { ctx.skip('contrastUnknown'); continue; }
      const alpha = (Number.isFinite(fill.opacity) ? fill.opacity : 1) * info.opacity;
      const bg = composite(bgInfo.base.colour, bgInfo.layers);
      const fg = blend(fg0, alpha, bg);
      const weight = Number.isFinite(n.fontWeight) ? n.fontWeight : 400;
      const large = n.fontSize >= t.largePx || (weight >= t.boldWeight && n.fontSize >= t.largeBoldPx);
      const need = large ? t.large : t.normal;
      if (passes(need, fg, bg)) continue;
      const ratio = Math.min(Math.floor(contrast(fg, bg) * 100 + 1e-9) / 100, r2(need - 0.01));
      const fix = nearestPassingColour(fg0, bg, need, alpha);
      const bgHex = toHex(bg);
      ctx.report({
        rule: 'B-4',
        variant: 'contrast',
        unitLevel: false,
        level: 'warning',
        shapes: [info],
        measured: {
          ratio,
          threshold: need,
          colour: toHex(fg0),
          background: bgHex,
          backgroundSource: bgInfo.base.source,
          fontSize: r1(n.fontSize),
          fontWeight: weight,
          large,
          alpha: r2(alpha),
        },
        limit: need,
        excess: r2((need - ratio) / need),
        fix: { action: 'colour', shapeId: n.id, value: fix.colour, text: `Use ${fix.colour}` },
        keyNumbers: { ratios: [ratio, need] },
        message: `"${labelOf(n)}" has contrast ${ratio} : 1 on ${bgHex}; it needs ${need} : 1`,
      });
    }
  },
};
