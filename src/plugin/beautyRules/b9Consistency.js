// B-9 Consistency (SRS-15 FR-16) and the icon sets of FR-19.6. Pure. Library and token values are the system, not the mistake (D-9).
import { parseColour, rgbToHsv } from '../colourMath';
import { GUARD, cleanName, differs, fmt, mode, r2, same } from './shared';
import { bound, libraryOf, ownsPair, scopeParents, summariesOf, unitKids, unitsOf } from './parts';
import { boundTo, insideCopy, PAINTS } from './componentParts';
import { actionFor, LIMITS } from '../../utils/fixActions';
import { safeName } from '../../utils/selectionContext';

/** Lean Consistency.nearValue (Align.nearMiss). */
export const nearValue = (eps, near, a, b) => differs(a, b, eps) && Math.abs(a - b) <= near + GUARD;

/** Lean Consistency.nearColour on { r, g, b } integers. */
export const nearColour = (near, c, d) =>
  (c.r !== d.r || c.g !== d.g || c.b !== d.b) && Math.abs(c.r - d.r) <= near && Math.abs(c.g - d.g) <= near && Math.abs(c.b - d.b) <= near;

/** Lean Consistency.offGrid, with the tolerance of FR-1.4: farther than `eps` from every multiple of `step`. */
export const offGrid = (step, v, eps) => {
  const k = Math.round(v / step);
  return Math.abs(v - k * step) > eps + GUARD;
};

const HUES = [[15, 'red'], [45, 'orange'], [70, 'yellow'], [165, 'green'], [195, 'cyan'], [255, 'blue'], [300, 'purple'], [345, 'pink']];
const hueName = (rgb) => {
  const { h, s } = rgbToHsv(rgb);
  if (s < 0.1) return 'grey';
  return (HUES.find(([lim]) => h < lim) ?? [0, 'red'])[1];
};

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const list = (vals) => (vals.length > 1 ? `${vals.slice(0, -1).map(fmt).join(', ')} and ${fmt(vals[vals.length - 1])}` : fmt(vals[0]));
const FAMILIES = [['colours', 'colour', 'colours'], ['radii', 'corner radius', 'corner radii'], ['sizes', 'font size', 'font sizes'], ['paddings', 'padding', 'paddings']];

function counts(ctx, u) {
  const key = 'b9c:' + u.id;
  let c = ctx.cache.get(key);
  if (!c) {
    const s = u.info.summary.p4;
    c = { colours: [...s.all.values()].filter((e) => !e.lib).length, radii: s.radii.size, sizes: s.sizes.size, paddings: s.pads.size, strokes: s.strokeW.size };
    ctx.cache.set(key, c);
  }
  return c;
}

const sortedEntries = (map) => [...map.entries()].map(([k, e]) => ({ k, ...e })).sort((a, b) => a.raw - b.raw);

function nearNumbers(ctx, u) {
  const { eps } = ctx.tol;
  const t = ctx.tol.b9;
  for (const [fam, variant, noun] of [['radii', 'radius', 'Corner radii'], ['pads', 'spacing', 'Paddings and gaps']]) {
    const es = sortedEntries(u.info.summary.p4[fam]);
    for (let i = 1; i < es.length; i += 1) {
      const a = es[i - 1];
      const b = es[i];
      if (!nearValue(eps, t.near, a.raw, b.raw) || a.tok === a.n || b.tok === b.n) continue;
      if (!ownsPair(ctx, u, (cs) => cs[fam].has(a.k) && cs[fam].has(b.k))) continue;
      const [keep, other] = a.n >= b.n ? [a, b] : [b, a];
      ctx.report({
        rule: 'B-9', variant, level: 'hint', shapes: [a.first, b.first], container: u.info, ownerIds: [u.id], unitLevel: false,
        measured: { values: [a.raw, b.raw], uses: [a.n, b.n] },
        limit: t.near,
        excess: r2(Math.abs(a.raw - b.raw) / t.near),
        fix: { action: 'use-value', shapeId: other.first.node.id, value: keep.raw, text: `Use ${fmt(keep.raw)} px` },
        keyNumbers: { lengths: [a.raw, b.raw] },
        message: `${noun} ${fmt(a.raw)} and ${fmt(b.raw)} px are both used (on ${a.n} and ${b.n} shapes)`,
      });
    }
  }
}

/** SRS-26 FR-1.7: the layers of a unit that use `hex` without a link or a token, and the paints that do. */
function unlinked(unit, hex) {
  const found = [];
  const walk = (info) => {
    const n = info.node;
    if (info.inScope && !n.isPage && !insideCopy(info) && !(n.mixed && n.type === 'text')) {
      const expects = PAINTS.filter((k) => !boundTo(n, k.tokens)).flatMap((k) => k.list(n)
        .filter((p) => p.kind === 'solid' && !p.refId && p.color?.toLowerCase() === hex)
        .map((p) => ({ property: k.property, index: p.i, color: hex, opacity: p.opacity, refId: null, token: false })));
      if (expects.length) found.push({ node: n, expects });
    }
    info.children.forEach(walk);
  };
  walk(unit);
  return found;
}

/** SRS-26 FR-1.7, FR-5.1: the R-1 button on a finding that advises a colour of this file's library. Lossy. */
function linkAction(ctx, unit, hex, other) {
  const colour = ctx.options.reuse?.colours?.find((c) => c.local && c.color === hex);
  const found = colour ? unlinked(unit, other) : [];
  if (!found.length) return null;
  const taken = found.slice(0, LIMITS['link-colour']);
  return actionFor('link-colour', {
    targets: taken.map((t) => ({ type: 'layer', id: t.node.id })),
    expects: taken.map((t) => t.expects),
    pageId: ctx.options.reuse.pageId ?? null,
    asset: {
      type: 'colour', id: colour.id, libraryId: colour.libraryId, libraryName: safeName(colour.libraryName), name: safeName(colour.name),
      value: { color: colour.color, opacity: colour.opacity },
    },
    lossless: false,
    main: taken.some((t) => t.node.component === 'main'),
    ...(found.length > 1 ? { total: found.length } : {}),
  });
}

function nearColours(ctx, u) {
  const lib = libraryOf(ctx);
  const all = u.info.summary.p4.all;
  if (all.size > ctx.tol.b9.maxColours) { ctx.skip('tooManyValues'); return; }
  const es = [...all.entries()].map(([hex, e]) => ({ hex, rgb: parseColour(hex), ...e })).filter((e) => e.rgb).sort((a, b) => (a.hex < b.hex ? -1 : 1));
  const near = ctx.tol.b9.colour;
  for (let i = 0; i < es.length; i += 1) {
    for (let j = i + 1; j < es.length; j += 1) {
      const a = es[i];
      const b = es[j];
      if (a.lib && b.lib) continue;
      const ra = { r: Math.round(a.rgb.r), g: Math.round(a.rgb.g), b: Math.round(a.rgb.b) };
      const rb = { r: Math.round(b.rgb.r), g: Math.round(b.rgb.g), b: Math.round(b.rgb.b) };
      if (!nearColour(near, ra, rb)) continue;
      if (!ownsPair(ctx, u, (cs) => cs.all.has(a.hex) && cs.all.has(b.hex))) continue;
      const diff = Math.max(Math.abs(ra.r - rb.r), Math.abs(ra.g - rb.g), Math.abs(ra.b - rb.b));
      let keep;
      let text;
      if (a.inLib !== b.inLib) {
        keep = a.inLib ? a : b;
        text = `Use the library colour "${lib.byHex.get(keep.hex)}"`;
      } else if (a.lib !== b.lib) {
        keep = a.lib ? a : b;
        text = `Use ${keep.hex} (from a token)`;
      } else {
        keep = a.n >= b.n ? a : b;
        text = `Use ${keep.hex}`;
      }
      const other = keep === a ? b : a;
      const action = a.inLib !== b.inLib ? linkAction(ctx, u.info, keep.hex, other.hex) : null;
      const word = hueName(a.rgb) === hueName(b.rgb) ? hueName(a.rgb) : 'colour';
      ctx.report({
        rule: 'B-9', variant: `colour:${a.hex}:${b.hex}`, level: 'warning', shapes: [a.first, b.first], container: u.info, ownerIds: [u.id], unitLevel: false,
        measured: { colours: [a.hex, b.hex], uses: [a.n, b.n], maxChannelDiff: diff },
        limit: near,
        excess: r2(diff / near),
        fix: { action: 'colour', shapeId: other.first.node.id, value: keep.hex, text },
        keyNumbers: {},
        message: `${a.hex} and ${b.hex} are almost the same ${word} (on ${a.n} and ${b.n} shapes)`,
        ...(action ? { action } : {}),
      });
    }
  }
}

function offGridHints(ctx) {
  const { eps } = ctx.tol;
  const step = ctx.tol.b9.grid;
  const root = ctx.index.root?.summary.p4;
  if (!root) return;
  let total = 0;
  let on = 0;
  for (const fam of [root.pads, root.radii]) for (const e of fam.values()) { total += e.n; if (!offGrid(step, e.raw, eps)) on += e.n; }
  if (!(on * 2 > total)) return;
  for (const info of ctx.index.order) {
    const n = info.node;
    if (!info.inScope || n.unread) continue;
    const found = [];
    if (n.layout === 'flex') {
      const pad = [n.paddingTop, n.paddingRight, n.paddingBottom, n.paddingLeft].find((v) => Number.isFinite(v) && v > 0 && offGrid(step, v, eps));
      if (pad !== undefined && !bound(n, 'padding')) found.push(['Padding', pad]);
      const gap = n.dir === 'column' || n.dir === 'column-reverse' ? n.rowGap : n.columnGap;
      if (Number.isFinite(gap) && gap > 0 && offGrid(step, gap, eps) && !bound(n, 'gap') && !bound(n, 'rowGap') && !bound(n, 'columnGap')) found.push(['Gap', gap]);
    }
    const r = n.borderRadius;
    if (Number.isFinite(r) && r > 0 && r < Math.min(info.box.w, info.box.h) / 2 && offGrid(step, r, eps) && !bound(n, 'borderRadius')) found.push(['Corner radius', r]);
    for (const [kind, v] of found) {
      const lo = Math.floor(v / step) * step;
      const hi = lo + step;
      const near = v - lo < hi - v ? lo : hi;
      ctx.report({
        rule: 'B-9', variant: `grid:${kind}`, level: 'hint', shapes: [info],
        measured: { value: v, grid: step },
        limit: step,
        excess: r2(Math.abs(v - near) / step),
        fix: { action: 'use-value', shapeId: n.id, value: near, text: lo > 0 ? `Use ${fmt(lo)} or ${fmt(hi)} px` : `Use ${fmt(hi)} px` },
        keyNumbers: { lengths: [v] },
        message: `${kind} ${fmt(v)} px in "${cleanName(n)}" is off the ${step} px grid`,
      });
    }
  }
}

function tooMany(ctx, u) {
  const t = ctx.tol.b9;
  const c = counts(ctx, u);
  if (u.role === 'icon') {
    if (c.strokes > 1) {
      const widths = sortedEntries(u.info.summary.p4.strokeW).map((e) => e.raw);
      ctx.report({
        rule: 'B-9', variant: 'many', level: 'hint', shapes: [u.info], unitLevel: true,
        measured: { strokes: c.strokes },
        limit: 1,
        excess: r2(c.strokes - 1),
        fix: { action: 'none', text: 'Use one stroke width for the whole icon' },
        keyNumbers: { lengths: [c.strokes] },
        message: `"${u.name}" uses ${c.strokes} stroke widths (${list(widths)} px)`,
      });
    }
    return;
  }
  const mult = u.role === 'screen' || u.role === 'page' ? t.bigFactor : 1;
  const kids = unitKids(ctx).get(u) ?? [];
  const over = FAMILIES.filter(([f]) => c[f] > t.limits[f] * mult && kids.every((k) => c[f] > counts(ctx, k)[f]));
  if (!over.length) return;
  const sentence = FAMILIES.map(([f, one, many]) => plural(c[f], one, many));
  const lims = over.map(([f, one, many]) => plural(t.limits[f] * mult, one, many));
  const [f0] = over[0];
  ctx.report({
    rule: 'B-9', variant: 'many', level: 'hint', shapes: [u.info], unitLevel: true,
    measured: { colours: c.colours, radii: c.radii, sizes: c.sizes, paddings: c.paddings },
    limit: t.limits[f0] * mult,
    excess: r2((c[f0] - t.limits[f0] * mult) / (t.limits[f0] * mult)),
    fix: { action: 'none', text: 'Reuse the values already there' },
    keyNumbers: { lengths: [c.colours, c.radii, c.sizes, c.paddings] },
    message: `"${u.name}" uses ${sentence.slice(0, -1).join(', ')} and ${sentence[sentence.length - 1]}; the usual ${lims.length > 1 ? 'limits are' : 'limit is'} ${lims.join(' and ')}`,
  });
}

function distinct(vals, eps) {
  const out = [];
  for (const v of [...vals].sort((a, b) => a - b)) if (!out.length || !same(v, out[out.length - 1], eps)) out.push(v);
  return out;
}

/** Icons whose value is near, but not equal to, the most common one (one report per outlier). */
function outliers(items, get, eps, near) {
  const vals = items.map(get);
  const M = mode(vals.filter((v) => v != null), eps);
  return { M, out: items.filter((i) => get(i) != null && nearValue(eps, near, get(i), M)) };
}

function iconSets(ctx) {
  const { eps } = ctx.tol;
  const t = ctx.tol.b9;
  const stroke = (i) => (i.summary.p4.strokeW.size === 1 ? [...i.summary.p4.strokeW.values()][0].raw : null);
  for (const parent of scopeParents(ctx)) {
    const icons = parent.children.filter((c) => c.isUnit && c.unit.role === 'icon').slice(0, 30);
    if (icons.length < 2 || (parent.node.scope === 'chain' && !icons.some((i) => i.inScope))) continue;
    const pname = cleanName(parent.node);
    const warned = { size: false, stroke: false };
    const seen = new Set();
    for (const [axis, word, get] of [['icon-size', 'wide', (i) => i.box.w], ['icon-size', 'high', (i) => i.box.h]]) {
      const { M, out } = outliers(icons, get, eps, t.near);
      for (const o of out) {
        if (seen.has(o)) continue;
        seen.add(o);
        warned.size = true;
        const pair = icons.length === 2;
        const other = pair ? icons.find((i) => i !== o) : null;
        const [x, y] = pair && icons[0] !== o ? [other, o] : [o, other];
        ctx.report({
          rule: 'B-9', variant: axis, level: 'warning', shapes: pair ? icons : [o], container: parent,
          measured: { sizes: pair ? [get(x), get(y)] : [get(o), M] }, limit: t.near, excess: r2(Math.abs(get(o) - M) / t.near),
          fix: { action: 'use-value', shapeId: o.node.id, value: pair ? get(other) : M, text: `Make ${pair ? 'both' : 'it'} ${fmt(pair ? get(other) : M)} px` },
          keyNumbers: { lengths: pair ? [get(x), get(y)] : [get(o), M] },
          message: pair
            ? `Icons "${cleanName(x.node)}" and "${cleanName(y.node)}" in "${pname}" are ${fmt(get(x))} and ${fmt(get(y))} px ${word}`
            : `Icon "${cleanName(o.node)}" in "${pname}" is ${fmt(get(o))} px ${word}; the others are ${fmt(M)} px`,
        });
      }
    }
    const withStroke = icons.filter((i) => stroke(i) != null);
    if (withStroke.length >= 2) {
      const { M, out } = outliers(withStroke, stroke, eps, t.near);
      for (const o of out) {
        warned.stroke = true;
        const pair = withStroke.length === 2;
        const other = pair ? withStroke.find((i) => i !== o) : null;
        const [x, y] = pair && withStroke[0] !== o ? [other, o] : [o, other];
        ctx.report({
          rule: 'B-9', variant: 'icon-stroke', level: 'warning', shapes: pair ? withStroke : [o], container: parent,
          measured: { strokes: pair ? [stroke(x), stroke(y)] : [stroke(o), M] }, limit: t.near, excess: r2(Math.abs(stroke(o) - M) / t.near),
          fix: { action: 'use-value', shapeId: o.node.id, value: pair ? stroke(other) : M, text: `Use a ${fmt(pair ? stroke(other) : M)} px stroke` },
          keyNumbers: { lengths: pair ? [stroke(x), stroke(y)] : [stroke(o), M] },
          message: pair
            ? `Icons "${cleanName(x.node)}" and "${cleanName(y.node)}" in "${pname}" have strokes of ${fmt(stroke(x))} and ${fmt(stroke(y))} px`
            : `Icon "${cleanName(o.node)}" in "${pname}" has a ${fmt(stroke(o))} px stroke; the others have ${fmt(M)} px`,
        });
      }
    }
    const sizes = distinct(icons.map((i) => i.box.w), eps);
    if (!warned.size && sizes.length > 1) {
      ctx.report({
        rule: 'B-9', variant: 'icon-size', level: 'hint', shapes: icons.slice(0, 6), container: parent,
        measured: { sizes }, limit: 1, excess: r2(sizes.length - 1),
        fix: { action: 'none', text: 'Use one icon size' },
        keyNumbers: { lengths: sizes },
        message: `Icons in "${pname}" have ${sizes.length} sizes: ${list(sizes)} px`,
      });
    }
    const strokes = distinct(withStroke.map(stroke), eps);
    if (!warned.stroke && strokes.length > 1) {
      ctx.report({
        rule: 'B-9', variant: 'icon-stroke', level: 'hint', shapes: icons.slice(0, 6), container: parent,
        measured: { strokes }, limit: 1, excess: r2(strokes.length - 1),
        fix: { action: 'none', text: 'Use one stroke width' },
        keyNumbers: { lengths: strokes },
        message: `Icons in "${pname}" have ${strokes.length} stroke widths: ${list(strokes)} px`,
      });
    }
  }
}

function run(ctx) {
  summariesOf(ctx);
  for (const u of unitsOf(ctx, ['page', 'screen', 'section', 'card', 'control', 'icon'])) {
    const s = u.info.summary.p4;
    if (s.over) { ctx.skip('tooManyValues'); continue; }
    nearNumbers(ctx, u);
    nearColours(ctx, u);
    tooMany(ctx, u);
  }
  offGridHints(ctx);
  iconSets(ctx);
}

export const b9 = {
  id: 'B-9',
  name: 'Consistency',
  levels: ['warning', 'hint'],
  need: ['text', 'layout', 'radius', 'strokes', 'tokens', 'library', 'component'],
  siblings: false,
  run,
  unitScores(unit, ctx) {
    if (!unit.info.summary.p4) return null;
    const { colours, radii, sizes, paddings } = counts(ctx, unit);
    return { colours, radii, sizes, paddings };
  },
};
