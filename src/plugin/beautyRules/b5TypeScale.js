// B-5 Type scale (SRS-15 FR-12). Pure. Hints only (A-16).
import { nearStyleTexts } from './r2TextNearStyle';
import { GUARD, differs, fmt, labelOf, r0, r1, r2 } from './shared';
import { libraryOf, ownsPair, summariesOf, unitKids, unitsOf } from './parts';

/** Lean TypeScale.tooClose, on sizes in 1/10 px. */
export const tooClose = (a10, b10) => a10 !== b10 && 100 * a10 < 115 * b10 && 100 * b10 < 115 * a10;

const RATIOS = [1.2, 1.25, 1.333, 1.5, 1.618];

const sortedSizes = (sum) => [...sum.sizes.entries()].map(([k, e]) => ({ k: Number(k), ...e })).sort((a, b) => a.k - b.k);

/** FR-12.3: the ratio of the scale that fits the sizes best, and the sizes it would give. */
function scaleFor(sizes) {
  const body = [...sizes].sort((a, b) => b.n - a.n || a.raw - b.raw)[0].raw;
  let best = null;
  for (const ratio of RATIOS) {
    const steps = sizes.map((e) => Math.log(e.raw / body) / Math.log(ratio));
    const cost = steps.reduce((acc, v) => acc + (v - Math.round(v)) ** 2, 0);
    if (!best || cost < best.cost - GUARD) best = { ratio, cost, steps };
  }
  const values = [...new Set(best.steps.map((v) => Math.round(body * best.ratio ** Math.round(v))))].sort((a, b) => a - b);
  return { body, ratio: best.ratio, values };
}

const spreadOf = (sizes) => {
  const logs = sizes.slice(1).map((e, i) => Math.log(e.raw / sizes[i].raw));
  const mean = logs.reduce((a, b) => a + b, 0) / logs.length;
  return Math.sqrt(logs.reduce((a, b) => a + (b - mean) ** 2, 0) / logs.length);
};

function run(ctx) {
  const t = ctx.tol.b5;
  const eps = ctx.tol.eps;
  summariesOf(ctx);
  const lib = libraryOf(ctx);
  const system = (e) => lib.sizes.has(Math.round(e.raw * 10)) || (e.tok > 0 && e.tok === e.n);

  for (const u of unitsOf(ctx, ['page', 'screen', 'section', 'card', 'control'])) {
    const sum = u.info.summary.p4;
    if (sum.over) { ctx.skip('tooManyValues'); continue; }
    const sizes = sortedSizes(sum);
    for (let i = 1; i < sizes.length; i += 1) {
      const a = sizes[i - 1];
      const b = sizes[i];
      if (!tooClose(Math.round(a.raw * 10), Math.round(b.raw * 10)) || !differs(a.raw, b.raw, eps)) continue;
      if (system(a) && system(b)) continue;
      const common = [...a.keys.keys()].filter((k) => b.keys.has(k)).sort();
      const key = common.find((k) => ownsPair(ctx, u, (cs) => cs.sizes.get(String(a.k))?.keys.has(k) && cs.sizes.get(String(b.k))?.keys.has(k)));
      if (key === undefined) continue;
      // SRS-26 FR-5.2: R-2 says which style one of them is close to
      if (ctx.active.has('R-2') && [a, b].some((e) => nearStyleTexts(ctx).found.has(e.keys.get(key).node.id))) continue;
      const small = a.raw;
      const large = b.raw;
      const need = Math.ceil(t.step * small - GUARD);
      ctx.report({
        rule: 'B-5',
        variant: 'close',
        level: 'hint',
        shapes: [a.keys.get(key), b.keys.get(key)],
        ownerIds: [u.id],
        container: u.info,
        unitLevel: false,
        measured: { sizes: [small, large], ratio: r2(large / small), step: t.step },
        limit: t.step,
        excess: r2((t.step * small - large) / (t.step * small)),
        fix: { action: 'font-size', shapeId: b.keys.get(key).node.id, value: need, text: `Use one of them, or make the larger at least ${need} px` },
        keyNumbers: { lengths: [small, large] },
        message: `Font sizes ${fmt(small)} and ${fmt(large)} px in "${u.name}" are close; they may not read as two levels`,
      });
    }
  }

  for (const u of unitsOf(ctx, ['page', 'screen'])) {
    const sizes = sortedSizes(u.info.summary.p4);
    if (sizes.length < 3) continue;
    if (u.role === 'page' && (unitKids(ctx).get(u) ?? []).some((c) => c.role === 'screen' && c.info.summary.p4.sizes.size >= sizes.length)) continue;
    const spread = spreadOf(sizes);
    if (!(spread > t.spread + GUARD)) continue;
    const sc = scaleFor(sizes);
    ctx.report({
      rule: 'B-5',
      variant: 'spread',
      level: 'hint',
      shapes: [u.info],
      unitLevel: true,
      measured: { sizes: sizes.map((e) => e.raw), spread: r2(spread), scale: sc.ratio },
      limit: t.spread,
      excess: r2((spread - t.spread) / t.spread),
      fix: { action: 'use-value', value: sc.ratio, text: `Use a ${sc.ratio} scale from ${fmt(sc.body)} px: ${sc.values.join(', ')} px` },
      keyNumbers: { ratios: [spread], lengths: sizes.map((e) => e.raw) },
      message: `The type sizes in "${u.name}" follow no common ratio`,
    });
  }

  for (const info of ctx.index.order) {
    const n = info.node;
    if (n.type !== 'text' || !info.inScope || n.mixedUnknown || !Number.isFinite(n.fontSize) || n.fontSize <= 0) continue;
    const lh = Number.isFinite(n.lineHeight) ? n.lineHeight : 1.2;
    const lines = Math.round(info.box.h / (lh * n.fontSize));
    if (lines < 2) continue;
    const label = labelOf(n);
    const cpl = info.box.w / (0.5 * n.fontSize);
    if (n.fontSize <= t.maxSize && n.growType !== 'auto-width' && n.charCount >= t.minChars && (cpl > t.maxCpl + GUARD || cpl < t.minCpl - GUARD)) {
      const target = r0(0.5 * n.fontSize * 66);
      ctx.report({
        rule: 'B-5',
        variant: 'cpl',
        unitLevel: false,
        level: 'hint',
        shapes: [info],
        measured: { cpl: r1(cpl), lines },
        limit: cpl > t.maxCpl ? t.maxCpl : t.minCpl,
        excess: r2(cpl > t.maxCpl ? (cpl - t.maxCpl) / t.maxCpl : (t.minCpl - cpl) / t.minCpl),
        fix: { action: 'use-value', shapeId: n.id, value: target, text: `Make it about ${target} px wide` },
        keyNumbers: { lengths: [cpl] },
        message: `"${label}" has about ${r0(cpl)} characters per line; 45 to 75 read best`,
      });
    }
    if (Number.isFinite(n.lineHeight) && (n.lineHeight < t.minLh - GUARD || n.lineHeight > t.maxLh + GUARD)) {
      const bound = n.lineHeight < t.minLh ? t.minLh : t.maxLh;
      ctx.report({
        rule: 'B-5',
        variant: 'lh',
        unitLevel: false,
        level: 'hint',
        shapes: [info],
        measured: { lineHeight: r2(n.lineHeight), lines },
        limit: bound,
        excess: r2(Math.abs(n.lineHeight - bound) / bound),
        fix: { action: 'use-value', shapeId: n.id, value: bound, text: `Use line height ${bound}` },
        keyNumbers: { ratios: [n.lineHeight] },
        message: `"${label}" has line height ${r2(n.lineHeight)}; 1.2 to 2 read best`,
      });
    }
  }
}

export const b5 = {
  id: 'B-5',
  name: 'Type scale',
  levels: ['hint'],
  need: ['text', 'tokens', 'library'],
  siblings: false,
  run,
  unitScores(unit) {
    if (unit.role !== 'screen' && unit.role !== 'page') return null;
    const sum = unit.info.summary.p4;
    if (!sum) return null;
    const sizes = sortedSizes(sum);
    return { sizes: sizes.length, spread: sizes.length >= 3 ? r2(spreadOf(sizes)) : 0 };
  },
};
