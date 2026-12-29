// Q-12 Text on the card's edge (SRS-28 FR-4, FR-5). Pure.
import { textContentBox } from './containers';
import { cleanName, containsBox, fmt, GUARD, labelOf, listNames, overlap1d, r1 } from './shared';
import { marginGroups, ownFrame, partBox, underIcon, unitParts } from './quality';
import { collide } from './q6TextFit';
import { ownColour, paintAt, sameColour, sceneOf, separates, visBox } from './paint';

const SIDES = ['left', 'right', 'top', 'bottom'];
const joinWords = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items[0]);

/** Flush.flush: the text is on the edge (a distance within eps, either way). */
export const flush = (eps, d) => Math.abs(d) <= eps + GUARD;

const isScreen = (i) => i.isUnit && i.unit.role === 'screen';

/** FR-4.1: the surface a text is seen on: an earlier sibling rectangle that holds it, else the nearest ancestor with a fill or a stroke; looks through unframed wrappers; never a screen. */
function surfaceOf(ctx, T) {
  const t = ctx.tol.q12;
  const eps = ctx.tol.eps;
  for (let cur = T; cur.parent; cur = cur.parent) {
    const p = cur.parent;
    if (p.node.isPage) return null;
    if (p.children.length <= t.maxChildren) {
      let best = null;
      for (const s of p.children) {
        if (s.index >= cur.index) break;
        if (s.node.type === 'rectangle' && !s.rotated && ownFrame(ctx, s.node) && containsBox(s.box, T.box, eps)) best = s;
      }
      if (best) return best;
    }
    if (p.rotated || isScreen(p)) return null;
    if (ownFrame(ctx, p.node)) return p;
  }
  return null;
}

/** FR-4.2: the sides of a text that are known, with their distance to the surface. */
function flushSides(ctx, T, S) {
  const eps = ctx.tol.eps;
  const lo = ctx.tol.q2.lo;
  const n = T.node;
  const b = partBox(T);
  const cb = textContentBox(n);
  const line = cb.source === 'line-box';
  const U = S.box;
  const align = n.align ?? 'left';
  const out = [];
  // left and right: not a free end; a wrap column counts only when the measured glyphs come near the edge too
  const colLeft = b.wraps && (align === 'right' || align === 'center');
  const colRight = b.wraps && (align === 'left' || align === 'center');
  if (!b.freeLeft && flush(eps, b.x0 - U.x0) && (!colLeft || (line && cb.x[0] - U.x0 < lo - GUARD))) out.push('left');
  if (!b.freeRight && flush(eps, U.x1 - b.x1) && (!colRight || (line && U.x1 - cb.x[1] < lo - GUARD))) out.push('right');
  const va = n.verticalAlign ?? 'top';
  // FR-4.4: a label that fills the height of a control is normal, also when only its box says so (nothing measured)
  const control = U.h <= ctx.tol.q12.controlHeight;
  const fills = control && flush(eps, T.box.y0 - U.y0) && flush(eps, U.y1 - T.box.y1);
  const grows = line || n.growType === 'auto-width' || n.growType === 'auto-height';
  if ((grows || va === 'top') && flush(eps, b.y0 - U.y0)) out.push('top');
  if ((grows || va === 'bottom') && flush(eps, U.y1 - b.y1)) out.push('bottom');
  if (fills || (control && out.includes('top') && out.includes('bottom'))) return out.filter((s) => s !== 'top' && s !== 'bottom');
  return out;
}

/** FR-4.3: can the edge of the surface be seen on this side, next to the text? */
function edgeSeen(ctx, scene, S, sColour, side, T) {
  const t = ctx.tol.q11;
  if (separates(S, sColour, t)) return true;
  const V = visBox(S);
  const tb = T.box;
  const mx = Math.min(Math.max((tb.x0 + tb.x1) / 2, V.x0), V.x1);
  const my = Math.min(Math.max((tb.y0 + tb.y1) / 2, V.y0), V.y1);
  const h = t.hair;
  const [x, y] = side === 'left' ? [V.x0 - h, my] : side === 'right' ? [V.x1 + h, my] : side === 'top' ? [mx, V.y0 - h] : [mx, V.y1 + h];
  const p = paintAt(scene, x, y);
  if (p.kind === 'outside' || p.kind === 'unread') return false;
  if (p.kind === 'unknown' || !sColour) return true;
  return !sameColour(p.colour, sColour, t.colour);
}

/** The parts drawn on a surface: the content of a unit, the children of a box, or the later siblings a rectangle holds. */
function contentOf(ctx, S) {
  if (S.node.type === 'rectangle' && S.parent) return S.parent.children.filter((o) => o.index > S.index && !o.rotated && containsBox(S.box, o.box, ctx.tol.eps));
  if (!S.isUnit) return S.children.filter((c) => !c.rotated);
  const back = new Set(unitParts(ctx, S.unit).background);
  return S.children.filter((c) => !c.rotated && !(back.has(c) && !c.hasText));
}

const holds = (a, T) => { for (let p = T; p; p = p.parent) if (p === a) return true; return false; };

/** FR-5.3: the moves that put the texts `m` px inside, or null when they could cause another finding. */
function movesOf(ctx, S, items, m) {
  const eps = ctx.tol.eps;
  const lo = ctx.tol.q2.lo;
  const parts = contentOf(ctx, S);
  const U = S.box;
  const by = new Map();
  const add = (info, dx, dy, width) => {
    const o = by.get(info) ?? { dx: 0, dy: 0 };
    o.dx += dx;
    o.dy += dy;
    if (width !== undefined) o.width = width;
    by.set(info, o);
  };
  let grow = 0;
  const sides = new Set(items.flatMap((i) => i.sides));
  if (items.some((i) => i.text.managed) || S.managed) return null;
  for (const { text: T, sides: ts } of items) {
    const L = ts.includes('left');
    const R = ts.includes('right');
    if (!L && !R) continue;
    const mover = parts.find((p) => holds(p, T)) ?? T;
    if (mover.managed) return null;
    if (by.has(mover)) continue; // a wrapper that holds several flush texts moves once
    const mb = mover.box;
    const pb = mover === T ? partBox(T) : null;
    const far = L ? U.x1 - mb.x1 : mb.x0 - U.x0;
    const farFree = !!pb && (L ? pb.freeRight : pb.freeLeft);
    if (!(L && R) && (far - m >= lo - GUARD || (farFree && far - m >= -GUARD))) { add(mover, L ? m : -m, 0); continue; }
    // no room to move: the box gets narrower, its far edge stays; only a one-line text whose measured line still fits
    if (!pb || T.node.growType === 'auto-width' || pb.wraps) return null;
    const cb = textContentBox(T.node);
    const w = mb.w - m * (L && R ? 2 : 1);
    if (cb.source !== 'line-box' || cb.x[1] - cb.x[0] > w + eps) return null;
    add(mover, L ? m : 0, 0, r1(w));
  }
  if (sides.has('top')) {
    for (const p of parts) { if (p.managed) return null; add(p, 0, m); }
    const c = parts.length ? Math.max(...parts.map((p) => p.box.y1)) : U.y1;
    if (U.y1 - (c + m) < lo - GUARD) grow += m;
  }
  if (sides.has('bottom')) grow += m;
  const moves = [];
  if (grow) {
    // the surface gets taller: nothing may sit next to its new edge
    const up = S.parent;
    const end = U.y1 + grow;
    const edge = up.box.y1 - end;
    // never to the parent's end: the two would merge (Q-11)
    if (!(up.node.isPage || edge >= lo - GUARD)) return null;
    for (const o of up.children) {
      if (o === S || o.rotated || containsBox(U, o.box, eps) || !(overlap1d(o.box.x0, o.box.x1, U.x0, U.x1) > eps)) continue;
      // nor past or near the end of a shape it stands on, wholly or in part: that shape goes on `lo` past the new edge
      if (o.index < S.index && overlap1d(o.box.y0, o.box.y1, U.y0, U.y1) > eps && o.box.y1 - end < lo - GUARD) return null;
      if (o.box.y0 >= U.y1 - eps && o.box.y0 - end < ctx.tol.q5.lo - GUARD) return null;
    }
    // a box moves its children with it, so the surface itself is not moved: only made taller
    moves.push({ shapeId: S.node.id, dx: 0, dy: 0, height: r1(U.h + grow) });
  }
  for (const [info, o] of by) moves.push({ shapeId: info.node.id, dx: r1(o.dx), dy: r1(o.dy), ...(o.width !== undefined ? { width: o.width } : {}) });
  // no moved part may land on a part that stays
  const moved = new Set(by.keys());
  const shift = (p) => { const o = by.get(p); const b = p.box; return o ? { x0: b.x0 + o.dx, y0: b.y0 + o.dy, x1: b.x0 + o.dx + (o.width ?? b.w), y1: b.y1 + o.dy } : b; };
  for (const a of moved) for (const o of parts) if (o !== a && !(moved.has(o) && by.get(o).dx === by.get(a).dx && by.get(o).dy === by.get(a).dy) && collide(eps, shift(a), shift(o))) return null;
  return moves;
}

function run(ctx) {
  const t = ctx.tol.q12;
  const groups = new Map();
  let seen = 0;
  for (const T of ctx.index.order) {
    const n = T.node;
    if (n.type !== 'text' || !T.inScope || T.rotated || underIcon(T)) continue;
    seen += 1;
    if (seen > t.maxTexts) break;
    const S = surfaceOf(ctx, T);
    if (!S) continue;
    let sides = flushSides(ctx, T, S);
    if (!sides.length) continue;
    const scene = sceneOf(ctx, S);
    if (!scene || scene.cut) continue;
    const sColour = ownColour(S);
    sides = sides.filter((s) => edgeSeen(ctx, scene, S, sColour, s, T));
    if (!sides.length) continue;
    if (!groups.has(S)) groups.set(S, []);
    groups.get(S).push({ text: T, sides });
  }
  for (const [S, items] of groups) {
    const name = cleanName(S.node);
    const control = S.box.h <= t.controlHeight;
    const lo = control ? ctx.tol.q2.loControl : ctx.tol.q2.lo;
    const g = S.isUnit ? marginGroups(ctx, S.unit).target : null;
    const m = g && g.value >= lo && g.value <= t.maxPad ? g.value : control ? t.padControl : t.pad;
    const sides = SIDES.filter((s) => items.some((i) => i.sides.includes(s)));
    const edges = `${joinWords(sides)} edge${sides.length > 1 ? 's' : ''}`;
    const labels = items.map((i) => labelOf(i.text.node));
    const message = items.length === 1
      ? `"${labels[0]}" touches the ${edges} of "${name}"`
      : `${items.length} texts touch the ${edges} of "${name}": ${listNames(labels)}`;
    // the padding of a layout only moves what the layout places
    const parts = S.node.layout ? contentOf(ctx, S) : [];
    const placed = !!S.node.layout && items.every((i) => (parts.find((p) => holds(p, i.text)) ?? i.text).managed);
    const layout = placed ? S : items.every((i) => i.text.managed && i.text.parent === items[0].text.parent) ? items[0].text.parent : null;
    let fix;
    if (layout) {
      fix = { action: 'padding', shapeId: layout.node.id, value: r1(m), text: `Set the ${joinWords(sides)} padding of "${cleanName(layout.node)}" to ${fmt(m)} px` };
    } else {
      const moves = movesOf(ctx, S, items, m);
      const text = `Leave ${fmt(m)} px between the text and the ${edges} of "${name}"`;
      fix = moves ? { action: 'inset', shapeId: items[0].text.node.id, value: r1(m), moves, text } : { action: 'inset', shapeId: items[0].text.node.id, value: r1(m), text: `${text} (move the content in, or make "${name}" larger)` };
    }
    ctx.report({
      rule: 'Q-12',
      variant: sides.join('+'),
      level: 'warning',
      unitLevel: false,
      shapes: items.map((i) => i.text),
      container: S,
      measured: { kind: 'flush', sides, texts: items.length, lo, margin: r1(m) },
      limit: lo,
      excess: 1,
      keyNumbers: { lengths: [items.length] },
      message,
      fix,
    });
  }
}

export const q12 = {
  id: 'Q-12',
  name: "Text on the card's edge",
  levels: ['warning'],
  need: ['text', 'textBounds', 'layout', 'strokes', 'shadows'],
  siblings: false,
  run,
};
