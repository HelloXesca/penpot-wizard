// B-2 Nearly aligned edges (SRS-15 FR-3). Pure.
import { buttonsOf } from './containers';
import { GUARD, differs, fmt, labelOf, listNames, mode, moveWord, overlap1d, r1, r2, same, siblingGroups } from './shared';

const KINDS = {
  x: [['left', (b) => b.x0], ['centre', (b) => (b.x0 + b.x1) / 2], ['right', (b) => b.x1]],
  y: [['top', (b) => b.y0], ['middle', (b) => (b.y0 + b.y1) / 2], ['bottom', (b) => b.y1]],
};
const WORDS = { left: 'Left edges', right: 'Right edges', top: 'Top edges', bottom: 'Bottom edges', centre: 'Horizontal centres', middle: 'Vertical centres' };
const FREE = { left: ['right', 'centre'], right: ['left', 'centre'], center: ['left', 'right'] };

/** Edge kinds a shape does not compare: an auto-width text's free edges (FR-3.1). */
function freeEdges(info) {
  const n = info.node;
  if (n.type !== 'text' || n.growType !== 'auto-width') return [];
  return FREE[n.align === 'center' ? 'center' : n.align === 'right' ? 'right' : 'left'];
}

export const b2 = {
  id: 'B-2',
  name: 'Nearly aligned edges',
  levels: ['warning'],
  need: ['text', 'layout', 'component'],
  siblings: true,
  run(ctx) {
    const { near } = ctx.tol.b2;
    const eps = ctx.tol.eps;
    for (const { parent, cands } of siblingGroups(ctx)) {
      const skipPairs = new Set();
      for (const p of buttonsOf(ctx, parent)) {
        skipPairs.add(p.text.node.id + '|' + p.box.node.id);
        skipPairs.add(p.box.node.id + '|' + p.text.node.id);
      }
      // a case-1 box: its text and icon sit on its background rectangles on purpose
      const own = parent.container?.kind === 'box' ? parent.container : null;
      for (const bg of own?.backgrounds ?? []) {
        for (const part of [own.text, own.icon]) {
          if (!part) continue;
          skipPairs.add(part.node.id + '|' + bg.node.id);
          skipPairs.add(bg.node.id + '|' + part.node.id);
        }
      }
      const free = new Map(cands.map((c) => [c, freeEdges(c)]));
      for (const axis of ['x', 'y']) {
        const kinds = KINDS[axis];
        const kept = new Map(); // edge kind -> [{ a, b, diff }]
        for (let i = 0; i < cands.length; i += 1) {
          for (let j = i + 1; j < cands.length; j += 1) {
            const a = cands[i];
            const b = cands[j];
            if (skipPairs.has(a.node.id + '|' + b.node.id)) continue;
            const va = kinds.map(([, f]) => f(a.box));
            const vb = kinds.map(([, f]) => f(b.box));
            if (va.some((v, k) => same(v, vb[k], eps))) continue;
            let best = null;
            kinds.forEach(([name], k) => {
              if (free.get(a).includes(name) || free.get(b).includes(name)) return;
              const diff = Math.abs(va[k] - vb[k]);
              if (differs(va[k], vb[k], eps) && diff <= near + GUARD && (!best || diff < best.diff - GUARD)) best = { name, diff };
            });
            if (!best) continue;
            if (!(a.inScope || b.inScope) && parent.node.scope === 'chain') continue;
            if (!neighbours(cands, a, b, axis, eps)) continue;
            if (!kept.has(best.name)) kept.set(best.name, []);
            kept.get(best.name).push({ a, b, diff: best.diff });
          }
        }
        for (const [name, pairs] of kept) report(ctx, axis, name, kinds.find(([k]) => k === name)[1], pairs, eps);
      }
    }
  },
};

/** FR-3.3: `a` and `b` are neighbours unless another shape sits between them on the other axis. */
function neighbours(cands, a, b, axis, eps) {
  const [lo, hi] = axis === 'x' ? ['y0', 'y1'] : ['x0', 'x1'];
  const [plo, phi] = axis === 'x' ? ['x0', 'x1'] : ['y0', 'y1'];
  if (overlap1d(a.box[lo], a.box[hi], b.box[lo], b.box[hi]) > eps) return true;
  const [up, down] = a.box[lo] <= b.box[lo] ? [a, b] : [b, a];
  const h0 = Math.min(a.box[plo], b.box[plo]);
  const h1 = Math.max(a.box[phi], b.box[phi]);
  return !cands.some(
    (c) =>
      c !== a && c !== b &&
      c.box[lo] >= up.box[hi] - eps && c.box[hi] <= down.box[lo] + eps &&
      overlap1d(c.box[plo], c.box[phi], h0, h1) > eps,
  );
}

function report(ctx, axis, name, edge, pairs, eps) {
  // connected components of the kept pairs
  const comp = new Map();
  const find = (x) => { while (comp.get(x) !== x) x = comp.get(x); return x; };
  for (const { a, b } of pairs) {
    for (const s of [a, b]) if (!comp.has(s)) comp.set(s, s);
    comp.set(find(a), find(b));
  }
  const groups = new Map();
  for (const s of comp.keys()) {
    const r = find(s);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(s);
  }
  const clusters = [];
  for (const all of groups.values()) {
    // split a chain of near-misses so that no group spans more than `near`
    const sorted = [...all].sort((p, q) => edge(p.box) - edge(q.box) || p.index - q.index);
    let cur = [];
    for (const m of sorted) {
      if (cur.length && edge(m.box) - edge(cur[0].box) > ctx.tol.b2.near + GUARD) { clusters.push(cur); cur = []; }
      cur.push(m);
    }
    clusters.push(cur);
  }
  for (const group of clusters) {
    const members = group.sort((p, q) => p.index - q.index);
    const values = members.map((m) => edge(m.box));
    if (Math.max(...values) - Math.min(...values) <= eps + GUARD) continue;
    const target = mode(values, eps);
    const span = Math.max(...values) - Math.min(...values);
    const sortedValues = [...values].sort((p, q) => p - q);
    const steps = sortedValues.slice(1).map((v, k) => v - sortedValues[k]).filter((d) => d > eps + GUARD);
    const minDiff = Math.min(...steps, span);
    const moves = members
      .map((m, k) => ({ m, d: target - values[k] }))
      .filter(({ d }) => differs(d, 0, eps))
      .map(({ m, d }) => ({ shapeId: m.node.id, dx: axis === 'x' ? r1(d) : 0, dy: axis === 'y' ? r1(d) : 0, label: labelOf(m.node) }));
    const key = axis === 'x' ? 'dx' : 'dy';
    const first = moves[0];
    if (!first) continue;
    const list = moves.slice(0, 3).map((m) => `"${m.label}" ${fmt(Math.abs(m[key]))} px ${moveWord(m.dx, m.dy)}`);
    const range = r1(minDiff) === r1(span) ? `${fmt(minDiff)} px apart` : `${fmt(minDiff)} to ${fmt(span)} px apart`;
    ctx.report({
      rule: 'B-2',
      variant: name,
      level: 'warning',
      shapes: members,
      ownerIds: members.map((m) => m.node.id),
      measured: { edge: name, values: values.map(r1), min: r1(minDiff), max: r1(span) },
      limit: ctx.tol.b2.near,
      excess: r2(span / ctx.tol.b2.near),
      fix: {
        action: 'align',
        shapeId: first.shapeId,
        [key]: first[key],
        value: r1(target),
        moves: moves.map(({ shapeId, dx, dy }) => ({ shapeId, dx, dy })),
        text: `Align them (move ${list.join(', ')}${moves.length > 3 ? ` and ${moves.length - 3} more` : ''})`,
      },
      keyNumbers: { lengths: [...members].sort((p, q) => (p.node.id < q.node.id ? -1 : 1)).map((m) => edge(m.box) - target) },
      message: `${WORDS[name]} of ${listNames(members.map((m) => labelOf(m.node)))} are ${range}`,
    });
  }
}
