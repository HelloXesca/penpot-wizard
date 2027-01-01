// SRS-34 FR-9.4: the safety check of a fix. Nothing a change touches may get worse: what a shape is to the surface it
// lies on, to its neighbours and to the screen is compared before and after. When in doubt it is harm: a fix less is
// fine, a worse screen is not. Pure; runs in the panel.
import { standOuts, textContrasts } from '../plugin/beautyLint';
import { linesBox } from '../plugin/beautyRules/containers';
import { liesOn, TOLERANCES } from '../plugin/beautyRules/shared';
import { anchorsOf, AXES, contentBox, frameBox, indexTree, insetsTo, painted, regionsOf, surfacesOf } from './fixCopy';

/** How much a relation may change. */
const SLACK = 2;
/** Neighbours: no farther apart than this. */
const CLOSE = 24;
/** An inset that a shape may be pulled across its surface by. */
const ACROSS = 8;
/** How far out of line a set may be drawn. */
const ROUGH = 16;
const EPS = 0.5;

const LINES = { x: [(b) => b.x0, (b) => (b.x0 + b.x1) / 2, (b) => b.x1], y: [(b) => b.y0, (b) => (b.y0 + b.y1) / 2, (b) => b.y1] };
const same = (a, b) => Math.abs(a - b) <= EPS;
const overlap = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > EPS && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > EPS;
const apart = (a, b) => Math.max(0, a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1);
const boxMoved = (a, b) => ['x0', 'y0', 'x1', 'y1'].some((k) => Math.abs(a[k] - b[k]) > TOLERANCES.eps);
const resized = (a, b) => Math.abs(a.width - b.width) > TOLERANCES.eps || Math.abs(a.height - b.height) > TOLERANCES.eps;
const flush = (v) => Math.abs(v) <= EPS;
const onGrid = (v) => Math.abs(v - 4 * Math.round(v / 4)) <= EPS;
const centre = (n, axis) => n[axis] + n[axis === 'x' ? 'width' : 'height'] / 2;
/** Of one size and roughly in one row or column: what a hand drew as a set, a few pixels off. */
const drawnAlike = (a, b) => a.type === b.type && same(a.width, b.width) && same(a.height, b.height) &&
  (a.type !== 'text' || a.fontSize === b.fontSize) && (Math.abs(a.x - b.x) <= ROUGH || Math.abs(a.y - b.y) <= ROUGH);
/** A small, about square shape at the right edge of the screen: it floats there. */
const floating = (n, screen) => n.type !== 'text' && Math.min(n.width, n.height) >= 40 && Math.max(n.width, n.height) <= 96 &&
  Math.abs(n.width - n.height) <= 8 && screen.x + screen.width - n.x - n.width >= 0 && screen.x + screen.width - n.x - n.width <= 32;

/** The visible shapes of each region, with the ids above them. */
function shapesOf(tree) {
  return regionsOf(tree).map((region) => {
    const list = [];
    const walk = (node, above) => {
      if (node.hidden) return;
      list.push({ node, above });
      for (const c of node.children ?? []) walk(c, [...above, node.id]);
    };
    walk(region, []);
    return list;
  });
}

const ofKind = (a, b) => a.type === b.type && same(a.width, b.width) && same(a.height, b.height) &&
  (a.type !== 'text' || a.fontSize === b.fontSize);
/** Siblings of one type and size (texts: of one font size) side by side or one under the other. */
export const alike = (a, b) => ofKind(a, b) && (same(a.x, b.x) || same(a.y, b.y));
/** The siblings of the shape's type and size that stand at `v` of the line `lineAt`. */
export const standingAt = (parent, node, lineAt, v) =>
  (parent?.children ?? []).filter((c) => c !== node && !c.hidden && ofKind(c, node) && same(lineAt(c), v));
/** The space from a shape to the nearest sibling beside it (`axis` x) or over or under it (y). */
function roomAt(parent, node, axis) {
  const [lo, hi, from, to] = axis === 'x' ? ['x0', 'x1', 'y0', 'y1'] : ['y0', 'y1', 'x0', 'x1'];
  const a = contentBox(node);
  return Math.min(Infinity, ...parent.children.filter((c) => c !== node && !c.hidden && !liesOn(frameBox(c), a))
    .map((c) => contentBox(c))
    .filter((b) => Math.min(a[to], b[to]) - Math.max(a[from], b[from]) > EPS)
    .map((b) => Math.max(0, a[lo] - b[hi], b[lo] - a[hi])));
}
/** The least space a shape brought to a line must keep: what those on the line have, else what any shape needs. */
export function leastRoom(parent, standing, axis) {
  const rooms = standing.map((n) => roomAt(parent, n, axis)).filter(Number.isFinite);
  return rooms.length ? Math.min(...rooms) : TOLERANCES.q2.lo;
}

const evenly = (places) => places.every((v, i) => i < 2 || Math.abs(v - places[i - 1] - (places[1] - places[0])) <= SLACK);
/** How much the steps between the places differ. */
const unevenness = (places) => {
  const steps = places.slice(1).map((v, i) => v - places[i]);
  return Math.max(...steps) - Math.min(...steps);
};

/** Runs of three or more siblings of one kind in a row or a column, and how evenly their middles are spread. */
function evenRuns(kids) {
  const out = [];
  for (const [at, cross] of [['x', 'y'], ['y', 'x']]) {
    // one kind and height, with middles about level
    const runs = [];
    for (const k of [...kids].sort((a, b) => centre(a, cross) - centre(b, cross))) {
      const run = runs.find((r) => r[0].type === k.type && Math.abs(r[0].height - k.height) <= SLACK && centre(k, cross) - centre(r.at(-1), cross) <= ROUGH / 2);
      if (run) run.push(k);
      else runs.push([k]);
    }
    for (const run of runs) {
      if (run.length < 3) continue;
      run.sort((a, b) => a[at] - b[at]);
      const places = run.map((k) => centre(k, at));
      out.push({ at, ids: run.map((k) => k.id), even: evenly(places), by: unevenness(places) });
    }
  }
  return out;
}

/**
 * Ids that something is drawn over: all that is under a see-through sheet across the screen (a dialog's scrim), and what
 * a shape drawn later, four times its size or more, covers in part. Nothing of it is touched.
 */
function coveredOf(regions) {
  const out = new Set();
  const area = (b) => (b.x1 - b.x0) * (b.y1 - b.y0);
  for (const region of regions) {
    const [root] = region;
    for (let i = 1; i < region.length; i += 1) {
      const { node } = region[i];
      if (!painted(node)) continue;
      const top = frameBox(node);
      const sheet = area(top) >= 0.9 * area(frameBox(root.node)) && ((node.opacity ?? 1) < 1 || (node.fills ?? []).some((f) => (f.opacity ?? 1) < 1));
      for (let j = 1; j < i; j += 1) {
        const under = region[j];
        const box = contentBox(under.node);
        if (region[i].above.includes(under.node.id)) continue;
        if (sheet || (overlap(box, top) && area(top) >= 4 * area(box) && !liesOn(box, top))) out.add(under.node.id);
      }
    }
  }
  return out;
}

/** What there is to keep on the tree a plan starts from. Worked out once. */
export function guardOf(base) {
  const idx = indexTree(base);
  const regions = shapesOf(base);
  const surfaces = surfacesOf(base);
  const pairs = [];
  const runs = [];
  const likes = [];
  for (const { node, above } of regions.flat()) {
    const region = above.length ? idx.get(above[0]).node : node;
    const kids = (node.children ?? []).filter((c) => !c.hidden);
    runs.push(...evenRuns(kids));
    for (let i = 0; i < kids.length; i += 1) {
      for (let j = i + 1; j < kids.length; j += 1) {
        const [a, b] = [contentBox(kids[i]), contentBox(kids[j])];
        if (drawnAlike(kids[i], kids[j])) likes.push([kids[i].id, kids[j].id]);
        if (apart(a, b) > CLOSE || liesOn(frameBox(kids[i]), b) || liesOn(frameBox(kids[j]), a)) continue;
        const shared = Object.fromEntries(Object.entries(LINES).map(([axis, lines]) => [axis, lines.filter((line) => Math.abs(line(a) - line(b)) <= SLACK)]));
        if (shared.x.length || shared.y.length) pairs.push({ a: kids[i].id, b: kids[j].id, shared, gap: apart(a, b), set: alike(kids[i], kids[j]), wide: Math.max(a.x1 - a.x0, b.x1 - b.x0) >= region.width / 2 });
      }
    }
  }
  const held = new Map();
  for (const on of surfaces.values()) held.set(on, (held.get(on) ?? 0) + 1);
  return { covered: coveredOf(regions), base, idx, regions, surfaces, pairs, runs, likes, held, roots: new Set(regionsOf(base).map((r) => r.id)) };
}

/** How close a shape may be brought to the edge of its surface. */
function limitOf(node, surface) {
  const { q2, q12 } = TOLERANCES;
  const small = surface.height <= q12.controlHeight;
  if (node.type === 'text') return small ? q12.padControl : q12.pad;
  return small ? q2.loControl : q2.lo;
}

/** A shape against the surface it lies on. */
function onSurface(guard, id, on, to, targets, found) {
  const [a, b, sa, sb] = [guard.idx.get(id).node, to.get(id)?.node, guard.idx.get(on).node, to.get(on)?.node];
  if (!b || !sb || (!boxMoved(contentBox(a), contentBox(b)) && !boxMoved(frameBox(sa), frameBox(sb)))) return;
  const was = insetsTo(contentBox(a), frameBox(sa));
  const now = insetsTo(contentBox(b), frameBox(sb));
  const limit = limitOf(a, sa);
  const root = guard.roots.has(on);
  const placed = !!guard.idx.get(id).parent.layout && a.absolute !== true;
  const options = { loose: !root && !placed, only: guard.held.get(on) === 1, wide: a.type !== 'text' && a.type !== 'group' };
  const held = anchorsOf(a, sa, { ...options, insets: was });
  const holds = anchorsOf(a, sa, { ...options, insets: now });
  // a shape the finding moves itself may go to another place on a surface of the same size; all else holds its place
  const free = (targets ? targets.has(id) : !boxMoved(frameBox(sa), frameBox(sb))) && !resized(a, b) && !resized(sa, sb);
  for (const [axis, [l, r]] of Object.entries(AXES)) {
    const sum = now[l] + now[r] - was[l] - was[r];
    const centring = Math.abs(sum) <= 1 && Math.min(now[l], now[r]) >= Math.min(was[l], was[r]) - EPS;
    for (const side of [l, r]) {
      if (!centring && now[side] < was[side] - EPS && now[side] < limit - EPS / 10) found('edge', id, side);
      // off its surface or off the screen
      if (now[side] < -SLACK && now[side] < was[side] - EPS) found('outside', id, side);
      if (root && floating(a, sa) && Math.abs(now[side] - was[side]) > SLACK && !(now[side] > was[side] && was[side] < limit)) found('anchor', id, side);
    }
    // the screen's own margins and rows are what fixes put right; only what was exactly in the middle stays there
    if (axis === 'y' && root) continue;
    const kind = held[axis];
    const more = Math.abs(now[l] - now[r]) - Math.abs(was[l] - was[r]);
    if ((kind === 'centre' || (kind === 'stretch' && Math.abs(was[l] - was[r]) <= SLACK)) && more > SLACK) found('centre', id, axis);
    if (root || placed) continue;
    const other = { a: 'b', b: 'a' }[kind];
    if (other && holds[axis] === other && Math.abs(now[l] - was[l]) > ACROSS) found('flip', id, axis);
    const middle = kind !== 'stretch' && Math.abs(now[l] - now[r]) <= SLACK && (axis === 'y' || a.type !== 'text' || a.align === 'center');
    for (const [side, own] of [[l, 'a'], [r, 'b']]) {
      if ((kind !== own && kind !== 'stretch') || Math.abs(now[side] - was[side]) <= SLACK) continue;
      const hangs = a.type !== 'text' && was[side] < -EPS;
      // out of a crowded place is no harm, and neither is a shape brought into line with another
      const relieved = was[side] < limit && now[side] > was[side] && now[side] <= limit + SLACK;
      // what was flush with its surface stays flush
      if (hangs || (!middle && !relieved && !(free && !flush(was[side]) && ((!onGrid(was[side]) && linesUp(guard, id, axis, to)) || takesMargin(guard, id, on, was[side], now[side]))))) found('anchor', id, side);
    }
  }
  if (a.type === 'text') return;
  for (const [l, r, t, u] of [['left', 'right', 'top', 'bottom'], ['top', 'bottom', 'left', 'right']]) {
    if (!flush(was[l]) || !flush(was[r])) continue;
    if (!flush(now[l]) || !flush(now[r])) found('bleed', id, `${l} ${r}`);
    for (const side of [t, u]) if (flush(was[side]) && !flush(now[side])) found('bleed', id, side);
  }
}

/** From an inset of its own to a margin on the 4 px grid that the surface has elsewhere, as the finding asks for. */
function takesMargin(guard, id, on, old, value) {
  const surface = frameBox(guard.idx.get(on).node);
  const least = limitOf(guard.idx.get(id).node, guard.idx.get(on).node);
  if (value < least - EPS || !onGrid(value)) return false;
  const margins = [...guard.surfaces].filter(([other, under]) => under === on && other !== id)
    .flatMap(([other]) => Object.values(insetsTo(contentBox(guard.idx.get(other).node), surface)));
  const has = (list, x) => list.some((v) => Math.abs(v - x) <= EPS);
  return !has(margins, old) && has([...margins, ...Object.values(insetsTo(contentBox(guard.idx.get(id).node), surface))], value);
}

/** The shape now has an edge or its middle where another shape has it; and unless `gain`, loses no line that it had. */
function linesUp(guard, id, axis, to, gain = false) {
  const [was, now] = [contentBox(guard.idx.get(id).node), contentBox(to.get(id).node)];
  let [gained, lost] = [false, false];
  for (const region of guard.regions) {
    for (const { node, above } of region) {
      if (node.id === id || !above.length || above.includes(id)) continue;
      const [before, after] = [contentBox(node), contentBox(to.get(node.id).node)];
      for (const line of LINES[axis]) {
        const [then, is] = [Math.abs(line(was) - line(before)) <= EPS, Math.abs(line(now) - line(after)) <= EPS];
        gained ||= is && !then;
        lost ||= then && !is;
      }
    }
  }
  return gained && (gain || !lost);
}

/**
 * How far, [across, down], the lines of a text stick out of a box that does not grow with them: the lines of Q-6
 * (SRS-17 FR-7.1), not the letters' bounds.
 */
const overhang = (n) => {
  if (n.type !== 'text' || n.growType === 'auto-width' || !n.textBounds) return [0, 0];
  const lines = linesBox(n.textBounds, n.mixedLines ? null : n.fontSize, n.lineHeight);
  return [Math.max(0, lines.width - n.width), Math.max(0, lines.height - n.height)];
};
/** Lines that stick out where they fitted, or further than they did. */
const cutMore = (was, now) => {
  const before = overhang(was);
  return overhang(now).some((v, i) => v > EPS && (before[i] <= EPS || v > before[i] + EPS));
};

/** How deep two boxes reach into each other: the shorter side of what they share. Growing along it is no deeper. */
const depth = (a, b) => Math.min(Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const holds = (a, b) => b.x0 >= a.x0 - EPS && b.y0 >= a.y0 - EPS && b.x1 <= a.x1 + EPS && b.y1 <= a.y1 + EPS;

/** The kinds `damageOf` returns. */
export const DAMAGE_KINDS = ['edge', 'outside', 'centre', 'anchor', 'flip', 'bleed', 'apart', 'uneven', 'unlike', 'overlap', 'cut', 'behind', 'contrast', 'faded'];

/** SRS-34 FR-10.7: a shape with less contrast than this against what is under it is not seen. Provisional. */
export const SEEN_CONTRAST = 1.05;

/**
 * SRS-34 FR-10.7: the shapes that a change of colour makes disappear: less to be seen than in `base`, under
 * SEEN_CONTRAST, with no border or shadow that shows them. The shapes changed, those lying on them, and any other.
 * `was`: standOuts of `base`, when it is known.
 */
export function fadedOf(base, after, { pageBackground, was = standOuts(base, pageBackground) } = {}) {
  return [...standOuts(after, pageBackground)]
    .filter(([id, { ratio, shown }]) => !shown && ratio < SEEN_CONTRAST && ratio < was.get(id)?.ratio - 0.001)
    .map(([id]) => ({ kind: 'faded', id, side: 'fill' }));
}

/** The ids whose colour the writes set. */
export const filled = (writes) => new Set(writes.filter((w) => w.fill !== undefined).map((w) => w.id));

/**
 * Texts that fail B-4 in `after` and are harder to read than in `base`, failing there or not. `asked`: ids whose own
 * colour was asked for; such a text does what was asked. `was`: the ratio of every text of `base`, when it is known.
 */
export function contrastHarm(base, after, { asked, pageBackground, was = textContrasts(base, pageBackground, { every: true }) } = {}) {
  if (!was.size) return [];
  return [...textContrasts(after, pageBackground)]
    .filter(([id, ratio]) => !asked?.has(id) && ratio < was.get(id))
    .map(([id]) => ({ kind: 'contrast', id, side: 'text' }));
}

// what bringing the shape asked for back to a line does to it: it leaves its place, and its space to its neighbours
const asked = ({ kind, id, side, space }, { ids, axis, room, spaced }) => {
  // the gap asked to be changed: between the siblings that were spaced, and nothing else of them
  if (spaced) return kind === 'apart' && side.startsWith('gap ') && spaced.some((g) => g.includes(id) && g.includes(side.slice(4)));
  if (kind === 'anchor') return ids.includes(id) && AXES[axis].includes(side);
  if (kind !== 'apart') return false;
  const [what, other] = side.split(' ');
  // a gap may change, but not so that the shape is pushed against its neighbour
  return (what === axis || (what === 'gap' && space >= room - EPS)) && (ids.includes(id) || ids.includes(other));
};

/**
 * SRS-34 FR-9.4, FR-10.3: the one rule of what counts as harm, for the plan and for the check of the real page: every
 * kind of damage does, but one. `meant`: { ids, axis, room } of a shape that is brought to the line of those alike it; its
 * `anchor` and `apart` on that axis are what was asked, while `room` stays free beside it. Or { spaced }: the sets of
 * siblings whose gap was asked to change.
 */
export const harmful = (damage, { meant } = {}) => (meant ? damage.filter((d) => !asked(d, meant)) : damage);

/**
 * What a change does, from `base` to `after`, that may not be done. `targets`: the ids of the shapes the findings move
 * themselves. `asked` and `pageBackground`: as for contrastHarm, which is only asked when `harmful(damage, { meant })` is empty. Kinds: `edge`, `outside`, `centre`, `anchor`, `flip`, `bleed` (to the surface); `apart` (a line shared
 * with a neighbour), `uneven`, `unlike`, `overlap`, `cut`; `behind` (something is drawn over it); `contrast`.
 */
export function damageOf(base, after, { guard = guardOf(base), targets, asked, pageBackground, meant } = {}) {
  const to = indexTree(after);
  const out = [];
  const found = (kind, id, side, space) => out.push({ kind, id, side, ...(space === undefined ? {} : { space }) });
  const box = (idx, id) => contentBox(idx.get(id).node);
  const changed = new Set();
  for (const { node } of guard.regions.flat()) {
    const now = to.get(node.id)?.node;
    if (now && (boxMoved(contentBox(node), contentBox(now)) || resized(node, now) || node.fontSize !== now.fontSize)) changed.add(node.id);
  }
  for (const id of changed) if (guard.covered.has(id)) found('behind', id, 'covered');
  for (const [id, on] of guard.surfaces) if (changed.has(id) || changed.has(on)) onSurface(guard, id, on, to, targets, found);
  for (const { a, b, shared, gap, wide, set } of guard.pairs) {
    if (!changed.has(a) && !changed.has(b)) continue;
    const [p, q] = [box(to, a), box(to, b)];
    for (const [axis, lines] of Object.entries(shared)) {
      if (!lines.length || lines.some((line) => Math.abs(line(p) - line(q)) <= SLACK + EPS)) continue;
      // alike shapes get in line one at a time: one that joins a line elsewhere may leave the other
      if (!set || ![a, b].some((id) => changed.has(id) && linesUp(guard, id, axis, to, true))) found('apart', a, `${axis} ${b}`);
    }
    // the space between two small things is theirs; between cards and rows it is the spacing rules' matter
    const meant = targets?.has(a) && targets?.has(b) && [a, b].every((id) => { const on = guard.surfaces.get(id); return !on || !resized(guard.idx.get(on).node, to.get(on).node); });
    // out of a crowded place is no harm here either
    const relieved = gap < TOLERANCES.q2.lo && apart(p, q) > gap && apart(p, q) <= 2 * TOLERANCES.q2.lo;
    if (!wide && !meant && !relieved && Math.abs(apart(p, q) - gap) > SLACK + EPS) found('apart', a, `gap ${b}`, apart(p, q));
  }
  for (const { at, ids, even, by } of guard.runs) {
    if (!ids.some((id) => changed.has(id))) continue;
    // an even run may not lose that, and an almost even one (B-3's least tolerance) may not get worse
    const places = ids.map((id) => centre(to.get(id).node, at));
    if (even ? !evenly(places) : by <= TOLERANCES.b3.minTol && unevenness(places) > by + SLACK) found('uneven', ids[0], at);
  }
  for (const [a, b] of guard.likes) {
    if (!changed.has(a) && !changed.has(b)) continue;
    const [p, q] = [to.get(a).node, to.get(b).node];
    if (!same(p.width, q.width) || !same(p.height, q.height) || p.fontSize !== q.fontSize) found('unlike', a, b);
  }
  for (const region of guard.regions) {
    const moved = region.filter((s) => changed.has(s.node.id));
    for (const s of moved) {
      const [was, will] = [contentBox(s.node), box(to, s.node.id)];
      for (const o of region) {
        if (o === s || s.above.includes(o.node.id) || o.above.includes(s.node.id)) continue;
        const [then, other] = [contentBox(o.node), box(to, o.node.id)];
        if (!overlap(will, other)) continue;
        // two that reached into each other already may not do so deeper; a shape and what it lies on are onSurface's
        const further = !holds(was, then) && !holds(then, was) && guard.surfaces.get(s.node.id) !== o.node.id &&
          guard.surfaces.get(o.node.id) !== s.node.id && depth(will, other) > depth(was, then) + SLACK;
        if (!overlap(was, then) || further) found('overlap', s.node.id, o.node.id);
      }
      if (cutMore(s.node, to.get(s.node.id).node)) found('cut', s.node.id, 'box');
    }
  }
  // the dearest check, so last and only for a change that is harmless otherwise
  if (harmful(out, { meant }).length) return out;
  // The whole page: a shape changes what a text of any top board is read on. The ratios of `base` are read once.
  guard.ratios ??= textContrasts(base, pageBackground, { every: true });
  out.push(...contrastHarm(base, after, { asked, pageBackground, was: guard.ratios }));
  return out;
}

/**
 * A margin move that keeps its size may not spread the left edges of what stands with it further apart, and must end on
 * a left edge that a shape beside it has: one that only lines up a right edge has to resize.
 */
export function spreadsLefts(before, after, writes) {
  const [from, to] = [indexTree(before), indexTree(after)];
  const moved = writes.filter((w) => w.x !== undefined && w.w === undefined);
  return moved.some(({ id }) => {
    const { node, parent } = from.get(id);
    const now = to.get(id).node;
    const [was, will] = [contentBox(node), contentBox(now)];
    const others = (parent.children ?? []).filter((k) => !k.hidden && k.id !== id);
    const spread = (idx, own, at) => {
      const lefts = [own.x0, ...others.map((k) => contentBox(idx.get(k.id).node).x0).filter((x) => Math.abs(x - at) <= CLOSE)];
      return Math.max(...lefts) - Math.min(...lefts);
    };
    if ([was.x0, will.x0].some((at) => spread(to, will, at) > spread(from, was, at) + EPS)) return true;
    return !others.some((k) => Math.abs(contentBox(to.get(k.id).node).x0 - will.x0) <= EPS);
  });
}
