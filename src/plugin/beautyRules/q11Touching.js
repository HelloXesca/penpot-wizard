// Q-11, the second kind: two or more cards of one colour that touch (SRS-28 FR-8). Pure.
import { toHex } from '../colourMath';
import { findRows } from './b3UnevenSpacing';
import { cleanName, containsBox, fmt, GUARD, listNames, mode, overlap1d, r1 } from './shared';
import { ownFrame, partBox } from './quality';
import { paintAt, sameColour, separates, visBox } from './paint';

const AXES = { x: ['x0', 'x1', 'y0', 'y1'], y: ['y0', 'y1', 'x0', 'x1'] };
const above = (a, b) => { for (let p = b.parent; p; p = p.parent) if (p === a) return true; return false; };

/** Touching.touches: the far edge of the first card (`end`) and the near edge of the second (`start`) meet. */
export const meets = (near, end, start) => Math.abs(start - end) <= near + GUARD;

/**
 * Touching.shifts: how far each card of a run moves so that every seam is `gap`. `seams[i]` is the distance now
 * between card i and card i + 1; the first card stays.
 */
export function shifts(seams, gap) {
  const out = [0];
  for (const g of seams) out.push(out[out.length - 1] + gap - g);
  return out;
}

/** Does the shape lie on an edge of its screen? */
export const onScreenEdge = (screen, info, near) => {
  const b = visBox(info);
  const S = screen.box;
  return b.x0 <= S.x0 + near || b.y0 <= S.y0 + near || b.x1 >= S.x1 - near || b.y1 >= S.y1 - near;
};

/** The seam of two cards on one axis, when they touch there and nothing else is seen between them; else null. */
function seamOf(ctx, A, B, u) {
  const t = ctx.tol.q11;
  const h = t.hair;
  const [u0, u1, v0, v1] = AXES[u];
  const a = visBox(A.info);
  const b = visBox(B.info);
  if (!meets(t.near, a[u1], b[u0])) return null;
  const lo = Math.max(a[v0], b[v0]);
  const len = Math.min(a[v1], b[v1]) - lo;
  if (len <= t.near) return null;
  const c = A.colour;
  const s = (a[u1] + b[u0]) / 2;
  // a gap wider than a hair shows what is behind it
  for (const w of [a[u1] - h, ...(b[u0] - a[u1] > h + GUARD ? [s] : []), b[u0] + h]) {
    for (const v of [lo + len / 4, lo + len / 2, lo + (3 * len) / 4]) {
      const p = paintAt(A.scene, ...(u === 'x' ? [w, v] : [v, w]));
      if (p.kind !== 'colour' || !sameColour(p.colour, c, t.colour)) return null;
      const o = p.owner;
      if (!o || o === A.info || o === B.info) continue;
      const q = visBox(o);
      // a stroke or a drop shadow of another shape at the seam shows where one card ends
      if ((Math.abs(q[u0] - s) <= t.near || Math.abs(q[u1] - s) <= t.near) && separates(o, c, t, { inner: false })) return null;
    }
  }
  return { a: A, b: B, u, g: b[u0] - a[u1] };
}

/** Do the two cards touch? The seams (one, or none). */
function seamsOf(ctx, A, B) {
  const t = ctx.tol.q11;
  // a card never touches what it is part of; a shape inside another has no edge facing it
  if (!sameColour(A.colour, B.colour, t.colour) || above(A.info, B.info) || above(B.info, A.info)) return [];
  const screen = A.scene.screen;
  // app chrome: two shapes that both lie on the screen's edge are meant to touch
  if (onScreenEdge(screen, A.info, t.near) && onScreenEdge(screen, B.info, t.near)) return [];
  const out = [];
  for (const u of ['x', 'y']) {
    const seam = seamOf(ctx, A, B, u) ?? seamOf(ctx, B, A, u);
    if (seam) out.push(seam);
  }
  return out;
}

/** Is the paint just outside the cluster's cards another colour on at least two of the four sides? */
function looksLikeCards(ctx, members) {
  const t = ctx.tol.q11;
  const boxes = members.map((m) => visBox(m.info));
  let sides = 0;
  for (const u of ['x', 'y']) {
    const [u0, u1, v0, v1] = AXES[u];
    for (const [key, dir] of [[u0, -1], [u1, 1]]) {
      // every member's side, so a notch of another colour counts; a point on another member shows the card colour
      const differs = boxes.some((b) => {
        const w = b[key] + dir * t.hair;
        const v = (b[v0] + b[v1]) / 2;
        const p = paintAt(members[0].scene, ...(u === 'x' ? [w, v] : [v, w]));
        return p.kind === 'colour' && !sameColour(p.colour, members[0].colour, t.colour);
      });
      if (differs) sides += 1;
    }
  }
  return sides >= 2;
}

/** The deepest shape that holds all the members. */
function holderOf(members) {
  let out = members[0].info.parent;
  while (out && !members.every((m) => above(out, m.info))) out = out.parent;
  return out;
}

/** The connected groups of touching cards that look like cards: { members, seams, container }. */
export function touchingClusters(ctx, cards) {
  const t = ctx.tol.q11;
  const boxes = cards.map((c) => visBox(c.info));
  const root = cards.map((_, i) => i);
  const find = (i) => (root[i] === i ? i : (root[i] = find(root[i])));
  const seams = [];
  const reach = t.near + GUARD;
  for (let i = 0; i < cards.length; i += 1) {
    for (let j = i + 1; j < cards.length; j += 1) {
      const a = boxes[i];
      const b = boxes[j];
      if (b.x0 > a.x1 + reach || a.x0 > b.x1 + reach || b.y0 > a.y1 + reach || a.y0 > b.y1 + reach) continue;
      const found = seamsOf(ctx, cards[i], cards[j]);
      if (!found.length) continue;
      seams.push(...found);
      root[find(j)] = find(i);
    }
  }
  const groups = new Map();
  cards.forEach((c, i) => {
    const k = find(i);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(c);
  });
  const order = (m, n) => m.info.box.y0 - n.info.box.y0 || m.info.box.x0 - n.info.box.x0 || (m.info.node.id < n.info.node.id ? -1 : 1);
  return [...groups.values()]
    .filter((m) => m.length > 1 && looksLikeCards(ctx, m))
    .map((m) => ({ members: m.sort(order), seams: seams.filter((s) => m.includes(s.a)), container: holderOf(m) }));
}

/** The gap the children of `holder` already use on an axis (the most common), when it is 8 to 64 px; else 16. */
function gapOf(ctx, holder, u) {
  const t = ctx.tol.q11;
  const eps = ctx.tol.eps;
  const [u0, u1] = AXES[u];
  const gaps = [];
  for (const row of findRows(holder.children.filter((c) => !c.rotated), u, eps)) {
    for (let i = 1; i < row.length; i += 1) {
      const g = row[i].box[u0] - row[i - 1].box[u1];
      if (g > t.near) gaps.push(g);
    }
  }
  const g = gaps.length ? mode(gaps, eps) : 0;
  return g >= ctx.tol.q2.lo - GUARD && g <= t.maxGap + GUARD ? r1(g) : t.gap;
}

/** How far apart two boxes are on the axis that separates them most; negative when they overlap. */
const apart = (a, b) => Math.max(b.x0 - a.x1, a.x0 - b.x1, b.y0 - a.y1, a.y0 - b.y1);

/** Does a card hang partly off a surface drawn under it? Moving its neighbours would change what it merges with. */
const hangsOff = (ctx, scene, members) => members.some(({ info }) => ctx.index.order.slice(scene.screen.index, info.index).some(
  (o) => ownFrame(ctx, o.node) && apart(info.box, o.box) < -ctx.tol.eps && !containsBox(o.box, info.box, ctx.tol.eps) && !containsBox(info.box, o.box, ctx.tol.eps)));

/** Are the moved boxes nearer than they were, or side by side over a longer stretch? */
const closer = (a, b, na, nb, eps) =>
  apart(na, nb) < apart(a, b) - eps || ['x0', 'y0'].some((u0) => {
    const u1 = u0 === 'x0' ? 'x1' : 'y1';
    return overlap1d(na[u0], na[u1], nb[u0], nb[u1]) > Math.max(0, overlap1d(a[u0], a[u1], b[u0], b[u1])) + eps;
  });

/** The moves that push the later cards of a run along `u` by `shift`, or null when a card would leave its room or meet another shape. */
function movesOf(ctx, scene, shift, u) {
  const eps = ctx.tol.eps;
  const lo = ctx.tol.q2.lo;
  const [u0, u1] = AXES[u];
  const by = new Map();
  for (const [m, d] of shift) {
    if (!(d > eps)) continue;
    // a rectangle card takes what it holds along; a board takes its children
    for (const item of [m.info, ...(m.held ?? [])]) {
      if (item.managed) return null;
      by.set(item, d);
    }
  }
  const moveOf = (o) => { for (let p = o; p; p = p.parent) if (by.has(p)) return by.get(p); return 0; };
  const moved = (o) => { const d = moveOf(o); const b = o.box; return { ...b, [u0]: b[u0] + d, [u1]: b[u1] + d }; };
  const root = scene.screen;
  const shapes = ctx.index.order.slice(root.index, root.index + root.count);
  for (const [m, d] of shift) {
    if (!(d > eps)) continue;
    const info = m.info;
    const box = info.box;
    const next = moved(info);
    for (let a = info.parent; a && !a.node.isPage; a = a.parent) {
      if ((ownFrame(ctx, a.node) || a.node.clip) && a.box[u1] - next[u1] < lo - GUARD) return null;
    }
    for (const o of shapes) {
      if (o === info || above(o, info) || above(info, o) || !(o.node.type === 'text' || ownFrame(ctx, o.node))) continue;
      const q = moved(o);
      const over = apart(box, o.box) < -eps;
      if (over && containsBox(box, o.box, eps)) {
        // what the card hides stays hidden; anything drawn over the card goes along with it, or stops the move
        if (o.index < info.index ? containsBox(next, o.box, eps) : by.has(o)) continue;
        return null;
      }
      if (over) {
        // what the card stands on must go on past it; anything drawn over it stops the move
        if (o.index > info.index || q[u1] - next[u1] < lo - GUARD) return null;
      } else if (apart(next, q) < lo - GUARD && closer(box, o.box, next, q, eps)) return null; // no closer than Q-5 allows, and no longer a side by side
    }
  }
  return [...by].map(([item, d]) => ({ shapeId: item.node.id, dx: u === 'x' ? r1(d) : 0, dy: u === 'y' ? r1(d) : 0 }));
}

/** The moves that shorten each card with a seam after it, or null when its size or what is drawn on it does not allow it. */
function cutsOf(ctx, scene, seams, gap, u) {
  const t = ctx.tol.q11;
  const eps = ctx.tol.eps;
  const lo = ctx.tol.q2.lo;
  const [, u1] = AXES[u];
  const need = new Map();
  for (const s of seams) need.set(s.a, Math.max(need.get(s.a) ?? 0, gap - s.g));
  const moves = [];
  for (const [m, k] of need) {
    const { info } = m;
    const len = u === 'x' ? info.box.w : info.box.h;
    // what is left is still a card, so no card ever loses half: the gap is at most 65 px
    if (info.managed || !(len - k > t.minSize + GUARD) || Math.abs(visBox(info)[u1] - info.box[u1]) > eps) return null;
    // what a board that was not read holds is not known
    if (m.unit && info.node.unread) return null;
    // what is drawn on the card, its own content or not, keeps 8 px to the new edge
    const end = info.box[u1] - k;
    const root = scene.screen;
    for (const o of ctx.index.order.slice(info.index + 1, root.index + root.count)) {
      if (!(o.node.type === 'text' || ownFrame(ctx, o.node)) || !(apart(info.box, o.box) < -eps)) continue;
      if (partBox(o)[u1] > end - lo + GUARD || o.box[u1] > end + eps) return null;
    }
    moves.push({ shapeId: info.node.id, dx: 0, dy: 0, [u === 'x' ? 'width' : 'height']: r1(len - k) });
  }
  return moves;
}

const GAP_WORDS = { x: 'column gap', y: 'row gap', xy: 'row and column gaps' };

function fixOf(ctx, { members, seams, container }) {
  const axes = [...new Set(seams.map((s) => s.u))].sort();
  const axis = axes.join('');
  const gaps = axes.map((u) => gapOf(ctx, container, u));
  const gap = Math.max(...gaps);
  const where = members.length === 2 ? 'between them' : 'between the cards';
  const text = `Leave ${fmt(gap)} px ${where}`;
  const P = members[0].info.parent;
  if (P.node.layout && members.every((m) => m.info.managed && m.info.parent === P)) {
    // a gap that is already large enough changes nothing: the cards overlap or have margins
    if (axes.some((u) => (P.node[u === 'x' ? 'columnGap' : 'rowGap'] ?? 0) >= gap - GUARD)) return { axis, gap, fix: { action: 'none', text } };
    return { axis, gap, fix: { action: 'gap', shapeId: P.node.id, value: gap, text: `Set the ${GAP_WORDS[axis]} of "${cleanName(P.node)}" to ${fmt(gap)} px` } };
  }
  // cards that touch on both axes: no simple safe move
  if (axes.length > 1) return { axis, gap, fix: { action: 'none', text } };
  if (hangsOff(ctx, members[0].scene, members)) return { axis, gap, fix: { action: 'none', text } };
  const u = axes[0];
  const [u0] = AXES[u];
  const shift = new Map(members.map((m) => [m, 0]));
  for (const m of [...members].sort((a, b) => a.info.box[u0] - b.info.box[u0])) {
    for (const s of seams) if (s.a === m) shift.set(s.b, Math.max(shift.get(s.b), shifts([s.g], gap)[1] + shift.get(m)));
  }
  const many = (list, verb) => (list.length === 1 ? `"${cleanName(list[0].info.node)}"` : `${list.length} cards`) + ` ${verb}`;
  const pushed = movesOf(ctx, members[0].scene, shift, u);
  if (pushed) {
    const list = members.filter((m) => shift.get(m) > ctx.tol.eps);
    const far = list.length === 1 ? `${fmt(shift.get(list[0]))} px ` : '';
    const words = `${text} (move ${many(list, `${far}${u === 'x' ? 'right' : 'down'}`)})`;
    return { axis, gap, fix: { action: 'move', shapeId: pushed[0].shapeId, dx: pushed[0].dx, dy: pushed[0].dy, value: gap, moves: pushed, text: words } };
  }
  const cut = cutsOf(ctx, members[0].scene, seams, gap, u);
  if (cut) {
    const list = members.filter((m) => seams.some((s) => s.a === m));
    const word = u === 'x' ? 'narrower' : 'shorter';
    const by = list.length === 1 ? `${fmt(gap - Math.min(...seams.map((s) => s.g)))} px ` : '';
    const [{ shapeId, dx, dy, ...size }] = cut;
    return { axis, gap, fix: { action: 'resize', shapeId, ...size, value: gap, moves: cut, text: `${text} (make ${many(list, `${by}${word}`)})` } };
  }
  return { axis, gap, fix: { action: 'none', text } };
}

/** One finding for one cluster. */
export function reportTouching(ctx, cluster) {
  const { members, container } = cluster;
  const { axis, gap, fix } = fixOf(ctx, cluster);
  const names = members.map((m) => cleanName(m.info.node));
  const message = members.length === 2
    ? `"${names[0]}" and "${names[1]}" touch and have the same colour, so they look like one card`
    : `${members.length} cards touch and have the same colour, so they look like one: ${listNames(names)}`;
  ctx.report({
    rule: 'Q-11',
    variant: 'touching',
    level: 'warning',
    unitLevel: false,
    shapes: members.map((m) => m.info),
    container,
    measured: { kind: 'touching', cards: members.length, axis, gap, colour: toHex(members[0].colour) },
    limit: gap,
    excess: 1,
    keyNumbers: { lengths: [members.length] },
    message,
    fix,
  });
}
