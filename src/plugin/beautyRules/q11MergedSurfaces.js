// Q-11 Merged surfaces (SRS-28 FR-2, FR-3). Pure.
import { toHex } from '../colourMath';
import { cleanName, containsBox, fmt, GUARD, overlap1d, r1, r2, union } from './shared';
import { partBox, qualityUnits, underIcon, unitParts, visibleBoxes, insets } from './quality';
import { ownColour, paintAt, sameColour, sceneOf, separates, visBox } from './paint';
import { onScreenEdge, reportTouching, touchingClusters } from './q11Touching';

const SIDES = ['left', 'right', 'top', 'bottom'];
/** The two edges next to an edge, in the order of its cross axis (first: the low end). */
const NEXT = { top: ['left', 'right'], bottom: ['left', 'right'], left: ['top', 'bottom'], right: ['top', 'bottom'] };
const joinWords = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items[0]);

/**
 * Seam.merged: one edge. The card's colour runs through the seam (`innerBefore`, `innerAfter`: the colour seen is the card's own), and
 * there is a band to lose: seen beside the card (`band`), with the card's colour going on past the card's width (`lowAfter`, `highAfter`),
 * or, when nothing is seen beside the card, covered by the card and ending at the seam (`under`).
 */
export const merged = (m) => m.innerBefore && m.innerAfter && (m.band ? m.lowAfter || m.highAfter : m.under);

/**
 * Seam.report: the verdict for a card from the class of its four edges: 'visible', 'merged', 'screen' (the edge is at the
 * screen's edge) or 'other'. One or two merged edges, and no edge next to a merged one that is 'other'.
 */
export function report(c) {
  const m = [c.top, c.right, c.bottom, c.left].filter((v) => v === 'merged').length;
  const bad = (a, b) => (a === 'merged' && b === 'other') || (b === 'merged' && a === 'other');
  return m >= 1 && m <= 2 && !bad(c.top, c.right) && !bad(c.right, c.bottom) && !bad(c.bottom, c.left) && !bad(c.left, c.top);
}

/** Seam.shrinkBy: how much smaller the card (or larger the band) must be for `gap` px of the band to show past the card. */
export const shrinkBy = (over, gap) => over + gap;

const isCol = (p) => p.kind === 'colour';
const OPEN = 'open';
const BAD = 'bad';
const SCREEN = 'screen';

/**
 * One implementation for the four edges: `u` is the axis across the edge (y for top and bottom),
 * `v` the axis along it. `dir` is +1 when the edge is the high end of `u` (bottom, right).
 */
function frameOf(side) {
  const vert = side === 'top' || side === 'bottom';
  const dir = side === 'bottom' || side === 'right' ? 1 : -1;
  const [u0, u1, v0, v1] = vert ? ['y0', 'y1', 'x0', 'x1'] : ['x0', 'x1', 'y0', 'y1'];
  return {
    side, vert, dir, u0, u1, v0, v1,
    edge: (b) => (dir > 0 ? b[u1] : b[u0]),
    far: (b) => (dir > 0 ? b[u0] : b[u1]),
    xy: (u, v) => (vert ? [v, u] : [u, v]),
    pos: vert ? 'dy' : 'dx',
    dim: vert ? 'height' : 'width',
    len: vert ? 'h' : 'w',
  };
}

/** Where the colour beside the card stops being the card's, walking along `v` from the card's edge `E` to `far`: a position, OPEN (it never does) or BAD (not a plain colour). */
function bandEnd(scene, f, v, E, far, c, t, eps) {
  const lo = Math.min(E, far);
  const hi = Math.max(E, far);
  const us = [];
  for (const { vb } of scene.painters) {
    if (v < vb[f.v0] || v > vb[f.v1]) continue;
    for (const u of [vb[f.u0], vb[f.u1]]) if (u > lo + eps && u < hi - eps) us.push(u);
  }
  us.sort((a, b) => Math.abs(a - E) - Math.abs(b - E));
  if (us.length > t.maxRuns) return BAD;
  let prev = E;
  for (const u of [...us, far]) {
    if (Math.abs(u - prev) <= eps) continue;
    const p = paintAt(scene, ...f.xy((prev + u) / 2, v));
    if (!isCol(p)) return BAD;
    if (!sameColour(p.colour, c, t.colour)) return prev;
    prev = u;
  }
  return OPEN;
}

const above = (a, b) => { for (let p = b.parent; p; p = p.parent) if (p === a) return true; return false; };

/** FR-2.9: two shapes side by side that are peers (columns of a row, cards of a stack): they touch, share an edge across the seam and are of similar length along it. */
function peers(info, other, s, f, t) {
  if (!other || other === info || above(other, info) || above(info, other)) return false;
  const a = visBox(info);
  const b = visBox(other);
  if (Math.abs((f.dir > 0 ? b[f.u0] : b[f.u1]) - s) > t.near) return false;
  if (Math.abs(a[f.v0] - b[f.v0]) > t.near && Math.abs(a[f.v1] - b[f.v1]) > t.near) return false;
  const la = a[f.v1] - a[f.v0];
  const lb = b[f.v1] - b[f.v0];
  return Math.max(la, lb) <= t.peerRatio * Math.min(la, lb) + GUARD;
}

/** FR-2.2 to FR-2.6: one edge of a card. A record when the card's colour runs through it (class 'merged'), else null. `open`: the edges next to it beside which no band is seen. */
function edgeOf(ctx, scene, info, c, side, cardOf, mates) {
  const t = ctx.tol.q11;
  const eps = ctx.tol.eps;
  const h = t.hair;
  const f = frameOf(side);
  const { dir } = f;
  const V = visBox(info);
  const E = f.edge(V);
  const far = f.far(V);
  // FR-8.5: a card that touches this one beside the edge counts as part of it: look for the band past the whole run
  const past = (dv) => {
    const [near, far_] = dv > 0 ? [f.v0, f.v1] : [f.v1, f.v0];
    let cur = info;
    let at = V[far_];
    for (;;) {
      const next = (mates.get(cur) ?? []).find((m) => {
        const b = visBox(m.info);
        return Math.abs(b[near] - at) <= t.near + GUARD && b[f.u0] <= E - dir * h && b[f.u1] >= E - dir * h;
      });
      if (!next) return at;
      cur = next.info;
      at = visBox(cur)[far_];
    }
  };
  const vs = [past(-1) - h, past(1) + h];
  const len = V[f.v1] - V[f.v0];
  const inner = [V[f.v0] + len / 4, (V[f.v0] + V[f.v1]) / 2, V[f.v1] - len / 4];
  const P = (u, v) => paintAt(scene, ...f.xy(u, v));
  const same = (p) => isCol(p) && sameColour(p.colour, c, t.colour);
  const diff = (p) => isCol(p) && !sameColour(p.colour, c, t.colour);
  // the band beside the card, on each side: where it ends, OPEN (the card's colour all along) or SCREEN (the screen ends there)
  const first = vs.map((v) => P(E - dir * h, v));
  if (first.some((p) => !isCol(p) && p.kind !== 'outside')) return null;
  const ends = vs.map((v, i) => (!isCol(first[i]) ? SCREEN : diff(first[i]) ? E : bandEnd(scene, f, v, E, far, c, t, eps)));
  if (ends.includes(BAD)) return null;
  const nums = ends.filter((e) => typeof e === 'number');
  let s;
  let under = null;
  if (nums.length) s = dir > 0 ? Math.min(...nums) : Math.max(...nums);
  else {
    // FR-2.3: no band beside the card: the band it covers, when that band ends at the card's edge or before it
    const below = (u, v) => paintAt(scene, ...f.xy(u, v), info.index - 1);
    const U = below((E + far) / 2, inner[1]);
    if (!diff(U) || !U.owner) return null;
    const out = dir * (E - f.edge(visBox(U.owner)));
    if (out < -t.near) return null;
    s = out > eps ? f.edge(visBox(U.owner)) : E;
    if (!inner.every((v) => { const p = below(s - dir * h, v); return diff(p) && p.owner === U.owner; })) return null;
    if (out > eps && !same(below(s + dir * h, inner[1]))) return null;
    under = U.owner;
  }
  const before = vs.map((v, i) => (typeof ends[i] !== 'number' ? null : s === E && ends[i] === E ? first[i] : P(s - dir * h, v)));
  if (before.some((p) => p && !diff(p))) return null;
  const after = vs.map((v) => P(s + dir * h, v));
  const innerBefore = inner.map((v) => P(s - dir * h, v));
  const innerAfter = inner.map((v) => P(E + dir * h, v)); // past the card's own edge: it may stick out of the band
  if (!merged({ innerBefore: innerBefore.every(same), innerAfter: innerAfter.every(same), band: nums.length > 0, lowAfter: same(after[0]), highAfter: same(after[1]), under: !!under })) return null;
  const at = (o) => { const b = visBox(o); return Math.abs(b[f.u0] - s) <= t.near || Math.abs(b[f.u1] - s) <= t.near; };
  // FR-2.6: a stroke or a drop shadow of the band or of the neighbour, at the seam, separates them
  const others = new Set([under, ...before.filter(Boolean).map((p) => p.owner), ...innerAfter.map((p) => p.owner), ...after.filter(same).map((p) => p.owner)]);
  for (const o of others) if (o && o !== info && at(o) && separates(o, c, t, { inner: false })) return null;
  const neighbour = innerAfter[1].owner;
  if (peers(info, neighbour, s, f, t)) return null;
  const bands = under ? [under] : before.filter(Boolean).map((p) => p.owner);
  const band = bands[0] ?? null;
  const over = dir * (E - s);
  // FR-2.3: the band is what the card stands on: drawn before it and under it, not a shape that only touches it,
  // and not a thin line across the seam (a stepper, a timeline)
  const on = (o) => { const b = visBox(o); return o.index < info.index && b[f.u1] - b[f.u0] > t.bandMin + GUARD && overlap1d(b.x0, b.x1, V.x0, V.x1) > eps && overlap1d(b.y0, b.y1, V.y0, V.y1) > eps; };
  if (!bands.every((b) => b && on(b))) return null;
  const how = over > eps ? 'overhang' : band && at(band) ? 'flush' : 'neighbour';
  // FR-2.9: page chrome (a sidebar and a top bar): two shapes that both lie on the screen's edge are meant to touch
  if (how === 'neighbour' && neighbour && onScreenEdge(scene.screen, info, t.near) && onScreenEdge(scene.screen, neighbour, t.near)) return null;
  return { side, f, s, E, V, over, how, band, neighbour, partner: cardOf(neighbour, info), sameBand: bands.every((b) => b === band), open: NEXT[side].filter((_, i) => ends[i] === OPEN), atScreen: NEXT[side].filter((_, i) => ends[i] === SCREEN) };
}

/** The space between what is seen in a card and its box. A background part that holds text or visible parts counts as content, by what it holds. */
function contentBox(ctx, unit) {
  const { background, content } = unitParts(ctx, unit);
  const held = background.flatMap((b) => b.children.filter((c) => !c.rotated).flatMap((c) => visibleBoxes(ctx, c)));
  const boxes = [...content.map((p) => partBox(p)), ...held.map((h) => h.box)];
  return boxes.length ? union(boxes) : null;
}

/** FR-2.1: the shapes that may be cards. A card or section, or a rectangle that holds later siblings. `target`: of the checked shapes. */
function candidates(ctx) {
  const t = ctx.tol.q11;
  const eps = ctx.tol.eps;
  const out = [];
  const checked = new Set(qualityUnits(ctx, ['card', 'section']));
  for (const unit of ctx.index.units) {
    const { info } = unit;
    const n = info.node;
    if ((unit.role !== 'card' && unit.role !== 'section') || underIcon(info) || info.rotated || n.cut === 'cap' || n.cut === 'time' || n.cut === 'depth') continue;
    out.push({ info, unit: true, target: checked.has(unit) });
  }
  for (const parent of ctx.index.order) {
    const n = parent.node;
    if (n.isPage || underIcon(parent)) continue;
    const kids = parent.children;
    if (kids.length < 2 || kids.length > t.maxChildren) continue;
    for (let i = 0; i < kids.length - 1; i += 1) {
      const R = kids[i];
      if (R.node.type !== 'rectangle' || R.rotated || R.box.h <= t.minSize || R.box.w <= t.minSize) continue;
      const held = [];
      for (let j = i + 1; j < kids.length; j += 1) if (!kids[j].rotated && containsBox(R.box, kids[j].box, eps)) held.push(kids[j]);
      if (held.length) out.push({ info: R, unit: false, held, target: R.inScope });
    }
  }
  return out;
}

/**
 * FR-2.1: the cards among them: large, of one opaque colour, on another colour, with no stroke or shadow of their own.
 * The checked ones come first, so the cap never leaves them out.
 */
function cardsOf(ctx) {
  const t = ctx.tol.q11;
  const out = new Map();
  let n = 0;
  for (const cand of candidates(ctx).sort((a, b) => b.target - a.target)) {
    const { info } = cand;
    const V = visBox(info);
    if (V.h <= t.minSize || V.w <= t.minSize) continue;
    const colour = ownColour(info);
    if (!colour) continue;
    const whole = sceneOf(ctx, info);
    if (!whole || whole.cut || whole.screen === info) continue;
    n += 1;
    if (n > t.maxCards) break;
    // only the painters that reach the card count, also for the samples past a run of touching cards (FR-8.5)
    const scene = { ...whole, painters: whole.painters.filter(({ vb }) => vb.x1 >= V.x0 - 1 && vb.x0 <= V.x1 + 1 && vb.y1 >= V.y0 - 1 && vb.y0 <= V.y1 + 1) };
    if (separates(info, colour, t)) continue; // FR-2.6: its own stroke or shadow shows the edge
    // FR-2.1: a card stands on another colour; a wrapper on its own colour never looked like a card
    if (wrapper(scene, info, colour, t)) continue;
    const content = cand.unit ? contentBox(ctx, info.unit) : union(cand.held.map((k) => partBox(k)));
    out.set(info, { ...cand, colour, content, local: scene, scene: whole });
  }
  return out;
}

const SMALLER = { height: 'shorter', width: 'narrower' };
const LARGER = { height: 'taller', width: 'wider' };
const WHERE = { top: 'above it', bottom: 'below it', left: 'to its left', right: 'to its right' };
const REL = { top: 'above', bottom: 'below', left: 'left of', right: 'right of' };

/** FR-3.2: the gap to leave on one edge and the change that leaves it. */
function sizeOf(ctx, info, e) {
  const t = ctx.tol.q11;
  const lo = ctx.tol.q2.lo;
  const { f } = e;
  let gap = t.gap;
  if (e.how !== 'neighbour' && e.band) {
    const B = visBox(e.band);
    const opp = f.dir > 0 ? e.V[f.u0] - B[f.u0] : B[f.u1] - e.V[f.u1];
    if (opp >= lo - GUARD && opp <= t.maxGap + GUARD) gap = opp;
  }
  const real = f.edge(info.box);
  // a card within a hair of the band's end reads as flush at its own edge: measure from the band's end, so that the gap is exact
  const end = e.how === 'flush' ? f.edge(visBox(e.band)) : e.s;
  return { gap, k: shrinkBy(f.dir * (real - (Math.abs(e.s - end) <= t.near ? end : e.s)), gap), real };
}

/** The box `b` with the edge of frame `f` moved `k` px outwards. */
const grown = (b, f, k) => ({ ...b, [f.dir > 0 ? f.u1 : f.u0]: f.edge(b) + f.dir * k });

/** FR-3.4: would the grown band touch a shape of its own colour? The two would then merge. */
function touchesOwnColour(ctx, info, band, G) {
  const t = ctx.tol.q11;
  const eps = ctx.tol.eps;
  const colour = ownColour(band);
  if (!colour) return false;
  return sceneOf(ctx, info).painters.some(({ e: o, vb }) => {
    if (above(o, band) || above(band, o) || containsBox(band.box, o.box, eps) || containsBox(info.box, o.box, eps)) return false;
    if (vb.x0 > G.x1 + t.near || vb.x1 < G.x0 - t.near || vb.y0 > G.y1 + t.near || vb.y1 < G.y0 - t.near) return false;
    const c = ownColour(o);
    return !!c && sameColour(c, colour, t.colour);
  });
}

/** FR-3.3: can the band grow by `k` past the seam of this edge? */
function canGrow(ctx, info, e, k) {
  const eps = ctx.tol.eps;
  const lo = ctx.tol.q2.lo;
  const { f, band, s } = e;
  const up = band.parent;
  const isScreen = band.isUnit && band.unit.role === 'screen';
  if (isScreen || e.how === 'neighbour' || band.managed || band.rotated || !up || (f.dir < 0 && above(band, info))) return false;
  const end = s + f.dir * k;
  const edge = f.dir > 0 ? up.box[f.u1] - end : end - up.box[f.u0];
  if (!(up.node.isPage || edge >= lo - GUARD || Math.abs(edge) <= eps)) return false;
  if (touchesOwnColour(ctx, info, band, grown(band.box, f, k))) return false;
  return up.children.every((o) => {
    if (o === band || o === info || o.rotated || containsBox(info.box, o.box, eps) || containsBox(band.box, o.box, eps)) return true;
    if (!(overlap1d(o.box[f.v0], o.box[f.v1], band.box[f.v0], band.box[f.v1]) > eps)) return true;
    const d = f.dir > 0 ? o.box[f.u0] - end : end - o.box[f.u1];
    const beyond = f.dir > 0 ? o.box[f.u0] >= s - eps : o.box[f.u1] <= s + eps;
    return !beyond || d >= ctx.tol.q5.lo - GUARD;
  });
}

/** FR-3: one fix for every merged edge of the card. */
function fixOf(ctx, cand, edges) {
  const t = ctx.tol.q11;
  const eps = ctx.tol.eps;
  const lo = ctx.tol.q2.lo;
  const { info } = cand;
  const card = cleanName(info.node);
  const sized = edges.map((e) => ({ e, ...sizeOf(ctx, info, e) }));
  const growable = sized.every(({ e }) => e.how !== 'neighbour' && e.band && !(e.band.isUnit && e.band.unit.role === 'screen')) && sized.every(({ e }) => e.band === sized[0].e.band);
  const bandName = sized[0].e.band ? cleanName(sized[0].e.band.node) : '';
  const dims = ['width', 'height'].map((dim) => [dim, sized.filter(({ e }) => e.f.dim === dim).reduce((a, { k }) => a + k, 0)]).filter(([, k]) => k > 0);
  // what is left of a smaller card must still be a card: else that is no advice
  const leaves = (dim, total) => (dim === 'height' ? info.box.h : info.box.w) - total > t.minSize + GUARD;
  const canShrink = dims.every(([dim, k]) => leaves(dim, k));
  let text;
  if (!canShrink) {
    const gapsOf = joinWords(sized.map(({ e, gap }) => (e.how === 'neighbour' ? `${fmt(gap)} px between them` : `${fmt(gap)} px of "${bandName}" ${WHERE[e.side]}`)));
    text = growable ? `Make "${bandName}" ${joinWords(dims.map(([dim, k]) => `${fmt(k)} px ${LARGER[dim]}`))}, to leave ${gapsOf}` : `Leave ${gapsOf}`;
  } else if (sized.length === 1) {
    const { e, gap, k } = sized[0];
    const small = `Make "${card}" ${fmt(k)} px ${SMALLER[e.f.dim]}`;
    text = e.how === 'neighbour'
      ? `${small}, to leave ${fmt(gap)} px between them`
      : `${small}${growable ? ` or "${bandName}" ${fmt(k)} px ${LARGER[e.f.dim]}` : ''}, to leave ${fmt(gap)} px of "${bandName}" ${WHERE[e.side]}`;
  } else {
    text = `Make "${card}" ${joinWords(dims.map(([dim, k]) => `${fmt(k)} px ${SMALLER[dim]}`))}, to leave ${joinWords(sized.map(({ e, gap }) => `${fmt(gap)} px ${WHERE[e.side]}`))}`;
    if (growable) text += ` (or make "${bandName}" ${joinWords(dims.map(([dim, k]) => `${fmt(k)} px ${LARGER[dim]}`))})`;
  }
  const none = { sized, fix: { action: 'none', text } };
  // a card placed by the band's layout: the band's padding
  if (info.managed) {
    const band = sized[0].e.band;
    if (!sized.every(({ e }) => e.band === band && info.parent === band && e.how === 'flush')) return none;
    // a padding that is already large enough changes nothing: the card overflows the band
    if (sized.some(({ e, gap }) => (band.node[`padding${e.side[0].toUpperCase()}${e.side.slice(1)}`] ?? 0) >= gap - GUARD)) return none;
    const gaps = sized.map(({ gap }) => r1(gap));
    const oneGap = gaps.every((g) => g === gaps[0]);
    const pad = oneGap
      ? `Set the ${joinWords(sized.map(({ e }) => e.side))} padding of "${bandName}" to ${fmt(gaps[0])} px`
      : `Set the ${joinWords(sized.map(({ e, gap }) => `${e.side} padding to ${fmt(gap)} px`))} in "${bandName}"`;
    return { sized, fix: { action: 'padding', shapeId: band.node.id, value: Math.max(...gaps), text: pad } };
  }
  for (const { e, real } of sized) {
    const clipped = Math.abs(real - e.E) > eps;
    const bandClips = e.band.node.clip && Math.abs(e.f.edge(e.band.box) - e.E) <= eps;
    if (!e.sameBand || (clipped && !bandClips)) return none;
  }
  // per axis: make the card smaller when its content keeps Q-2's distance, else make the band larger
  const pad = cand.content ? insets(cand.content, info.box) : null;
  const delta = new Map();
  const add = (shape, d) => {
    const cur = delta.get(shape) ?? { dx: 0, dy: 0, width: 0, height: 0 };
    for (const [key, v] of Object.entries(d)) cur[key] += v;
    delta.set(shape, cur);
  };
  for (const vert of [false, true]) {
    const on = sized.filter(({ e }) => e.f.vert === vert);
    if (!on.length) continue;
    const total = on.reduce((a, { k }) => a + k, 0);
    const len = vert ? info.box.h : info.box.w;
    let shrink;
    if (!pad) shrink = true;
    else if (cand.unit) shrink = (vert ? pad.bottom : pad.right) - total >= lo - GUARD; // a moved board takes its children along
    else shrink = on.every(({ e, k }) => pad[e.side] - k >= lo - GUARD);
    // never more than half of the card, and what is left is still a card: else grow the band
    shrink = shrink && total <= len / 2 + GUARD && leaves(vert ? 'height' : 'width', total);
    for (const { e, k } of on) {
      const { f } = e;
      if (shrink) add(info, { [f.pos]: f.dir < 0 ? k : 0, [f.dim]: -k });
      else if (canGrow(ctx, info, e, k)) add(e.band, { [f.pos]: f.dir < 0 ? -k : 0, [f.dim]: k });
      else return none;
    }
  }
  const moves = [...delta].map(([shape, d]) => ({
    shapeId: shape.node.id,
    dx: r1(d.dx),
    dy: r1(d.dy),
    ...(d.width ? { width: r1(shape.box.w + d.width) } : {}),
    ...(d.height ? { height: r1(shape.box.h + d.height) } : {}),
  }));
  const { shapeId, width, height } = moves[0];
  return { sized, fix: { action: 'resize', shapeId, ...(width !== undefined ? { width } : {}), ...(height !== undefined ? { height } : {}), value: r1(sized[0].gap), moves, text } };
}

/** Is the shape's own colour under it all over: at its centre and just inside the middle of its four edges? */
function wrapper(scene, info, c, t) {
  const V = visBox(info);
  const mx = (V.x0 + V.x1) / 2;
  const my = (V.y0 + V.y1) / 2;
  const h = t.hair;
  return [[mx, my], [mx, V.y0 + h], [mx, V.y1 - h], [V.x0 + h, my], [V.x1 - h, my]].every(([x, y]) => {
    const p = paintAt(scene, x, y, info.index - 1);
    return isCol(p) && sameColour(p.colour, c, t.colour);
  });
}

/** The cards, the clusters of touching cards and each card's touching partners, computed once: B-3 asks too. */
export function touchingOf(ctx) {
  const hit = ctx.cache.get('q11:touching');
  if (hit) return hit;
  const cards = cardsOf(ctx);
  const clusters = touchingClusters(ctx, [...cards.values()]);
  const mates = new Map();
  const add = (a, b, u, side) => { if (!mates.has(a)) mates.set(a, []); mates.get(a).push({ info: b, u, side }); };
  // a seam's first card is left of or above its second
  for (const { a, b, u } of clusters.flatMap((c) => c.seams)) {
    add(a.info, b.info, u, u === 'x' ? 'right' : 'bottom');
    add(b.info, a.info, u, u === 'x' ? 'left' : 'top');
  }
  const out = { cards, clusters, mates };
  ctx.cache.set('q11:touching', out);
  return out;
}

function run(ctx) {
  const seen = new Set();
  const { cards, clusters, mates } = touchingOf(ctx);
  const touches = (info, other) => !!other && !!mates.get(info)?.some((m) => m.info === other);
  // the card that paints at a point: the shape that paints, or the card it is part of
  const cardOf = (owner, info) => {
    for (let p = owner; p; p = p.parent) if (p !== info && cards.has(p) && !above(p, info)) return p;
    return null;
  };
  for (const cluster of clusters) if (cluster.members.some((m) => m.target)) reportTouching(ctx, cluster);
  for (const cand of cards.values()) {
    if (!cand.target) continue;
    const { info, colour: c, local: scene } = cand;
    const V = visBox(info);
    const found = {};
    for (const side of SIDES) found[side] = edgeOf(ctx, scene, info, c, side, cardOf, mates);
    // FR-2.7 (Seam.report): one or two merged edges, and a band beside each of them or another merged edge
    const cls = {};
    const next = (side, key) => SIDES.some((o) => found[o] && found[o][key].includes(side));
    // FR-8.5: the seam to a touching card is not an edge of the card here: it is the touching finding's
    const mated = (side) => !!mates.get(info)?.some((m) => m.side === side);
    for (const side of SIDES) cls[side] = touches(info, found[side]?.partner) ? 'visible' : found[side] ? 'merged' : mated(side) ? 'visible' : next(side, 'open') ? 'other' : next(side, 'atScreen') ? 'screen' : 'visible';
    if (!report(cls)) continue;
    let edges = SIDES.map((s) => found[s]).filter((e) => e && !touches(info, e.partner));
    // FR-2.8: one finding per seam: a card and its own background rectangle, or two cards that each merge into the other
    edges = edges.filter((e) => {
      const other = e.how === 'neighbour' ? e.neighbour : e.band;
      if (!e.band || !other || other === info) return false;
      const ids = [`${e.f.vert}:${r1(e.s)}:${r1(V[e.f.v0])}:${r1(V[e.f.v1])}`, `${e.f.vert}:${r1(e.s)}:${[info.node.id, other.node.id].sort().join()}`];
      if (ids.some((id) => seen.has(id))) return false;
      for (const id of ids) seen.add(id);
      e.other = other;
      return true;
    });
    if (!edges.length) continue;
    const { sized, fix } = fixOf(ctx, cand, edges);
    const card = cleanName(info.node);
    const e0 = edges[0];
    const message = edges.length > 1
      ? `"${card}" merges with what is next to it at the ${joinWords(edges.map((e) => e.side))}: they touch and have the same colour`
      : e0.how === 'flush'
        ? `"${card}" merges with the area ${REL[e0.side]} "${cleanName(e0.band.node)}": they touch and have the same colour`
        : e0.how === 'overhang'
          ? `"${card}" sticks ${fmt(e0.over)} px out of "${cleanName(e0.band.node)}" onto an area of its own colour`
          : `"${card}" merges with "${cleanName(e0.other.node)}" ${WHERE[e0.side]}: they touch and have the same colour`;
    ctx.report({
      rule: 'Q-11',
      variant: edges.map((e) => e.side).join('+'),
      level: 'warning',
      unitLevel: false,
      shapes: [info],
      container: e0.other,
      measured: { kind: 'merged', sides: sized.map(({ e, gap, k }) => ({ side: e.side, how: e.how, overhang: r1(Math.max(0, e.over)), gap: r1(gap), by: r1(k) })), colour: toHex(c) },
      limit: r1(Math.max(...sized.map(({ gap }) => gap))),
      excess: r2(Math.max(...sized.map(({ gap, k }) => k / gap))),
      keyNumbers: { lengths: edges.map((e) => e.over) },
      message,
      fix,
    });
  }
}

export const q11 = {
  id: 'Q-11',
  name: 'Merged surfaces',
  levels: ['warning'],
  need: ['text', 'textBounds', 'layout', 'strokes', 'shadows'],
  siblings: false,
  run,
};
