// Q-1 Side margins (SRS-17 FR-2). Pure.
import { cleanName, fmt, GUARD, labelOf, moveWord, r1, r2 } from './shared';
import { insets, marginGroups, marginVerdict, qualityUnits } from './quality';

const byY = (a, b) => a.box.y0 - b.box.y0 || (a.node.id < b.node.id ? -1 : a.node.id > b.node.id ? 1 : 0);

const valueList = (values) => {
  const v = values.map(fmt);
  return v.length > 1 ? `${v.slice(0, -1).join(', ')} and ${v[v.length - 1]}` : v[0];
};

/** FR-2.4: the parts with a side outside the target group, and the move that brings them onto it. */
function movesFor(unit, groups, target) {
  const inTarget = new Set(target.items);
  const byPart = new Map();
  for (const g of groups) for (const m of g.items) {
    const e = byPart.get(m.part) ?? {};
    e[m.side] = m;
    byPart.set(m.part, e);
  }
  const m = target.value;
  const moves = [];
  for (const [part, e] of byPart) {
    const leftOut = !!e.left && !inTarget.has(e.left);
    const rightOut = !!e.right && !inTarget.has(e.right);
    if (!leftOut && !rightOut) continue;
    let dx = 0;
    let width = null;
    if (e.left && e.right) {
      dx = leftOut ? m - e.left.value : 0;
      width = part.node.width + (leftOut ? e.left.value - m : 0) + (rightOut ? e.right.value - m : 0);
    } else if (e.left) {
      dx = m - e.left.value;
    } else {
      dx = e.right.value - m;
    }
    const mv = { shapeId: part.node.id, dx: r1(dx), dy: 0 };
    if (width !== null && r1(width) !== r1(part.node.width)) mv.width = r1(width);
    if (mv.dx === 0 && mv.width === undefined) continue;
    moves.push({ part, mv });
  }
  return moves.sort((a, b) => byY(a.part, b.part));
}

function run(ctx) {
  const t = ctx.tol.q1;
  for (const unit of qualityUnits(ctx, ['screen', 'section', 'card'])) {
    const info = unit.info;
    if (info.children.length < 2) continue;
    const name = cleanName(info.node);
    const U = info.box;
    const { margins, groups, target } = marginGroups(ctx, unit);
    const k = groups.length;
    const level = marginVerdict(k);

    if (level && target) {
      const movers = movesFor(unit, groups, target);
      if (movers.length) {
        const m = target.value;
        const moves = movers.map((x) => x.mv);
        const fix = info.node.layout
          ? { action: 'padding', shapeId: unit.id, value: r1(m), text: `Set the side padding of "${name}" to ${fmt(m)} px and let these parts fill the width` }
          : { action: 'margin', value: r1(m), shapeId: moves[0].shapeId, dx: moves[0].dx, moves, text: `Use ${fmt(m)} px on both sides` };
        const names = (g) => {
          const seen = [];
          for (const it of [...g.items].sort((a, b) => byY(a.part, b.part))) {
            const l = labelOf(it.part.node);
            if (!seen.includes(l)) seen.push(l);
          }
          return seen.slice(0, 6);
        };
        ctx.report({
          rule: 'Q-1',
          variant: 'margins',
          level,
          unitLevel: false,
          shapes: movers.slice(0, 12).map((x) => x.part),
          container: info,
          ownerIds: [unit.id],
          measured: {
            kind: 'margins',
            k,
            margins: groups.map((g) => r1(g.value)),
            target: r1(m),
            groups: groups.map((g) => ({ value: r1(g.value), sides: g.sides, parts: names(g) })),
          },
          limit: 1,
          excess: r2(k - 1),
          keyNumbers: { lengths: groups.map((g) => g.value) },
          message: `"${name}" uses ${k} side margins: ${valueList(groups.map((g) => g.value))} px`,
          fix,
        });
      }
    }

    // FR-2.5: a wide part that is off centre
    const c = info.container;
    if (c && c.kind === 'flex' && c.axes.x) continue;
    for (const mg of margins) {
      if (mg.side !== 'left' || !mg.wide) continue;
      const part = mg.part;
      const ins = insets(mg.box, U);
      const l = ins.left;
      const r = ins.right;
      const tol = Math.max(t.centreMin, t.centreFrac * U.w);
      const diff = Math.abs(l - r);
      if (!(diff > tol + GUARD && diff < Math.max(l, r) / 2 - GUARD)) continue;
      const d = diff / 2;
      const dx = r1((r - l) / 2);
      ctx.report({
        rule: 'Q-1',
        variant: 'centre',
        level: 'warning',
        unitLevel: false,
        shapes: [part],
        container: info,
        ownerIds: [unit.id],
        measured: { kind: 'centre', left: r1(l), right: r1(r), offset: r1(d), tol: r1(tol) },
        limit: r1(tol),
        excess: r2((diff - tol) / tol),
        keyNumbers: { lengths: [d] },
        message: `"${labelOf(part.node)}" is ${fmt(d)} px off centre in "${name}": margins ${fmt(l)} and ${fmt(r)} px`,
        fix: part.managed
          ? { action: 'padding', shapeId: unit.id, text: `Make the side paddings of "${name}" equal` }
          : { action: 'move', shapeId: part.node.id, dx, moves: [{ shapeId: part.node.id, dx, dy: 0 }], text: `Move it ${fmt(d)} px ${moveWord(dx, 0)}` },
      });
    }
  }
}

export const q1 = {
  id: 'Q-1',
  name: 'Side margins',
  levels: ['warning', 'hint'],
  need: ['text', 'textBounds', 'layout'],
  siblings: false,
  run,
};
