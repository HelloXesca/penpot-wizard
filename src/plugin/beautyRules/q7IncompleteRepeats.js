// Q-7 Incomplete repeats (SRS-17 FR-8). Pure.
import { scopeParents } from './parts';
import { cleanName, GUARD, r2 } from './shared';
import { framed } from './quality';

/** FR-8.1: `short` is `long` with some entries left out, in the same order. */
export function isSubsequence(short, long) {
  let i = 0;
  for (const v of long) if (i < short.length && short[i] === v) i += 1;
  return i === short.length;
}

// NFR-3: a tie between two repeats goes by position, not by sibling order
const before = (a, b) => (a.box.y0 - b.box.y0 || a.box.x0 - b.box.x0 || (a.node.id < b.node.id ? -1 : 1)) < 0;

const typesOf = (info) => info.children.filter((c) => !c.rotated).map((c) => c.node.type);

function run(ctx) {
  const t = ctx.tol.q7;
  for (const parent of scopeParents(ctx)) {
    if (parent.node.isPage) continue;
    const units = parent.children.filter((c) => {
      const n = c.node;
      return c.isUnit && !c.rotated && c.unit.role !== 'icon' && !n.unread && n.cut !== 'cap' && n.cut !== 'time' && n.cut !== 'depth' && framed(ctx, c);
    });
    if (units.length < 2) continue;
    const seqs = new Map(units.map((u) => [u, typesOf(u)]));
    for (const b of units) {
      if (!b.inScope) continue;
      const sb = seqs.get(b);
      let best = null;
      for (const a of units) {
        if (a === b) continue;
        const sa = seqs.get(a);
        if (sa.length - sb.length < t.missing) continue;
        if (Math.abs(a.box.w - b.box.w) > t.size + GUARD || Math.abs(a.box.h - b.box.h) > t.size + GUARD) continue;
        if (a.node.componentId && a.node.componentId === b.node.componentId) continue;
        if (!isSubsequence(sb, sa)) continue;
        if (!best || sa.length > seqs.get(best).length || (sa.length === seqs.get(best).length && before(a, best))) best = a;
      }
      if (!best) continue;
      const n = sb.length;
      const m = seqs.get(best).length;
      const bn = cleanName(b.node);
      const an = cleanName(best.node);
      ctx.report({
        rule: 'Q-7',
        variant: 'repeat',
        level: 'hint',
        unitLevel: false,
        shapes: [b],
        ownerIds: [best.node.id, b.node.id],
        measured: { kind: 'repeat', parts: n, of: m, missing: m - n, like: { id: best.node.id, name: an } },
        limit: t.missing,
        excess: r2((m - n) / t.missing),
        keyNumbers: { lengths: [n, m] },
        message: `"${bn}" has ${n} parts where "${an}" has ${m}; the space for the rest is empty`,
        fix: { action: 'none', text: `Add the missing parts, or fit "${bn}" to its content` },
      });
    }
  }
}

export const q7 = {
  id: 'Q-7',
  name: 'Incomplete repeats',
  levels: ['hint'],
  need: ['component', 'componentIds', 'strokes'],
  siblings: true,
  run,
};
