// Shared helpers of the quality rules Q-1 to Q-12 (SRS-17 §4, FR-1, FR-2.1, FR-2.2). Pure.
import { textContentBox } from './containers';
import { containsBox, floats, GUARD, liesOn, mode, overlap1d, union } from './shared';

// ---------------------------------------------------------------- numbers (the Lean definitions)

/** Margins.clusters: single linkage on a sorted list; `b` joins the group of `a` when `b - a <= near`. */
export function clusters(sorted, near) {
  const out = [];
  for (const v of sorted) {
    const c = out[out.length - 1];
    if (c && v - c[c.length - 1] <= near + GUARD) c.push(v);
    else out.push([v]);
  }
  return out;
}

/** Margins.verdict: the number of distinct margins to a level. */
export const marginVerdict = (k) => (k >= 3 ? 'warning' : k === 2 ? 'hint' : null);

/** Edge.crowded: a distance above eps and below lo. */
export const crowded = (eps, lo, d) => d > eps + GUARD && d < lo - GUARD;

/** Padding.pads: the space above and below a content box. */
export const pads = (y0, y1, c0, c1) => [c0 - y0, y1 - c1];

/** Padding.dead: one side holds more than `factor` times the other plus the slack. */
export const dead = (slack, t, b, factor = 2) => factor * t + slack < b - GUARD || factor * b + slack < t - GUARD;

// ---------------------------------------------------------------- units and parts

export function underIcon(info) {
  for (let u = info.unit; u; u = u.parent) if (u.role === 'icon') return true;
  return false;
}

/** The nearest unit above a shape (its own unit left out when the shape is a unit) with this role, or null. */
export function unitAbove(info, role) {
  for (let u = info.isUnit ? info.unit.parent : info.unit; u; u = u.parent) if (u.role === role) return u;
  return null;
}

export const ownImage = (node) => node.type === 'image' || (node.fills ?? []).some((f) => f.kind === 'image');

/** FR-1.2: the units a quality rule judges, in paint order; icons and what is inside one are never judged. */
export function qualityUnits(ctx, roles) {
  const key = 'q:units:' + roles.join();
  let out = ctx.cache.get(key);
  if (out) return out;
  out = ctx.index.units.filter((u) => {
    const n = u.info.node;
    return (
      u.info.inScope &&
      roles.includes(u.role) &&
      !underIcon(u.info) &&
      !u.info.rotated &&
      !n.unread &&
      n.cut !== 'cap' && n.cut !== 'time' && n.cut !== 'depth'
    );
  });
  ctx.cache.set(key, out);
  return out;
}

const visibleFill = (ctx, f) => ['solid', 'gradient', 'image'].includes(f.kind) && (f.opacity ?? 1) > ctx.tol.skip.minOpacity;

/** §4 Framed: the box is seen as a card (fill, stroke, screen, or a background part holding the rest). */
export function framed(ctx, info) {
  let memo = ctx.cache.get('q:framed');
  if (!memo) {
    memo = new Map();
    ctx.cache.set('q:framed', memo);
  }
  const id = info.node.id;
  if (memo.has(id)) return memo.get(id);
  const n = info.node;
  let out = false;
  if (n.type === 'text' || n.isPage) out = false;
  else if (n.type === 'board' && (!info.parent || info.parent.node.isPage)) out = true;
  else if (n.type === 'image' || (n.fills ?? []).some((f) => visibleFill(ctx, f))) out = true;
  else if ((n.strokes ?? []).length > 0) out = true;
  else if ((n.type === 'board' || n.type === 'group') && info.children.length >= 2) {
    const first = info.children[0];
    out = !!first.node.opaque && containsBox(first.box, union(info.children.slice(1).map((c) => c.box)), ctx.tol.eps);
  }
  memo.set(id, out);
  return out;
}

/** §4 Content box and FR-2.1 free edges of one part. */
export function partBox(info) {
  const b = info.box;
  const out = { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, w: b.w, h: b.h, freeLeft: false, freeRight: false, wraps: false };
  const n = info.node;
  if (n.type !== 'text') return out;
  const cb = textContentBox(n);
  const tb = cb.source === 'line-box';
  const xs = tb ? cb.x : [b.x0, b.x1];
  const ys = tb ? cb.y : [b.y0, b.y1];
  const contentHeight = ys[1] - ys[0];
  const wraps = n.growType !== 'auto-width' && Number.isFinite(n.fontSize) && contentHeight >= 1.5 * n.fontSize * (n.lineHeight ?? 1.2);
  const align = n.align ?? 'left';
  const left = align === 'right' || align === 'center';
  const right = align === 'left' || align === 'center';
  out.x0 = xs[0];
  out.x1 = xs[1];
  out.y0 = ys[0];
  out.y1 = ys[1];
  out.wraps = wraps;
  if (wraps) {
    // the free edges of a wrapping text are the wrap column: the own box
    if (left) out.x0 = b.x0;
    if (right) out.x1 = b.x1;
  } else {
    out.freeLeft = left;
    out.freeRight = right;
  }
  out.w = out.x1 - out.x0;
  out.h = out.y1 - out.y0;
  return out;
}

const areaIn = (box, U) => Math.max(0, Math.min(box.x1, U.x1) - Math.max(box.x0, U.x0)) * Math.max(0, Math.min(box.y1, U.y1) - Math.max(box.y0, U.y0));

/** FR-2.1: the parts of a unit and the ones that are its background. */
export function unitParts(ctx, unit) {
  const key = 'q:parts:' + unit.id;
  let out = ctx.cache.get(key);
  if (out) return out;
  const eps = ctx.tol.eps;
  const U = unit.info.box;
  const all = unit.info.children.filter((c) => !c.rotated);
  const isText = (c) => c.node.type === 'text';
  const uArea = U.w * U.h;
  const bg = new Set();
  if (uArea > 0) for (const c of all) if (!isText(c) && areaIn(c.box, U) >= ctx.tol.q1.background * uArea - GUARD) bg.add(c);
  const rest = all.filter((c) => !bg.has(c));
  if (rest.length >= 2) {
    // a part holds all the others iff it holds the union of every part (it holds itself): linear
    const R = union(rest.map((o) => o.box));
    for (const c of rest) if (!isText(c) && containsBox(c.box, R, eps)) bg.add(c);
  }
  out = { all, background: all.filter((c) => bg.has(c)), content: all.filter((c) => !bg.has(c)) };
  ctx.cache.set(key, out);
  return out;
}

export const insets = (box, U) => ({ left: box.x0 - U.x0, right: U.x1 - box.x1, top: box.y0 - U.y0, bottom: U.y1 - box.y1 });

/** A visible fill or a stroke of the node itself (§4 Framed, without the screen and background-child cases). */
export const ownFrame = (ctx, node) => (node.fills ?? []).some((f) => visibleFill(ctx, f)) || (node.strokes ?? []).length > 0;

/** §4 Visible boxes: what is seen for a part, looking through unframed wrappers for `levels` levels. */
export function visibleBoxes(ctx, info, levels = ctx.tol.q5.levels) {
  // FR-1.2, N-26: no rule runs inside an icon; it is one box, framed by its own fill or stroke
  if (info.isUnit && info.unit.role === 'icon') return [{ info, box: partBox(info), framed: ownFrame(ctx, info.node) }];
  const n = info.node;
  if (n.type === 'text' || ownImage(n) || framed(ctx, info)) return [{ info, box: partBox(info), framed: framed(ctx, info) }];
  if (info.children.length && levels > 0) return info.children.filter((c) => !c.rotated).flatMap((c) => visibleBoxes(ctx, c, levels - 1));
  return [];
}

// ---------------------------------------------------------------- margins (FR-2.1, FR-2.2, FR-2.4)

/** The height of a tab bar or tool bar at most. */
const BAR = 120;

/** One of at least three parts of one size side by side, with equal steps between them. */
function spreadEvenly(boxes, b) {
  const like = (a, c) => Math.abs(a - c) <= 2;
  const row = boxes.filter((o) => like(o.y0 + o.y1, b.y0 + b.y1) && like(o.w, b.w) && like(o.h, b.h)).map((o) => o.x0).sort((a, c) => a - c);
  return row.length >= 3 && row.every((x, i) => i < 2 || like(x - row[i - 1], row[1] - row[0]));
}

/**
 * The side margins of the content parts of a unit; free text edges, the ones behind another part and what lies on a
 * card give none.
 */
export function sideMargins(ctx, unit) {
  const key = 'q:margins:' + unit.id;
  let out = ctx.cache.get(key);
  if (out) return out;
  out = [];
  ctx.cache.set(key, out);
  const t = ctx.tol.q1;
  const eps = ctx.tol.eps;
  const U = unit.info.box;
  const W = U.w;
  const { content, all } = unitParts(ctx, unit);
  if (W <= 0 || content.length > t.maxParts) return out;
  // a bar: a low framed part from side to side; a page's background is none
  const bands = all.filter((o) => o.node.type !== 'text' && framed(ctx, o) && o.box.h <= BAR && insets(o.box, U).left <= eps && insets(o.box, U).right <= eps);
  const boxes = content.map((p) => partBox(p));
  // what covers nearly all the unit is its background (as in unitParts), never a card
  const sheet = t.background * U.w * U.h - GUARD;
  const lim = t.anchor * W;
  content.forEach((p, i) => {
    const b = boxes[i];
    // its place is its card's matter: an earlier framed part, no background, that it lies on and that does not span the unit
    const onCard = all.some((o) => {
      if (o.node === p.node || o.index > p.index || o.node.type === 'text' || areaIn(o.box, U) >= sheet || !framed(ctx, o) || !liesOn(o.box, b) || floats(p.node, b, o.box)) return false;
      const card = insets(o.box, U);
      return card.left > eps || card.right > eps;
    });
    if (onCard) return;
    // items spread over a band (a tab bar) have their places from each other, not from the edges
    if (bands.some((o) => o !== p && liesOn(o.box, b)) && spreadEvenly(boxes, b)) return;
    const { left: l, right: r } = insets(b, U);
    const rawL = l <= lim + GUARD;
    const rawR = r <= lim + GUARD;
    const anchoredL = rawL && (rawR || l <= r + eps);
    const anchoredR = rawR && (rawL || r <= l + eps);
    const occluded = (side) =>
      content.some((o, j) => {
        if (o === p) return false;
        const ob = boxes[j];
        if (!(overlap1d(ob.y0, ob.y1, b.y0, b.y1) > eps)) return false;
        return side === 'left' ? ob.x1 <= b.x0 + eps : ob.x0 >= b.x1 - eps;
      });
    const left = anchoredL && l > eps && !b.freeLeft && !occluded('left');
    const right = anchoredR && r > eps && !b.freeRight && !occluded('right');
    const wide = left && right;
    if (left) out.push({ part: p, side: 'left', value: l, wide, box: b });
    if (right) out.push({ part: p, side: 'right', value: r, wide, box: b });
  });
  return out;
}

/** FR-2.2, FR-2.4: the margins grouped into distinct values, and the group the others should follow. */
export function marginGroups(ctx, unit) {
  const key = 'q:groups:' + unit.id;
  let out = ctx.cache.get(key);
  if (out) return out;
  const margins = [...sideMargins(ctx, unit)].sort((a, b) => a.value - b.value || a.box.y0 - b.box.y0 || (a.part.node.id < b.part.node.id ? -1 : a.part.node.id > b.part.node.id ? 1 : 0));
  const groups = [];
  let at = 0;
  for (const c of clusters(margins.map((m) => m.value), ctx.tol.q1.near)) {
    const items = margins.slice(at, at + c.length);
    at += c.length;
    groups.push({ value: mode(c, ctx.tol.eps), items, sides: items.length, top: Math.min(...items.map((m) => m.box.y0)) });
  }
  // N-23: a margin that Q-2 calls crowded is never preferred over one it does not
  const tight = (g) => crowded(ctx.tol.eps, ctx.tol.q2.lo, g.value);
  let target = null;
  for (const g of groups) {
    if (!target || (tight(target) && !tight(g))) target = g;
    else if (tight(g) && !tight(target)) continue;
    else if (g.sides > target.sides) target = g;
    else if (g.sides === target.sides) {
      if (g.top < target.top - ctx.tol.eps) target = g;
      else if (Math.abs(g.top - target.top) <= ctx.tol.eps && g.value > target.value) target = g;
    }
  }
  out = { margins, groups, target };
  ctx.cache.set(key, out);
  return out;
}

// ---------------------------------------------------------------- paddings (§4)

/** The space between the content parts of a unit and its box; null when there is no content part. */
export function paddings(ctx, unit) {
  const { content } = unitParts(ctx, unit);
  if (!content.length) return null;
  const c = union(content.map((p) => partBox(p)));
  return { ...insets(c, unit.info.box), content: c };
}
