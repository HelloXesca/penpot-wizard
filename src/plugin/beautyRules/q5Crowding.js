// Q-5 Crowded neighbours (SRS-17 FR-6). Pure.
import { textContentBox } from './containers';
import { cleanName, fmt, labelOf, overlap1d, r1, r2 } from './shared';
import { crowded, underIcon, visibleBoxes } from './quality';

/** N-31: is this edge of a visible box known? The free edge of a fixed text without measures is not. */
function known(v, side) {
  const n = v.info.node;
  if (n.type !== 'text') return true;
  if (n.growType === 'auto-width' || textContentBox(n).source === 'line-box') return true;
  if (side === 'left') return !v.box.freeLeft;
  if (side === 'right') return !v.box.freeRight;
  if (n.growType === 'auto-height') return true;
  const va = n.verticalAlign ?? 'top';
  return side === 'top' ? va === 'top' : va === 'bottom';
}

const inControl = (info) => {
  for (let u = info.unit; u; u = u.parent) if (u.role === 'control') return true;
  return false;
};

function run(ctx) {
  const t = ctx.tol.q5;
  const eps = ctx.tol.eps;
  for (const parent of ctx.index.order) {
    const n = parent.node;
    if (n.isPage) continue;
    if (!(parent.inScope || (n.scope === 'chain' && parent.children.some((c) => c.inScope)))) continue;
    if (n.cut === 'cap' || n.cut === 'time' || n.cut === 'depth' || n.unread || underIcon(parent)) continue;
    const kids = parent.children.filter((c) => !c.rotated);
    if (kids.length < 2 || kids.length > t.maxChildren) continue;
    const vis = [];
    kids.forEach((k, pi) => {
      for (const v of visibleBoxes(ctx, k, t.levels)) vis.push({ ...v, part: k, pi });
    });
    if (vis.length > t.maxChildren) continue;
    const lo = inControl(parent) ? t.loControl : t.lo;

    // FR-6.1, FR-6.2, FR-6.3: the crowded pairs, the smallest gap per pair of parts
    const best = new Map();
    for (let i = 0; i < vis.length; i += 1) {
      for (let j = i + 1; j < vis.length; j += 1) {
        const A = vis[i];
        const B = vis[j];
        if (A.pi === B.pi || !(A.framed || B.framed)) continue;
        if (n.scope === 'chain' && !A.part.inScope && !B.part.inScope) continue;
        for (const axis of ['x', 'y']) {
          const [a0, a1, c0, c1] = axis === 'x' ? ['x0', 'x1', 'y0', 'y1'] : ['y0', 'y1', 'x0', 'x1'];
          if (!(overlap1d(A.box[c0], A.box[c1], B.box[c0], B.box[c1]) > eps)) continue;
          const [a, b] = A.box[a0] <= B.box[a0] ? [A, B] : [B, A];
          const g = b.box[a0] - a.box[a1];
          if (!crowded(eps, lo, g)) continue;
          if (!known(a, axis === 'x' ? 'right' : 'bottom') || !known(b, axis === 'x' ? 'left' : 'top')) continue;
          const s0 = Math.max(a.box[c0], b.box[c0]);
          const s1 = Math.min(a.box[c1], b.box[c1]);
          const between = vis.some((c) => c !== a && c !== b && overlap1d(c.box[c0], c.box[c1], s0, s1) > eps && c.box[a0] >= a.box[a1] - eps && c.box[a1] <= b.box[a0] + eps);
          if (between) continue;
          const key = `${Math.min(a.pi, b.pi)}:${Math.max(a.pi, b.pi)}`;
          const old = best.get(key);
          if (!old || g < old.g - eps) best.set(key, { a, b, g, axis });
        }
      }
    }
    if (!best.size) continue;
    let found = [...best.values()].sort((p, q) => p.a.box.y0 - q.a.box.y0 || p.a.box.x0 - q.a.box.x0 || p.a.info.index - q.a.info.index || p.b.info.index - q.b.info.index);

    // FR-6.4, N-32: the crowded pairs of one flex parent give one finding
    const name = cleanName(n);
    const inLayout = (f) => !!n.layout && f.a.part.managed && f.b.part.managed;
    const flex = found.filter(inLayout);
    if (flex.length > 1) {
      const m = flex.reduce((x, y) => (y.g < x.g - eps ? y : x));
      m.pairs = flex.length;
      found = found.filter((f) => !inLayout(f) || f === m);
    }

    // a part that an earlier pair moves is not where it was: the later fix adds that move (applied one after the other they add up)
    const shifted = new Map();
    const shiftOf = (part, axis) => shifted.get(`${part.node.id}:${axis}`) ?? 0;
    for (const f of found) {
      const { a, b, g, axis } = f;
      const d = Math.max(0, lo - (g + shiftOf(b.part, axis) - shiftOf(a.part, axis)));
      if (!inLayout(f)) shifted.set(`${b.part.node.id}:${axis}`, shiftOf(b.part, axis) + d);
      const mover = b.part;
      const mv = { shapeId: mover.node.id, dx: axis === 'x' ? r1(d) : 0, dy: axis === 'y' ? r1(d) : 0 };
      const fix = inLayout(f)
        ? { action: 'gap', shapeId: n.id, value: lo, text: `Set the gap of "${name}" to at least ${lo} px` }
        : { action: 'move', ...mv, value: lo, moves: [mv], text: `Leave at least ${lo} px between them (move "${labelOf(mover.node)}" ${fmt(d)} px ${axis === 'x' ? 'right' : 'down'})` };
      ctx.report({
        rule: 'Q-5',
        variant: axis,
        level: 'warning',
        unitLevel: false,
        shapes: [a.info, b.info],
        container: parent,
        ownerIds: [n.id],
        measured: { kind: 'crowded', axis, gap: r1(g), lo, ...(f.pairs ? { pairs: f.pairs } : {}) },
        limit: lo,
        excess: r2((lo - g) / lo),
        keyNumbers: { lengths: [g] },
        message: `"${labelOf(a.info.node)}" is ${fmt(g)} px from "${labelOf(b.info.node)}"`,
        fix,
      });
    }
  }
}

export const q5 = {
  id: 'Q-5',
  name: 'Crowded neighbours',
  levels: ['warning'],
  need: ['text', 'textBounds', 'layout', 'strokes'],
  siblings: true,
  run,
};
