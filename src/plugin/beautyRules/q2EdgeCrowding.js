// Q-2 Too close to the edge (SRS-17 FR-3). Pure.
import { cleanName, fmt, GUARD, labelOf, r1, r2 } from './shared';
import { crowded, framed, insets, marginGroups, partBox, qualityUnits, unitParts } from './quality';

const SIDES = ['left', 'right', 'top', 'bottom'];

const joinWords = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items[0]);

/** FR-3.3: the shift and the new size of one part on one axis, or null when it gives nothing. */
function axisFix(near, far, size, lo, m, isText) {
  const nearC = near.crowded;
  const farC = far.crowded;
  let shift = 0;
  let newSize = size;
  if (nearC && farC) {
    shift = m - near.d;
    newSize = size - (m - near.d) - (m - far.d);
  } else if (nearC || farC) {
    const side = nearC ? near : far;
    const opp = nearC ? far : near;
    const s = m - side.d;
    if (opp.d - s >= lo - GUARD || isText) {
      shift = nearC ? s : -s;
    } else {
      newSize = size - s;
      shift = nearC ? s : 0;
    }
  } else {
    return null;
  }
  if (newSize <= 0) return null;
  return { shift, size: newSize === size ? null : newSize };
}

function run(ctx) {
  const t = ctx.tol.q2;
  const eps = ctx.tol.eps;
  for (const unit of qualityUnits(ctx, ['screen', 'section', 'card', 'control'])) {
    const info = unit.info;
    if (!framed(ctx, info)) continue;
    const lo = unit.role === 'control' ? t.loControl : t.lo;
    const U = info.box;
    const name = cleanName(info.node);
    let m = null;
    for (const part of unitParts(ctx, unit).content) {
      const b = partBox(part);
      const ins = insets(b, U);
      const sides = SIDES.filter((s) => !(s === 'left' && b.freeLeft) && !(s === 'right' && b.freeRight) && crowded(eps, lo, ins[s]));
      if (!sides.length) continue;
      if (m === null) {
        const g = marginGroups(ctx, unit).target;
        m = g && g.value >= lo ? g.value : lo;
      }
      const n = part.node;
      const isText = n.type === 'text';
      const has = (s) => sides.includes(s);
      const x = axisFix({ d: ins.left, crowded: has('left') }, { d: ins.right, crowded: has('right') }, n.width, lo, m, isText);
      const y = axisFix({ d: ins.top, crowded: has('top') }, { d: ins.bottom, crowded: has('bottom') }, n.height, lo, m, isText);
      const mv = { shapeId: n.id, dx: x ? r1(x.shift) : 0, dy: y ? r1(y.shift) : 0 };
      if (x && x.size !== null) mv.width = r1(x.size);
      if (y && y.size !== null) mv.height = r1(y.size);
      const minD = Math.min(...sides.map((s) => ins[s]));
      const phrases = sides.map((s) => `${fmt(ins[s])} px from the ${s} edge`);
      const message = `"${labelOf(n)}" is ${joinWords(phrases)} of "${name}"`;
      const fix = part.managed
        ? { action: 'padding', shapeId: unit.id, value: r1(m), text: `Set the ${joinWords(sides)} padding of "${name}" to ${fmt(m)} px, or to 0` }
        : { action: 'inset', shapeId: n.id, ...mv, value: r1(m), moves: [mv], text: `Move it to ${fmt(m)} px from the edge, or make it touch the edge` };
      ctx.report({
        rule: 'Q-2',
        variant: sides.join('+'),
        level: 'warning',
        unitLevel: false,
        shapes: [part],
        container: info,
        ownerIds: [unit.id],
        measured: { kind: 'edge', sides: sides.map((s) => ({ side: s, d: r1(ins[s]) })), lo, margin: r1(m) },
        limit: lo,
        excess: r2((lo - minD) / lo),
        keyNumbers: { lengths: sides.map((s) => ins[s]) },
        message,
        fix,
      });
    }
  }
}

export const q2 = {
  id: 'Q-2',
  name: 'Too close to the edge',
  levels: ['warning'],
  need: ['text', 'textBounds', 'layout', 'strokes'],
  siblings: false,
  run,
};
