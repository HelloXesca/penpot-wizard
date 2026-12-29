// B-3 Almost even spacing (SRS-15 FR-4). Pure.
import { cleanName, differs, fmt, GUARD, mode, overlap1d, r1, r2, siblingGroups } from './shared';
import { touchingOf } from './q11MergedSurfaces';

/**
 * FR-4.1: rows (axis 'x') or columns (axis 'y') of shapes that share a band across and do not
 * overlap along. Greedy, in a fixed order. Exported for the rules that need rows (B-6, B-10).
 */
export function findRows(cands, axis, eps) {
  const [a0, a1, c0, c1] = axis === 'x' ? ['x0', 'x1', 'y0', 'y1'] : ['y0', 'y1', 'x0', 'x1'];
  const sorted = [...cands].sort((p, q) => p.box[c0] - q.box[c0] || p.box[a0] - q.box[a0] || p.index - q.index);
  const rows = [];
  for (const s of sorted) {
    const row = rows.find(
      (r) =>
        overlap1d(r.lo, r.hi, s.box[c0], s.box[c1]) > eps &&
        r.members.every((m) => overlap1d(m.box[a0], m.box[a1], s.box[a0], s.box[a1]) <= eps),
    );
    if (row) {
      row.members.push(s);
      row.lo = Math.max(row.lo, s.box[c0]);
      row.hi = Math.min(row.hi, s.box[c1]);
    } else {
      rows.push({ members: [s], lo: s.box[c0], hi: s.box[c1] });
    }
  }
  return rows.map((r) => r.members.sort((p, q) => p.box[a0] - q.box[a0] || p.index - q.index));
}

/** SRS-28 FR-8.7: are two neighbours of the row that touch now a pair of Q-11's touching cards? Only asked when Q-11 runs. */
const touchingCards = (ctx, row) => {
  if (!ctx.active.has('Q-11')) return false;
  const { mates } = touchingOf(ctx);
  return row.some((m, i) => i > 0 && !!mates.get(m)?.some((o) => o.info === row[i - 1]));
};

const PLURAL = { text: 'texts', board: 'boards', rectangle: 'rectangles', ellipse: 'ellipses', group: 'groups', path: 'paths', image: 'images' };

export const b3 = {
  id: 'B-3',
  name: 'Almost even spacing',
  levels: ['warning'],
  need: ['text', 'layout', 'component'],
  siblings: true,
  run(ctx) {
    const t = ctx.tol.b3;
    const eps = ctx.tol.eps;
    for (const { parent, cands } of siblingGroups(ctx)) {
      for (const axis of ['x', 'y']) {
        const [a0, a1] = axis === 'x' ? ['x0', 'x1'] : ['y0', 'y1'];
        for (const row of findRows(cands, axis, eps)) {
          if (row.length < t.minCount) continue;
          if (parent.node.scope === 'chain' && !row.some((m) => m.inScope)) continue;
          const gaps = row.slice(1).map((m, i) => m.box[a0] - row[i].box[a1]);
          const lo = Math.min(...gaps);
          const hi = Math.max(...gaps);
          const tol = Math.max(t.minTol, t.frac * lo);
          if (!(differs(hi, lo, eps) && hi - lo <= tol + GUARD)) continue;
          let value = mode(gaps, eps);
          // SRS-28: never advise making two cards of one colour touch
          if (value <= ctx.tol.q11.near && touchingCards(ctx, row)) value = ctx.tol.q11.gap;
          const types = new Set(row.map((m) => m.node.type));
          const noun = types.size === 1 ? PLURAL[[...types][0]] ?? `${[...types][0]}s` : 'shapes';
          const shown = gaps.slice(0, 6).map(fmt);
          const gapText = gaps.length > 6 ? `${shown.join(', ')} and ${gaps.length - 6} more` : shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}` : shown[0];
          const first = row[0].box[a0];
          let pos = first;
          const moves = [];
          row.forEach((m, k) => {
            if (k > 0) {
              const d = pos - m.box[a0];
              if (differs(d, 0, eps)) moves.push({ shapeId: m.node.id, dx: axis === 'x' ? r1(d) : 0, dy: axis === 'y' ? r1(d) : 0 });
            }
            pos += m.box[a1] - m.box[a0] + value;
          });
          if (!moves.length) continue;
          const key = axis === 'x' ? 'dx' : 'dy';
          ctx.report({
            rule: 'B-3',
            variant: axis,
            level: 'warning',
            shapes: row,
            container: parent,
            ownerIds: row.map((m) => m.node.id),
            measured: { axis, gaps: gaps.map(r1), tol: r1(tol) },
            limit: r1(tol),
            excess: r2((hi - lo) / tol),
            fix: {
              action: 'spacing',
              value: r1(value),
              shapeId: moves[0].shapeId,
              [key]: moves[0][key],
              moves,
              text: `Use ${fmt(value)} px for all, or a flex layout with that gap`,
            },
            keyNumbers: { lengths: gaps },
            message: `Gaps between the ${row.length} ${noun} in "${cleanName(parent.node)}" are ${gapText} px`,
          });
        }
      }
    }
  },
};
