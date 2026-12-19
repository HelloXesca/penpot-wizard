// B-7 Visual balance (SRS-15 FR-14). Pure. Judged from the unit's summary only (FR-19.3).
import { GUARD, cleanName, r0, r2 } from './shared';
import { summariesOf, unitsOf } from './parts';

/** Lean Balance.moment_eq_summary: x relative to the unit's left edge. */
export const moment = (W, sumW, sumWX) => 2 * sumWX - W * sumW;
/** Lean Balance.offBalance. */
export const offBalance = (limit, m) => m > limit || -m > limit;

const ROLES = ['screen', 'section', 'card'];

function measure(unit, tol) {
  const sum = unit.info.summary.p4;
  const { w: W, h: H, x0, y0 } = unit.info.box;
  if (!sum || !(W > 0) || !(H > 0) || H / W > tol.maxAspect + GUARD || !(sum.w > 0) || sum.n < tol.minShapes) return null;
  const m = moment(W, sum.w, sum.wx - x0 * sum.w);
  const limit = 2 * tol.x * W * sum.w;
  const aspect = H / W;
  const yBar = (sum.wy / sum.w - y0) / H;
  return { sum, m, limit, W, H, offset: (m / (2 * W * sum.w)) * 100, yBar, y: unit.role !== 'section' && aspect >= tol.minAspectY - GUARD };
}

function run(ctx) {
  const tol = ctx.tol.b7;
  summariesOf(ctx);
  for (const u of unitsOf(ctx, ROLES)) {
    const q = measure(u, tol);
    if (!q) continue;
    const heaviest = q.sum.top.map((t) => t.info);
    const names = heaviest.map((i) => `"${cleanName(i.node)}"`);
    const fix = { action: 'none', text: `The heaviest shapes are ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]}` };
    if (offBalance(q.limit + GUARD, q.m)) {
      const side = q.m < 0 ? 'left' : 'right';
      const off = Math.abs(q.offset);
      ctx.report({
        rule: 'B-7', variant: 'x', level: 'hint', shapes: heaviest, container: u.info, ownerIds: [u.id], unitLevel: true,
        measured: { axis: 'x', offset: r2(off), side, weights: q.sum.n },
        limit: tol.x * 100,
        excess: r2((off - tol.x * 100) / (tol.x * 100)),
        fix,
        keyNumbers: { ratios: [off] },
        message: `"${u.name}" is heavy on the ${side}: its centre of mass is ${r0(off)}% ${side} of the middle`,
      });
    }
    if (q.y && (q.yBar < tol.yMin - GUARD || q.yBar > tol.yMax + GUARD)) {
      const side = q.yBar < tol.yMin ? 'top' : 'bottom';
      const off = Math.abs(q.yBar - 0.5) * 100;
      const lim = (side === 'top' ? 0.5 - tol.yMin : tol.yMax - 0.5) * 100;
      ctx.report({
        rule: 'B-7', variant: 'y', level: 'hint', shapes: heaviest, container: u.info, ownerIds: [u.id], unitLevel: true,
        measured: { axis: 'y', offset: r2(off), side, weights: q.sum.n },
        limit: r2(lim),
        excess: r2((off - lim) / lim),
        fix,
        keyNumbers: { ratios: [off] },
        message: `"${u.name}" is heavy at the ${side}: its centre of mass is ${r0(off)}% from the middle`,
      });
    }
  }
}

export const b7 = {
  id: 'B-7',
  name: 'Balance',
  levels: ['hint'],
  need: ['text'],
  siblings: false,
  run,
  unitScores(unit, ctx) {
    if (!ROLES.includes(unit.role)) return null;
    const q = measure(unit, ctx.tol.b7);
    return q ? { x: r2(q.offset), y: r2(q.yBar * 100), weight: r0(q.sum.w) } : null;
  },
};
