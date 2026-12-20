// Q-8 Card paddings (SRS-17 FR-9). Pure.
import { cleanName, fmt, GUARD, mode, r1, r2 } from './shared';
import { clusters, framed, paddings, qualityUnits, unitParts } from './quality';

const list = (values) => {
  const v = values.map(fmt);
  return v.length > 1 ? `${v.slice(0, -1).join(', ')} and ${v[v.length - 1]}` : v[0];
};

/** FR-9.1: the cards of each screen with the left and top padding that counts. */
function cardsByScreen(ctx) {
  const eps = ctx.tol.eps;
  const b1 = ctx.tol.b1;
  const anchor = ctx.tol.q1.anchor;
  const byScreen = new Map();
  for (const unit of qualityUnits(ctx, ['card'])) {
    const info = unit.info;
    const U = info.box;
    if (!framed(ctx, info)) continue;
    // N-33: a control-sized box (a pill or chip with two texts) is not a card here
    if (U.h <= b1.maxHeight + GUARD && U.w <= b1.maxWidth + GUARD) continue;
    let screen = unit.parent;
    while (screen && screen.role !== 'screen') screen = screen.parent;
    if (!screen || !screen.info.inScope) continue;
    const p = paddings(ctx, unit);
    if (!p) continue;
    const c = info.container;
    const e = { unit };
    // N-34: full bleed, far-inside and centred content give no padding
    if (p.left > eps && p.left <= anchor * U.w + GUARD && !(c?.kind === 'flex' && c.axes.x)) e.left = p.left;
    if (p.top > eps && p.top <= anchor * U.h + GUARD && !(c?.kind === 'flex' && c.axes.y)) e.top = p.top;
    if (!byScreen.has(screen)) byScreen.set(screen, []);
    byScreen.get(screen).push(e);
  }
  return byScreen;
}

function run(ctx) {
  const t = ctx.tol.q8;
  const eps = ctx.tol.eps;
  for (const [screen, cards] of cardsByScreen(ctx)) {
    for (const side of ['left', 'top']) {
      const items = cards.filter((e) => e[side] !== undefined).sort((a, b) => a[side] - b[side] || a.unit.info.index - b.unit.info.index);
      if (items.length < 2) continue;
      const cl = clusters(items.map((e) => e[side]), t.near);
      if (cl.length < 2) continue;
      let at = 0;
      const groups = cl.map((c) => {
        const it = items.slice(at, at + c.length);
        at += c.length;
        return { value: mode(c, eps), items: it, top: Math.min(...it.map((e) => e.unit.info.box.y0)) };
      });
      let target = groups[0];
      for (const g of groups) {
        const more = g.items.length > target.items.length;
        const tie = g.items.length === target.items.length;
        if (more || (tie && (g.top < target.top - eps || (Math.abs(g.top - target.top) <= eps && g.value > target.value)))) target = g;
      }
      const m = target.value;
      const off = groups.filter((g) => g !== target).flatMap((g) => g.items).sort((a, b) => a.unit.info.index - b.unit.info.index);
      const moves = [];
      for (const e of off) {
        if (e.unit.info.node.layout) continue;
        const d = r1(m - e[side]);
        for (const p of unitParts(ctx, e.unit).content) moves.push({ shapeId: p.node.id, dx: side === 'left' ? d : 0, dy: side === 'top' ? d : 0 });
      }
      ctx.report({
        rule: 'Q-8',
        variant: side,
        level: 'hint',
        unitLevel: false,
        shapes: off.slice(0, 12).map((e) => e.unit.info),
        container: screen.info,
        ownerIds: [screen.id],
        measured: { kind: 'paddings', side, k: groups.length, paddings: groups.map((g) => r1(g.value)), target: r1(m), cards: items.length },
        limit: 1,
        excess: r2(groups.length - 1),
        keyNumbers: { lengths: groups.map((g) => g.value) },
        message: `Cards in "${cleanName(screen.info.node)}" use ${side} paddings ${list(groups.map((g) => g.value))} px`,
        fix: {
          action: 'padding',
          value: r1(m),
          side,
          ...(moves.length ? { shapeId: moves[0].shapeId, moves } : { shapeId: off[0].unit.id }),
          text: `Use ${fmt(m)} px inside every card`,
        },
      });
    }
  }
}

export const q8 = {
  id: 'Q-8',
  name: 'Card paddings',
  levels: ['hint'],
  need: ['text', 'textBounds', 'layout', 'strokes'],
  siblings: false,
  run,
};
