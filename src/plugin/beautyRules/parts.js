// Shared helpers of rules B-5 to B-11 (SRS-15 FR-19.3, FR-19.4, FR-19.7): one bottom-up summary pass, child units, owned pairs. Pure.
import { blend, composite, luminance, parseColour } from '../colourMath';
import { UNKNOWN, backgroundUnder } from './b4Contrast';

const CAP = 64;
const TOP = 3;

export const bound = (node, prefix) => !!node.tokens && node.tokens.some((t) => t.startsWith(prefix));

/** Box of `info` cut by the clip of its ancestors. */
export function visBox(info) {
  const b = info.box;
  const c = info.clip;
  if (!c) return b;
  const x0 = Math.max(b.x0, c.x0);
  const y0 = Math.max(b.y0, c.y0);
  const x1 = Math.min(b.x1, c.x1);
  const y1 = Math.min(b.y1, c.y1);
  return { x0, y0, x1: Math.max(x0, x1), y1: Math.max(y0, y1), w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}
export const visArea = (info) => {
  const b = visBox(info);
  return b.w * b.h;
};

export function libraryOf(ctx) {
  let lib = ctx.cache.get('p4lib');
  if (!lib) {
    const byHex = new Map();
    for (const c of ctx.libraryColours ?? []) if (c?.color && !byHex.has(c.color.toLowerCase())) byHex.set(c.color.toLowerCase(), c.name);
    const sizes = new Set((ctx.index.root?.node.typographySizes ?? []).map((v) => Math.round(v * 10)));
    lib = { byHex, sizes };
    ctx.cache.set('p4lib', lib);
  }
  return lib;
}

const FAMILIES = ['col', 'all', 'sizes', 'radii', 'pads', 'strokeW'];
const empty = () => ({ w: 0, wx: 0, wy: 0, n: 0, top: [], col: new Map(), all: new Map(), sizes: new Map(), radii: new Map(), pads: new Map(), strokeW: new Map(), over: false });
const byWeight = (a, b) => b.w - a.w || a.info.index - b.info.index;

function put(s, fam, key, e) {
  const m = s[fam];
  const old = m.get(key);
  if (!old) {
    if (m.size >= CAP) { s.over = true; return; }
    m.set(key, { ...e, ...(e.keys ? { keys: new Map(e.keys) } : {}) });
    return;
  }
  old.n += e.n;
  if (e.first && e.first.index < old.first.index) { old.first = e.first; old.raw = e.raw; }
  if (fam === 'col') { old.a += e.a; old.lib = old.lib && e.lib; }
  else if (fam === 'all') old.lib = old.lib && e.lib;
  else if (fam === 'sizes') {
    old.tok += e.tok;
    for (const [k, i] of e.keys) { const o = old.keys.get(k); if (!o || i.index < o.index) old.keys.set(k, i); }
  } else if (fam === 'radii' || fam === 'pads') old.tok += e.tok;
}

function mergeInto(dst, src) {
  dst.w += src.w;
  dst.wx += src.wx;
  dst.wy += src.wy;
  dst.n += src.n;
  if (src.top.length) dst.top = [...dst.top, ...src.top].sort(byWeight).slice(0, TOP);
  for (const f of FAMILIES) for (const [k, e] of src[f]) put(dst, f, k, e);
  dst.over = dst.over || src.over;
}

function weightOf(ctx, info, area) {
  const n = info.node;
  const half = ctx.tol.b7.image;
  const f = (n.fills ?? [])[0];
  if (n.type === 'image' || (n.fills ?? []).some((x) => x.kind === 'image')) return area * half;
  if (!f) return 0;
  if (f.kind !== 'solid') return area * half;
  ctx.cache.set('p4bgCalls', (ctx.cache.get('p4bgCalls') ?? 0) + 1);
  const bg = backgroundUnder(ctx, info);
  const fg0 = parseColour(f.color);
  if (bg === UNKNOWN || !fg0) return area * half;
  const back = composite(bg.base.colour, bg.layers);
  const alpha = (Number.isFinite(f.opacity) ? f.opacity : 1) * info.opacity;
  return area * Math.abs(luminance(blend(fg0, alpha, back)) - luminance(back));
}

/** Weights need the background of every leaf: only when B-7 or B-10T runs. */
const weighted = (ctx) => {
  const r = ctx.options?.rules;
  return !Array.isArray(r) || r.includes('B-7') || r.includes('B-10T');
};

function leaf(ctx, info, s) {
  const n = info.node;
  if (n.unread) return;
  const lib = libraryOf(ctx);
  const cut = visBox(info);
  const area = cut.w * cut.h;
  const fills = n.fills ?? [];
  if (weighted(ctx) && !info.children.length && !n.unread && area > 0) {
    const w = weightOf(ctx, info, area);
    if (w > 0) {
      const cx = (cut.x0 + cut.x1) / 2;
      const cy = (cut.y0 + cut.y1) / 2;
      s.w += w;
      s.wx += w * cx;
      s.wy += w * cy;
      s.n += 1;
      s.top = [...s.top, { w, info }].sort(byWeight).slice(0, TOP);
    }
  }
  const f0 = fills[0];
  if (f0 && f0.kind === 'solid' && (Number.isFinite(f0.opacity) ? f0.opacity : 1) * info.opacity >= 0.5) {
    const hex = f0.color.toLowerCase();
    put(s, 'col', hex, { a: n.type === 'text' ? area * ctx.tol.b8.textInk : area, n: 1, first: info, lib: lib.byHex.has(hex) || !!f0.refId || bound(n, 'fill') });
  }
  for (const f of fills) {
    if (f.kind !== 'solid') continue;
    const hex = f.color.toLowerCase();
    put(s, 'all', hex, { n: 1, first: info, lib: lib.byHex.has(hex) || !!f.refId || bound(n, 'fill'), inLib: lib.byHex.has(hex) });
  }
  for (const st of n.strokes ?? []) {
    put(s, 'strokeW', String(Math.round(st.width * 20)), { raw: st.width, n: 1, first: info });
    if (!st.color) continue;
    const hex = st.color.toLowerCase();
    put(s, 'all', hex, { n: 1, first: info, lib: lib.byHex.has(hex) || bound(n, 'strokeColor'), inLib: lib.byHex.has(hex) });
  }
  if (n.type === 'text' && Number.isFinite(n.fontSize) && !n.mixedUnknown) {
    const c = fills[0]?.kind === 'solid' ? fills[0].color.toLowerCase() : '-';
    put(s, 'sizes', String(Math.round(n.fontSize * 20)), { raw: n.fontSize, n: 1, first: info, tok: bound(n, 'fontSize') ? 1 : 0, keys: new Map([[`${n.fontWeight ?? 400}|${c}`, info]]) });
  }
  const r = n.borderRadius;
  if (Number.isFinite(r) && r > 0 && r < Math.min(info.box.w, info.box.h) / 2) {
    put(s, 'radii', String(Math.round(r * 20)), { raw: r, n: 1, first: info, tok: bound(n, 'borderRadius') ? 1 : 0 });
  }
  if (n.layout === 'flex') {
    const gap = n.dir === 'column' || n.dir === 'column-reverse' ? n.rowGap : n.columnGap;
    for (const [v, tok] of [[n.paddingTop, bound(n, 'padding')], [n.paddingRight, bound(n, 'padding')], [n.paddingBottom, bound(n, 'padding')], [n.paddingLeft, bound(n, 'padding')], [gap, bound(n, 'gap') || bound(n, 'rowGap') || bound(n, 'columnGap')]]) {
      if (Number.isFinite(v) && v > 0) put(s, 'pads', String(Math.round(v * 20)), { raw: v, n: 1, first: info, tok: tok ? 1 : 0 });
    }
  }
}

/** FR-19.3: fills `info.summary.p4` for every info, once per run. A shape is summarised once and merged once into its parent. */
export function summariesOf(ctx) {
  if (ctx.cache.get('p4sum')) return;
  ctx.cache.set('p4sum', true);
  const order = ctx.index.order;
  for (let i = order.length - 1; i >= 0; i -= 1) {
    const info = order[i];
    const s = (info.summary.p4 ??= empty());
    leaf(ctx, info, s);
    if (info.parent) mergeInto((info.parent.summary.p4 ??= empty()), s);
  }
}

export function unitKids(ctx) {
  let m = ctx.cache.get('p4kids');
  if (!m) {
    m = new Map();
    for (const u of ctx.index.units) if (u.parent) (m.get(u.parent) ?? m.set(u.parent, []).get(u.parent)).push(u);
    ctx.cache.set('p4kids', m);
  }
  return m;
}

/** FR-19.4 for a pair of values: the deepest unit that holds both owns it; a unit with a child unit that holds both leaves it out. */
/** `hasBoth(summary, childUnit)` says whether that child holds the pair and is a unit the rule judges on its own. */
export const ownsPair = (ctx, unit, hasBoth) => !(unitKids(ctx).get(unit) ?? []).some((c) => hasBoth(c.info.summary.p4, c));

const hasIconAbove = (info) => {
  for (let u = info.unit; u; u = u.parent) if (u.role === 'icon') return true;
  return false;
};

/** Parents whose children B-6 and B-11 compare: like siblingGroups, but layout-managed children stay (FR-19.7). */
export function scopeParents(ctx) {
  let out = ctx.cache.get('p4parents');
  if (out) return out;
  out = [];
  for (const p of ctx.index.order) {
    const n = p.node;
    if (!(p.inScope || (n.scope === 'chain' && p.children.some((c) => c.inScope)))) continue;
    if (n.cut === 'cap' || n.cut === 'time' || n.cut === 'depth' || hasIconAbove(p)) continue;
    if (p.children.length < 2 || p.children.length > ctx.tol.b2.maxChildren) continue;
    out.push(p);
  }
  ctx.cache.set('p4parents', out);
  return out;
}

/** Units of these roles that are in scope, in paint order. */
export const unitsOf = (ctx, roles) => ctx.index.units.filter((u) => u.info.inScope && roles.includes(u.role));
