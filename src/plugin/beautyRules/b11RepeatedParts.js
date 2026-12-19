// B-11 Repeated parts (SRS-15 FR-20). Pure. Parts are compared in coordinates relative to their own unit, so where the repeats sit does not matter.
import { labelOf, cleanName, differs, fmt, GUARD, mode, moveWord, r1, r2 } from './shared';
import { scopeParents } from './parts';

const nearValue = (eps, near, a, b) => differs(a, b, eps) && Math.abs(a - b) <= near + GUARD;

/** FR-20.1: child units that are copies of one component, then those with the same structure and nearly the same size. */
export function findRepeats(parent, tol) {
  const units = parent.children.filter((c) => c.isUnit && !c.rotated);
  const out = [];
  const byComponent = new Map();
  const rest = [];
  for (const u of units) {
    if (u.node.componentId) (byComponent.get(u.node.componentId) ?? byComponent.set(u.node.componentId, []).get(u.node.componentId)).push(u);
    else rest.push(u);
  }
  const sameParts = (group) => {
    const counts = new Map();
    for (const u of group) counts.set(u.children.length, (counts.get(u.children.length) ?? 0) + 1);
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
    return group.filter((u) => u.children.length === top);
  };
  for (const group of byComponent.values()) {
    const g = sameParts(group);
    if (g.length >= 2 && g[0].children.length) out.push({ by: 'component', units: g });
  }
  const buckets = new Map();
  for (const u of rest) {
    if (!u.children.length) continue;
    const key = u.children.map((c) => c.node.type).join(',');
    (buckets.get(key) ?? buckets.set(key, []).get(key)).push(u);
  }
  for (const list of buckets.values()) {
    const left = [...list];
    while (left.length) {
      const anchor = left.shift();
      const group = [anchor];
      for (let i = 0; i < left.length; ) {
        const u = left[i];
        if (Math.abs(u.box.w - anchor.box.w) <= tol.size * anchor.box.w && Math.abs(u.box.h - anchor.box.h) <= tol.size * anchor.box.h) {
          group.push(u);
          left.splice(i, 1);
        } else i += 1;
      }
      if (group.length >= 2) out.push({ by: 'structure', units: group });
    }
  }
  return out;
}

const WORDS = {
  x: ['from the left', 'is'],
  y: ['from the top', 'is'],
  w: ['wide', 'is'],
  h: ['high', 'is'],
  fontSize: ['', 'has font size'],
  radius: ['', 'has corner radius'],
};

function measuresOf(unit, part) {
  const n = part.node;
  const rel = (v, o) => v - o;
  const m = {};
  const auto = n.type === 'text' && n.growType === 'auto-width';
  const b = part.box;
  const u = unit.box;
  if (auto) {
    m.x = rel(n.align === 'center' ? (b.x0 + b.x1) / 2 : n.align === 'right' ? b.x1 : b.x0, u.x0);
  } else {
    m.x = rel(b.x0, u.x0);
    m.w = b.w;
  }
  m.y = rel(b.y0, u.y0);
  m.h = b.h;
  if (n.type === 'text' && Number.isFinite(n.fontSize)) m.fontSize = n.fontSize;
  if (Number.isFinite(n.borderRadius) && n.borderRadius > 0) m.radius = n.borderRadius;
  return m;
}

const unitWord = (unit) => (unit.unit?.role === 'card' ? 'cards' : 'repeats');

function run(ctx) {
  const t = ctx.tol.b11;
  const eps = ctx.tol.eps;
  for (const parent of scopeParents(ctx)) {
    for (const rep of findRepeats(parent, t)) {
      if (parent.node.scope === 'chain' && !rep.units.some((u) => u.inScope)) continue;
      const units = rep.units;
      const nParts = units[0].children.length;
      for (let k = 0; k < nParts; k += 1) {
        const parts = units.map((u) => u.children[k]);
        if (parts.some((p) => !p || p.node.type !== parts[0].node.type)) continue;
        const ms = units.map((u, i) => measuresOf(u, parts[i]));
        for (const measure of Object.keys(WORDS)) {
          const vals = ms.map((m) => m[measure]);
          if (vals.some((v) => !Number.isFinite(v))) continue;
          const M = mode(vals, eps);
          const ownerIds = units.map((u) => u.node.id);
          if (units.length === 2) {
            if (!nearValue(eps, t.near, vals[0], vals[1]) || !units.some((u) => u.inScope)) continue;
            report(ctx, { measure, k, rep, parts, units, vals, M: vals[0], ownerIds, pair: true });
            continue;
          }
          vals.forEach((v, i) => {
            if (!nearValue(eps, t.near, v, M) || !units[i].inScope) return;
            report(ctx, { measure, k, rep, parts: [parts[i]], units: [units[i]], vals: [v], M, ownerIds, pair: false, total: units.length, others: vals.filter((_, j) => j !== i), eps });
          });
        }
      }
    }
  }
}

function report(ctx, { measure, k, rep, parts, units, vals, M, ownerIds, pair, total, others, eps }) {
  const t = ctx.tol.b11;
  const part = parts[0];
  const label = labelOf(part.node);
  const [tail, verb] = WORDS[measure];
  const val = (x) => (tail ? `${fmt(x)} px ${tail}` : `${fmt(x)} px`);
  const noun = unitWord(units[0]);
  let message;
  let fix;
  if (pair) {
    const names = units.map((u) => cleanName(u.node));
    message = tail
      ? `"${label}" ${verb} ${val(vals[0])} in "${names[0]}" and ${fmt(vals[1])} px in "${names[1]}"`
      : `"${label}" ${verb} ${fmt(vals[0])} px in "${names[0]}" and ${fmt(vals[1])} px in "${names[1]}"`;
    fix = { action: 'none', text: 'Use the same value in both' };
  } else {
    const groups = [];
    for (const o of [...others].sort((a, b) => a - b)) {
      const g = groups.find((x) => !differs(x.v, o, eps));
      if (g) g.n += 1;
      else groups.push({ v: o, n: 1 });
    }
    const tail2 = groups.length === 1 ? `it is ${fmt(M)} px` : `it is ${groups.map((g) => `${fmt(g.v)} px in ${g.n}`).join(' and ')}`;
    message = `"${label}" in "${cleanName(units[0].node)}" ${verb} ${val(vals[0])}; in the other ${total - 1} ${noun} ${tail2}`;
    const d = r1(M - vals[0]);
    if (measure === 'x') fix = { action: 'move', shapeId: part.node.id, dx: d, text: `Move it ${fmt(Math.abs(d))} px ${moveWord(d, 0)}` };
    else if (measure === 'y') fix = { action: 'move', shapeId: part.node.id, dy: d, text: `Move it ${fmt(Math.abs(d))} px ${moveWord(0, d)}` };
    else if (measure === 'fontSize') fix = { action: 'font-size', shapeId: part.node.id, value: M, text: `Use font size ${fmt(M)} px` };
    else fix = { action: 'use-value', shapeId: part.node.id, value: M, text: measure === 'radius' ? `Use corner radius ${fmt(M)} px` : `Make it ${fmt(M)} px ${measure === 'w' ? 'wide' : 'high'}` };
  }
  ctx.report({
    rule: 'B-11',
    variant: `${measure}:${k}`,
    level: 'warning',
    shapes: parts,
    container: units[0],
    ownerIds,
    measured: { measure, value: vals[0], majority: M, repeats: ownerIds.length, by: rep.by },
    limit: t.near,
    excess: r2(Math.abs(vals[0] - (pair ? vals[1] : M)) / t.near),
    fix,
    keyNumbers: { lengths: pair ? [vals[0], vals[1]] : [vals[0], M] },
    message,
  });
}

export const b11 = {
  id: 'B-11',
  name: 'Repeated parts',
  levels: ['warning'],
  need: ['text', 'component', 'componentIds', 'radius'],
  siblings: true,
  run,
};
