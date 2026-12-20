// Q-3 Empty space (SRS-17 FR-4). Pure.
import { cleanName, fmt, GUARD, overlap1d, r1, r2 } from './shared';
import { dead, framed, ownImage, paddings, qualityUnits, unitParts } from './quality';

/** FR-1.6, FR-4.1: B-1 checks this box on the vertical axis. */
function verticallyCentred(info) {
  const c = info.container;
  // a guard: box containers are at most 80 px high, so they are controls and never reach Q-3
  if (c?.kind === 'box') return true;
  if (c?.kind === 'flex' && c.axes.y) return true;
  const n = info.node;
  if (n.layout !== 'flex') return false;
  const column = n.dir === 'column' || n.dir === 'column-reverse';
  return column ? n.justifyContent === 'center' : n.alignItems === 'center';
}

const areaIn = (b, U) => Math.max(0, Math.min(b.x1, U.x1) - Math.max(b.x0, U.x0)) * Math.max(0, Math.min(b.y1, U.y1) - Math.max(b.y0, U.y0));

function run(ctx) {
  const t = ctx.tol.q3;
  const eps = ctx.tol.eps;
  for (const unit of qualityUnits(ctx, ['card', 'section'])) {
    const info = unit.info;
    if (info.children.length < 2) continue;
    if (!framed(ctx, info)) continue;
    if (verticallyCentred(info)) continue;
    const U = info.box;
    const parts = unitParts(ctx, unit);
    if (ownImage(info.node)) continue;
    if (parts.all.some((p) => ownImage(p.node) && areaIn(p.box, U) >= t.image * U.w * U.h - GUARD)) continue;
    const row = (info.parent?.children ?? []).some(
      (s) =>
        s !== info &&
        !s.rotated &&
        s.node.type !== 'text' &&
        Math.abs(s.box.h - U.h) <= t.equalHeight + GUARD &&
        Math.abs(s.box.y0 - U.y0) <= t.equalHeight + GUARD &&
        overlap1d(s.box.x0, s.box.x1, U.x0, U.x1) <= eps,
    );
    if (row) continue;
    const pad = paddings(ctx, unit);
    if (!pad) continue;
    if (pad.top < -eps || pad.bottom < -eps) continue;
    const tp = Math.max(0, pad.top);
    const bt = Math.max(0, pad.bottom);
    if (!dead(t.slack, tp, bt, t.factor)) continue;

    const below = bt > tp;
    const delta = Math.abs(bt - tp);
    const h = U.h - delta;
    const name = cleanName(info.node);
    const limit = r1(t.factor * Math.min(tp, bt) + t.slack);
    let fix;
    if (info.node.layout) {
      fix = { action: 'sizing', shapeId: unit.id, height: r1(h), text: 'Set its height to fit the content' };
    } else {
      const moves = [];
      if (!below) for (const p of parts.content) moves.push({ shapeId: p.node.id, dx: 0, dy: -r1(delta) });
      for (const p of parts.background) if (p.box.y1 > U.y0 + h + eps) moves.push({ shapeId: p.node.id, dx: 0, dy: 0, height: r1(p.box.h - delta) });
      fix = {
        action: 'height',
        shapeId: unit.id,
        height: r1(h),
        ...(moves.length ? { moves } : {}),
        text: below ? `Set its height to ${fmt(h)} px` : `Move the content ${fmt(delta)} px up and set the height to ${fmt(h)} px`,
      };
    }
    ctx.report({
      rule: 'Q-3',
      variant: below ? 'below' : 'above',
      level: 'warning',
      unitLevel: false,
      shapes: [info],
      measured: { kind: 'empty', top: r1(tp), bottom: r1(bt), side: below ? 'below' : 'above' },
      limit,
      excess: r2((Math.max(tp, bt) - limit) / limit),
      keyNumbers: { lengths: [tp, bt] },
      message: below
        ? `"${name}" has ${fmt(bt)} px of empty space below its content and ${fmt(tp)} px above`
        : `"${name}" has ${fmt(tp)} px of empty space above its content and ${fmt(bt)} px below`,
      fix,
    });
  }
}

export const q3 = {
  id: 'Q-3',
  name: 'Empty space',
  levels: ['warning'],
  need: ['text', 'textBounds', 'layout', 'strokes'],
  siblings: false,
  run,
};
