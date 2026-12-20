// Q-10 Nested corner radii (SRS-17 FR-11). Pure.
import { cleanName, containsBox, fmt, GUARD, r1, r2 } from './shared';
import { framed, insets, unitAbove, unitParts } from './quality';

/** Radius.ideal: the inner radius that is concentric with the outer one, `p` away. */
export const ideal = (rout, p) => (rout <= p ? 0 : rout - p);

/** Radius.pinched: the inner radius is larger than the concentric one by more than the slack. */
export const pinched = (slack, rin, rout, p) => ideal(rout, p) + slack < rin - GUARD;

/** D-3: the slack of Q-10 for an outer radius. */
export const radiusSlack = (t, rout) => Math.max(t.slackMin, rout * t.slackFrac);

const CORNERS = [['top-left', 'left', 'top'], ['top-right', 'right', 'top'], ['bottom-left', 'left', 'bottom'], ['bottom-right', 'right', 'bottom']];

const radiusOf = (info) => {
  const r = info.node.borderRadius;
  return Number.isFinite(r) && r > 0 ? r : 0;
};
const half = (info) => Math.min(info.box.w, info.box.h) / 2;

/** FR-11.1: the framed shape with a radius that this one sits in: its parent, else a background of its unit. */
function outerOf(ctx, info) {
  const eps = ctx.tol.eps;
  const p = info.parent;
  if (!p || p.node.isPage) return null;
  if (!p.rotated && radiusOf(p) > 0 && framed(ctx, p)) return p;
  const unit = p.unit;
  let best = null;
  for (const b of unitParts(ctx, unit).background) {
    if (b === info || b.rotated || !(radiusOf(b) > 0) || !framed(ctx, b) || !containsBox(b.box, info.box, eps)) continue;
    if (!best || b.box.w * b.box.h < best.box.w * best.box.h) best = b;
  }
  return best;
}

function run(ctx) {
  const t = ctx.tol.q10;
  const eps = ctx.tol.eps;
  for (const info of ctx.index.order) {
    const n = info.node;
    if (!info.inScope || n.isPage || n.type === 'text' || info.rotated) continue;
    const rin = radiusOf(info);
    if (!(rin > eps)) continue;
    if (rin >= half(info) - eps) continue; // a pill or a circle is a shape, not a corner
    if (unitAbove(info, 'icon')) continue;
    if (!framed(ctx, info)) continue;
    const outer = outerOf(ctx, info);
    if (!outer) continue;
    const rout = Math.min(radiusOf(outer), half(outer));
    const slack = radiusSlack(t, rout);
    const ins = insets(info.box, outer.box);
    let hit = null;
    for (const [corner, sx, sy] of CORNERS) {
      const a = ins[sx];
      const b = ins[sy];
      if (a < -eps || b < -eps || a > t.zone * rout + GUARD || b > t.zone * rout + GUARD) continue;
      const p = Math.max(0, Math.min(a, b));
      if (!pinched(slack, rin, rout, p)) continue;
      if (!hit || p > hit.p + eps) hit = { corner, p };
    }
    if (!hit) continue;
    const want = ideal(rout, hit.p);
    ctx.report({
      rule: 'Q-10',
      variant: 'radius',
      level: 'hint',
      unitLevel: false,
      shapes: [info],
      container: outer,
      measured: { kind: 'radius', inner: r1(rin), outer: r1(rout), away: r1(hit.p), ideal: r1(want), slack: r1(slack), corner: hit.corner },
      limit: r1(want + slack),
      excess: r2((rin - want - slack) / slack),
      keyNumbers: { lengths: [rin, rout, hit.p] },
      message: `"${cleanName(n)}" has radius ${fmt(rin)} px in "${cleanName(outer.node)}" (radius ${fmt(rout)} px, ${fmt(hit.p)} px away); concentric corners need ${fmt(want)} px`,
      fix: { action: 'radius', shapeId: n.id, value: r1(want), text: `Set its radius to ${fmt(want)} px` },
    });
  }
}
export const q10 = {
  id: 'Q-10',
  name: 'Nested corner radii',
  levels: ['hint'],
  need: ['radius', 'strokes'],
  siblings: false,
  run,
};
