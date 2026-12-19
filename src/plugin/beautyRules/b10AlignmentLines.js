// B-10 Alignment lines and the rule of thirds (SRS-15 FR-17). Pure.
import { GUARD, cleanName, containsBox, fmt, r1, r2, moveWord } from './shared';
import { summariesOf, unitsOf } from './parts';

/**
 * FR-17.2: the fewest lines that hold all values, each line taking the values within `tol` of its value.
 * Greedy from the value with the most neighbours (ties: the smallest). groups: indices into `values`, largest first.
 */
export function countLines(values, tol) {
  const left = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const groups = [];
  while (left.length) {
    let best = null;
    for (const c of left) {
      const hit = left.filter((o) => Math.abs(o.v - c.v) <= tol + GUARD);
      if (!best || hit.length > best.hit.length) best = { at: c.v, hit };
    }
    groups.push({ at: best.at, members: best.hit.map((h) => h.i) });
    for (const h of best.hit) left.splice(left.indexOf(h), 1);
  }
  return { lines: groups.length, groups };
}

const ROLES = ['screen', 'section', 'card'];

/** FR-17.1: the parts of a unit and the way they stack, or null. */
function partsOf(ctx, u) {
  const eps = ctx.tol.eps;
  const t = ctx.tol.b10;
  let kids = u.info.children.filter((c) => !c.managed && !c.rotated);
  if (kids.length > ctx.tol.b2.maxChildren) return null;
  const first = kids[0];
  if (first && kids.length > 1 && kids.slice(1).every((c) => containsBox(first.box, c.box, eps))) kids = kids.slice(1);
  if (kids.length < t.min) return null;
  const stacks = (axis) => {
    const [a0, a1] = axis === 'y' ? ['y0', 'y1'] : ['x0', 'x1'];
    const sorted = [...kids].sort((a, b) => a.box[a0] - b.box[a0] || a.index - b.index);
    return sorted.every((c, i) => i === 0 || c.box[a0] >= sorted[i - 1].box[a1] - eps - GUARD);
  };
  if (stacks('y')) return { kids, axis: 'column' };
  if (stacks('x')) return { kids, axis: 'row' };
  return null;
}

function analyse(ctx, u) {
  const key = 'b10:' + u.id;
  if (ctx.cache.has(key)) return ctx.cache.get(key);
  let out = null;
  const p = partsOf(ctx, u);
  if (p) {
    const { kids, axis } = p;
    const fams = (axis === 'column'
      ? [['left edge', (b) => b.x0, 'dx'], ['centre', (b) => (b.x0 + b.x1) / 2, 'dx'], ['right edge', (b) => b.x1, 'dx']]
      : [['top edge', (b) => b.y0, 'dy'], ['middle', (b) => (b.y0 + b.y1) / 2, 'dy'], ['bottom edge', (b) => b.y1, 'dy']]);
    let best = null;
    for (const [name, get, key2] of fams) {
      const vals = kids.map((k) => get(k.box));
      const c = countLines(vals, ctx.tol.b10.group);
      if (!best || c.lines < best.c.lines) best = { name, vals, c, key2 };
    }
    const n = kids.length;
    out = { kids, axis, family: best.name, vals: best.vals, c: best.c, key2: best.key2, n, lines: best.c.lines, order: 1 - (best.c.lines - 1) / (n - 1) };
  }
  ctx.cache.set(key, out);
  return out;
}

function run(ctx) {
  const t = ctx.tol.b10;
  for (const u of unitsOf(ctx, ROLES)) {
    const a = analyse(ctx, u);
    if (!a || !(a.order < t.score - GUARD)) continue;
    const main = a.c.groups[0];
    const target = a.c.groups[0].at;
    const loose = a.kids.filter((_, i) => !main.members.includes(i));
    const moves = loose.map((k) => ({ shapeId: k.node.id, dx: 0, dy: 0, [a.key2]: r1(target - a.vals[a.kids.indexOf(k)]) })).filter((m) => m[a.key2] !== 0);
    const alone = a.c.groups.filter((g) => g.members.length === 1).flatMap((g) => g.members).sort((x, y) => x - y).map((i) => a.kids[i]);
    const shapes = (alone.length ? alone : loose).slice(0, 6);
    const dist = (k) => Math.abs(a.vals[a.kids.indexOf(k)] - target);
    const named = (alone.length ? alone : loose).slice().sort((x, y) => dist(x) - dist(y) || x.index - y.index);
    const names = named.slice(0, 2).map((k) => `"${cleanName(k.node)}"`).join(', ');
    ctx.report({
      rule: 'B-10', variant: a.axis, level: 'hint', shapes, container: u.info, ownerIds: [u.id], unitLevel: true,
      measured: { n: a.n, lines: a.lines, order: r2(a.order), family: a.family },
      limit: t.score,
      excess: r2((t.score - a.order) / t.score),
      fix: { action: 'align', value: r1(target), ...(moves[0] ? { shapeId: moves[0].shapeId, [a.key2]: moves[0][a.key2] } : {}), moves, text: `Line up ${names} with the ${a.family} at ${fmt(target)} px` },
      keyNumbers: { ratios: [a.order], lengths: [a.lines] },
      message: `"${u.name}" uses ${a.lines} alignment lines for ${a.n} shapes`,
    });
  }
}

const b10 = {
  id: 'B-10',
  name: 'Alignment lines',
  levels: ['hint'],
  need: ['layout'],
  siblings: true,
  run,
  unitScores(unit, ctx) {
    if (!ROLES.includes(unit.role)) return null;
    const a = analyse(ctx, unit);
    return a ? { n: a.n, lines: a.lines, order: r2(a.order), family: a.family } : null;
  },
};

function runThirds(ctx) {
  const t = ctx.tol.b10;
  summariesOf(ctx);
  for (const u of unitsOf(ctx, ['screen', 'card'])) {
    const b = u.info.box;
    const sum = u.info.summary.p4;
    if (!(b.w > 0) || !(b.h > 0) || b.h / b.w < 0.5 - GUARD || b.h / b.w > 2 + GUARD || !sum.top.length) continue;
    const subject = sum.top[0].info;
    const share = (subject.box.w * subject.box.h) / (b.w * b.h);
    if (share < t.minShare || share > t.maxShare) continue;
    const diag = Math.hypot(b.w, b.h);
    const cx = (subject.box.x0 + subject.box.x1) / 2;
    const cy = (subject.box.y0 + subject.box.y1) / 2;
    const points = [1, 2].flatMap((i) => [1, 2].map((j) => [b.x0 + (b.w * i) / 3, b.y0 + (b.h * j) / 3]));
    const dist = (p) => Math.hypot(cx - p[0], cy - p[1]);
    const nearest = points.reduce((best, p) => (dist(p) < dist(best) ? p : best), points[0]);
    const dMin = dist(nearest);
    const dCentre = Math.hypot(cx - (b.x0 + b.x1) / 2, cy - (b.y0 + b.y1) / 2);
    if (!(dMin > t.thirds * diag + GUARD && dCentre > t.centre * diag + GUARD)) continue;
    const dx = r1(nearest[0] - cx);
    const dy = r1(nearest[1] - cy);
    const words = [dx ? `${fmt(Math.abs(dx))} px ${moveWord(dx, 0)}` : '', dy ? `${fmt(Math.abs(dy))} px ${moveWord(0, dy)}` : ''].filter(Boolean).join(' and ');
    ctx.report({
      rule: 'B-10T', variant: 'thirds', level: 'hint', shapes: [subject], container: u.info, ownerIds: [u.id], unitLevel: true,
      measured: { distance: r1(dMin), share: r2(share) },
      limit: r1(t.thirds * diag),
      excess: r2((dMin - t.thirds * diag) / (t.thirds * diag)),
      fix: { action: 'move', shapeId: subject.node.id, dx, dy, text: `Move it ${words}, to the nearest third` },
      keyNumbers: { lengths: [dMin] },
      message: `"${cleanName(subject.node)}" in "${u.name}" is on no third and not in the centre`,
    });
  }
}

const b10t = { id: 'B-10T', name: 'Rule of thirds', levels: ['hint'], need: ['text'], siblings: false, optIn: true, run: runThirds };

export { b10, b10t };
