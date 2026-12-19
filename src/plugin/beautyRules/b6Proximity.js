// B-6 Proximity (SRS-15 FR-13). Pure. Layout-managed cards are checked too (FR-19.7).
import { findRows } from './b3UnevenSpacing';
import { scopeParents } from './parts';
import { cleanName, containsBox, differs, fmt, mode, r1, r2, union } from './shared';

/** Lean Proximity.attached and weak, with the tolerance of FR-1.4: 'attached' | 'weak' | null. */
export function proximity(inside, between, eps) {
  if (differs(between, inside, eps) && between < inside) return 'attached';
  if (differs(between, 2 * inside, eps) && between < 2 * inside) return 'weak';
  return null;
}

const isCard = (c) => (c.node.type === 'board' || c.node.type === 'group') && (c.children.length >= 2 || c.node.unread === true) && !c.rotated;

const gapsOf = (row, axis) => {
  const [a0, a1] = axis === 'x' ? ['x0', 'x1'] : ['y0', 'y1'];
  return row.slice(1).map((m, i) => m.box[a0] - row[i].box[a1]);
};

/** The gaps between the parts of a card: its largest stack (FR-13.1). */
function insideGaps(card, eps) {
  let best = null;
  for (const axis of ['y', 'x']) {
    for (const row of findRows(card.children, axis, eps)) if (row.length >= 2 && (!best || row.length > best.row.length)) best = { row, axis };
  }
  return best ? gapsOf(best.row, best.axis) : [];
}

const outlined = (card, eps) =>
  (card.node.fills ?? []).length > 0 ||
  (card.node.strokes ?? []).length > 0 ||
  (card.children[0] &&
    card.children[0].node.opaque &&
    containsBox(card.children[0].box, union(card.children.slice(1).map((c) => c.box)), eps));

function run(ctx) {
  const eps = ctx.tol.eps;
  const t = ctx.tol.b6;
  for (const parent of scopeParents(ctx)) {
    const cards = parent.children.filter(isCard);
    if (cards.length < t.minParts) continue;
    if (parent.node.scope === 'chain' && !cards.some((c) => c.inScope)) continue;
    const lines = [];
    for (const axis of ['x', 'y']) for (const row of findRows(cards, axis, eps)) if (row.length >= 2) lines.push({ row, axis });
    if (!lines.length) continue;
    const between = Math.max(0, Math.min(...lines.flatMap((l) => gapsOf(l.row, l.axis))));
    const all = cards.flatMap((c) => insideGaps(c, eps));
    if (!all.length) continue;
    const inside = mode(all, eps);
    if (!(inside > eps)) continue;
    const verdict = proximity(inside, between, eps);
    if (!verdict) continue;
    const frame = cards.every((c) => outlined(c, eps));
    const level = verdict === 'attached' && !frame ? 'warning' : 'hint';
    const want = r1(2 * inside);
    const name = cleanName(parent.node);
    let fix = { action: 'spacing', value: want, text: `Make the gap between cards at least ${fmt(want)} px` };
    if (lines.length === 1 && lines[0].row.length === cards.length) {
      const { row, axis } = lines[0];
      const key = axis === 'x' ? 'dx' : 'dy';
      const gaps = gapsOf(row, axis);
      const moves = [];
      let shift = 0;
      row.slice(1).forEach((m, i) => {
        shift += Math.max(0, 2 * inside - gaps[i]);
        if (shift > eps) moves.push({ shapeId: m.node.id, dx: 0, dy: 0, [key]: r1(shift) });
      });
      if (moves.length) fix = { ...fix, shapeId: moves[0].shapeId, [key]: moves[0][key], moves };
    }
    ctx.report({
      rule: 'B-6',
      variant: verdict,
      level,
      shapes: cards.slice(0, 12),
      container: parent,
      measured: { inside: r1(inside), between: r1(between), ratio: r2(between / inside), cards: cards.length, outlined: frame },
      limit: want,
      excess: r2((2 * inside - between) / (2 * inside)),
      fix,
      keyNumbers: { lengths: [inside, between] },
      message:
        verdict === 'attached'
          ? `The ${cards.length} cards in "${name}" are ${fmt(between)} px apart, closer than the ${fmt(inside)} px inside them; parts look attached to the next card`
          : `Cards in "${name}" are only ${r1(between / inside)} times further apart than their parts`,
    });
  }
}

export const b6 = { id: 'B-6', name: 'Proximity', levels: ['warning', 'hint'], need: ['layout', 'strokes'], siblings: true, run };
