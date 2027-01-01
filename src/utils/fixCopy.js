// SRS-34 FR-9.4: a copy of the tree the lint read, writes on the copy, and its score. Pure; runs in the panel.
import { lintDesign } from '../plugin/beautyLint';
import { analyzeLayout } from '../plugin/layoutCheck';
import { anchorOf, floats, liesOn, TOLERANCES } from '../plugin/beautyRules/shared';

const EPS = 0.5;
const near = (a, b) => Math.abs(a - b) <= EPS;

/** Map id -> { node, parent }. */
export function indexTree(tree) {
  const idx = new Map();
  const walk = (node, parent) => {
    idx.set(node.id, { node, parent });
    for (const c of node.children ?? []) walk(c, node);
  };
  walk(tree, null);
  return idx;
}

/** The full subtrees that hang from the root or from a chain node (each top board of a page, or each shape that was asked). */
export function regionsOf(tree) {
  const out = [];
  const walk = (node) => {
    for (const c of node.children ?? []) {
      if (c.scope === 'chain') walk(c);
      else if (c.scope !== 'context') out.push(c);
    }
  };
  walk(tree);
  return out;
}

const STUB_KEYS = ['id', 'name', 'type', 'x', 'y', 'width', 'height', 'hidden', 'opacity', 'rotation', 'blendMode', 'fills', 'opaque', 'content', 'clip', 'strokes', 'shadows'];
const stub = (node) => ({
  ...Object.fromEntries(STUB_KEYS.filter((k) => node[k] !== undefined).map((k) => [k, node[k]])),
  scope: 'context',
  unread: true,
  children: [],
});

const holds = (node, id) => node.id === id || (node.children ?? []).some((c) => holds(c, id));

/** The tree a read with `shapeIds: [regionId]` gives: the path as chain, the region in full, the other children as context. */
export function regionTree(tree, regionId) {
  const walk = (node) => ({
    ...node,
    scope: 'chain',
    children: (node.children ?? []).map((c) => {
      if (c.id === regionId) return c;
      return holds(c, regionId) ? walk(c) : stub(c);
    }),
  });
  return walk(tree);
}

// --------------------------------------------------------------- score

const idsOf = (node, out = new Set()) => {
  out.add(node.id);
  for (const c of node.children ?? []) idsOf(c, out);
  return out;
};

const about = (issue, ids) => [issue.shape, issue.other, ...(issue.coveredBy ?? [])].some((s) => s && ids.has(s.id));

/** [E, W, H] of one region: layout errors, warnings (lint and layout), hints. Lower is better. */
export function scoreRegion(tree, regionId, { lintOptions, skipKeys = new Set(), lint = lintDesign, layout = analyzeLayout } = {}) {
  const sub = regionTree(tree, regionId);
  const region = indexTree(sub).get(regionId).node;
  const ids = idsOf(region);
  const findings = lint(sub, lintOptions).findings.filter((f) => !skipKeys.has(f.key));
  const issues = layout(sub, { maxIssues: 1000 }).issues.filter((i) => about(i, ids));
  const warnings = findings.filter((f) => f.level === 'warning').length;
  return {
    id: regionId,
    ids,
    findings,
    issues,
    score: [
      issues.filter((i) => i.severity === 'error').length,
      warnings + issues.filter((i) => i.severity !== 'error').length,
      findings.length - warnings,
    ],
  };
}

export const sumScores = (list) => list.reduce((acc, r) => acc.map((v, i) => v + r.score[i]), [0, 0, 0]);

export function scoreOf(tree, opts = {}) {
  const regions = regionsOf(tree).map((r) => scoreRegion(tree, r.id, opts));
  return { score: sumScores(regions), regions };
}

/** a is better than b: compared left to right. */
export function better(a, b) {
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

// --------------------------------------------------------------- writes on the copy

const deepCopy = (node) => ({
  ...node,
  ...(node.fills ? { fills: node.fills.map((f) => ({ ...f })) } : {}),
  ...(node.textBounds ? { textBounds: { ...node.textBounds } } : {}),
  children: (node.children ?? []).map(deepCopy),
});

function shift(node, dx, dy) {
  node.x += dx;
  node.y += dy;
  if (node.textBounds) {
    node.textBounds.x += dx;
    node.textBounds.y += dy;
  }
  for (const c of node.children ?? []) shift(c, dx, dy);
}

/**
 * Places the children of the simplest flex again after a gap or padding changed: row or column, from the start, one line.
 * `old` is the node's gaps and paddings before. False: the copy cannot work this layout out.
 */
export function reflow(node, old) {
  if (node.layout !== 'flex' || (node.dir !== 'row' && node.dir !== 'column')) return false;
  if (node.justifyContent && node.justifyContent !== 'start') return false;
  const row = node.dir === 'row';
  const [pos, size, , crossSize] = row ? ['x', 'width', 'y', 'height'] : ['y', 'height', 'x', 'width'];
  const [mainA, mainZ, crossA, crossZ] = row
    ? ['paddingLeft', 'paddingRight', 'paddingTop', 'paddingBottom']
    : ['paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight'];
  const gap = row ? 'columnGap' : 'rowGap';
  const kids = (node.children ?? []).filter((c) => !c.absolute && !c.hidden).sort((a, b) => a[pos] - b[pos]);
  if (kids.some((c, i) => i && c[pos] < kids[i - 1][pos] + kids[i - 1][size] - EPS)) return false;
  const atStart = !node.alignItems || node.alignItems === 'start';
  const crossChanged = node[crossA] !== old[crossA] || node[crossZ] !== old[crossZ];
  if (!atStart && crossChanged && node.alignItems !== 'center') return false;
  if (!kids.length) return true;

  const sizes = kids.reduce((sum, c) => sum + c[size], 0);
  const widest = Math.max(...kids.map((c) => c[crossSize]));
  const content = (s) => s[mainA] + s[mainZ] + sizes + s[gap] * (kids.length - 1);
  const hugMain = near(node[size], content(old));
  const hugCross = near(node[crossSize], old[crossA] + widest + old[crossZ]);
  const crossShift = atStart
    ? node[crossA] - old[crossA]
    : (node[crossA] - node[crossZ] - (old[crossA] - old[crossZ])) / 2;

  let at = node[pos] + node[mainA];
  for (const c of kids) {
    const d = at - c[pos];
    const dc = crossShift;
    shift(c, row ? d : dc, row ? dc : d);
    at += c[size] + node[gap];
  }
  if (hugMain) node[size] = content(node);
  if (hugCross) node[crossSize] = node[crossA] + widest + node[crossZ];
  return true;
}

const PADS = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'];

/** A new font size on the copy. True when the copy cannot say it: the text would wrap in its box. */
function scaleText(node, size) {
  const k = size / (node.fontSize || size);
  node.fontSize = size;
  const tb = node.textBounds;
  // letters not read: nothing says how its box grows
  if (!tb) return false;
  if (node.growType === 'auto-width') node.width *= k;
  if (node.growType === 'auto-width' || node.growType === 'auto-height') node.height *= k;
  const width = tb.width * k;
  if (node.growType === 'auto-width') {
    tb.x = node.x + (tb.x - node.x) * k;
    tb.y = node.y + (tb.y - node.y) * k;
  } else if (node.align === 'center') tb.x -= (width - tb.width) / 2;
  else if (node.align === 'right') tb.x -= width - tb.width;
  tb.width = width;
  tb.height *= k;
  return node.growType !== 'auto-width' && width > node.width + EPS;
}

/** True when the copy cannot say what Penpot would do with this write (FR-9.6 looks at the real page). */
function apply(node, w) {
  if (w.x !== undefined || w.y !== undefined) shift(node, (w.x ?? node.x) - node.x, (w.y ?? node.y) - node.y);
  if (w.w !== undefined) node.width = w.w;
  if (w.h !== undefined) node.height = w.h;
  const wraps = w.fs !== undefined && scaleText(node, w.fs);
  if (w.fw !== undefined) node.fontWeight = w.fw;
  if (w.r !== undefined) node.borderRadius = w.r;
  if (w.fill !== undefined && node.fills?.[0]) node.fills[0].color = w.fill;
  if (w.gap === undefined && w.pad === undefined) return wraps;
  const old = Object.fromEntries(['rowGap', 'columnGap', ...PADS].map((k) => [k, node[k] ?? 0]));
  Object.assign(node, old);
  if (w.gap) [node.rowGap, node.columnGap] = w.gap;
  if (w.pad) PADS.forEach((k, i) => { node[k] = w.pad[i]; });
  return !reflow(node, old) || wraps;
}

/** A new tree with the writes made. Only the regions that hold a written shape are copied. `unmodelled` marks the root. */
export function applyWrites(tree, writes) {
  const written = new Set(writes.map((w) => w.id));
  const roots = new Set(regionsOf(tree).filter((r) => [...written].some((id) => holds(r, id))).map((r) => r.id));
  const walk = (node) => ({
    ...node,
    children: (node.children ?? []).map((c) => {
      if (roots.has(c.id)) return deepCopy(c);
      return c.scope === 'chain' ? walk(c) : c;
    }),
  });
  const copy = walk(tree);
  const idx = indexTree(copy);
  for (const w of writes) {
    const hit = idx.get(w.id);
    if (hit && apply(hit.node, w)) copy.unmodelled = true;
  }
  return copy;
}

// --------------------------------------------------------------- the safety check

/** The box of what is seen of a shape: of a text, its letters. */
export function contentBox(node) {
  const b = (node.type === 'text' && node.textBounds) || node;
  return { x0: b.x, y0: b.y, x1: b.x + b.width, y1: b.y + b.height };
}

const frameBox = (n) => ({ x0: n.x, y0: n.y, x1: n.x + n.width, y1: n.y + n.height });

/** A shape other shapes can be seen to lie on. */
export const painted = (n) => n.type !== 'text' && n.type !== 'group' &&
  ((n.fills ?? []).some((f) => (f.opacity ?? 1) > TOLERANCES.skip.minOpacity) || (n.strokes ?? []).length > 0);

/** The sibling a shape lies on: the smallest earlier painted one that takes it, or null. */
export function surfaceAmong(kids, node) {
  const box = contentBox(node);
  let best = null;
  for (const s of kids) {
    if (s === node) break;
    if (s.hidden || !painted(s) || !liesOn(frameBox(s), box) || floats(node, box, frameBox(s))) continue;
    if (!best || s.width * s.height < best.width * best.height) best = s;
  }
  return best;
}

const insetsTo = (b, s) => ({ left: b.x0 - s.x0, right: s.x1 - b.x1, top: b.y0 - s.y0, bottom: s.y1 - b.y1 });

const AXES = { x: ['left', 'right', 'width'], y: ['top', 'bottom', 'height'] };

/**
 * What a shape holds to on its surface, per axis (`anchorOf`). A text that is not centred is taken as middle across
 * only when it is exactly there; `loose` false: the same for every shape.
 */
export function anchorsOf(node, surface, loose = true, insets = insetsTo(contentBox(node), frameBox(surface))) {
  const across = loose && (node.type !== 'text' || node.align === 'center');
  const held = Object.fromEntries(Object.entries(AXES).map(([axis, [a, b, size]]) => [axis, anchorOf(insets[a], insets[b], surface[size], axis === 'x' ? across : loose)]));
  // letters that do not fit are held where their alignment puts them
  if (node.type === 'text' && (insets.left < 0 || insets.right < 0)) held.x = node.align === 'right' ? 'b' : node.align === 'center' ? 'centre' : 'a';
  return held;
}

/**
 * Map id -> id of its surface, what a shape lies on: a sibling (`surfaceAmong`), else its parent when that is painted
 * or the region root, else the same one level up. Region roots have none.
 */
export function surfacesOf(tree) {
  const out = new Map();
  const walk = (node, above) => {
    if (above.length) {
      let n = node;
      for (let i = above.length - 1; i >= 0; i -= 1) {
        const parent = above[i];
        // a level up, the shape itself is still what is placed
        const best = n === node ? surfaceAmong(parent.children, node) : surfaceAmong([...parent.children.slice(0, parent.children.indexOf(n)), node], node);
        if (best || i === 0 || painted(parent)) {
          out.set(node.id, (best ?? parent).id);
          break;
        }
        n = parent;
      }
    }
    const next = [...above, node];
    for (const c of node.children ?? []) walk(c, next);
  };
  for (const r of regionsOf(tree)) walk(r, []);
  return out;
}

const boxMoved = (a, b) => ['x0', 'y0', 'x1', 'y1'].some((k) => Math.abs(a[k] - b[k]) > TOLERANCES.eps);
const flush = (v) => Math.abs(v) <= EPS;

/** How close a shape may be brought to the edge of its surface. */
function limitOf(node, surface) {
  const { q2, q12 } = TOLERANCES;
  const small = surface.height <= q12.controlHeight;
  if (node.type === 'text') return small ? q12.padControl : q12.pad;
  return small ? q2.loControl : q2.lo;
}

/** An inset that may change by this much on a surface that moved, and one that a shape may be pulled across by. */
const HOLD = 2;
/** The two insets of a middle shape may grow apart by this much: a text grows down when its size does. */
const UNEVEN = 3;
const ACROSS = 8;

/**
 * What a change does to the shapes on their surfaces, from `base` to `after`:
 * `edge`, brought too close to an edge (centring is not that); `centre`, clearly more off the middle than it was;
 * `anchor`, no longer as far from the side it holds to after its surface moved; `flip`, pulled from one side to the
 * other; `bleed`, no longer reaching the edges it reached. Only what changed is looked at.
 */
export function damageOf(base, after, surfaces = surfacesOf(base), from = indexTree(base)) {
  const to = indexTree(after);
  const roots = new Set(regionsOf(base).map((r) => r.id));
  const out = [];
  for (const [id, on] of surfaces) {
    const [a, b, sa, sb] = [from.get(id).node, to.get(id)?.node, from.get(on).node, to.get(on)?.node];
    if (!b || !sb) continue;
    if (!boxMoved(frameBox(sa), frameBox(sb)) && !boxMoved(contentBox(a), contentBox(b))) continue;
    const was = insetsTo(contentBox(a), frameBox(sa));
    const now = insetsTo(contentBox(b), frameBox(sb));
    const found = (kind, side) => out.push({ kind, id, on, side });
    const limit = limitOf(a, sa);
    // the screen's own margins are what fixes put right; on a card the place of a shape is held
    const root = roots.has(on);
    // what auto layout places, it places: only the exact middle and the edges count there
    const placed = !!from.get(id).parent.layout && a.absolute !== true;
    const held = anchorsOf(a, sa, !root && !placed, was);
    const holds = anchorsOf(a, sa, !root && !placed, now);
    for (const [axis, [l, r]] of Object.entries(AXES)) {
      const centring = Math.abs(now[l] + now[r] - was[l] - was[r]) <= 1 && Math.min(now[l], now[r]) >= Math.min(was[l], was[r]) - EPS;
      for (const side of [l, r]) if (!centring && now[side] < was[side] - EPS && now[side] < limit - EPS / 10) found('edge', side);
      if (axis === 'y' && root) continue;
      const kind = held[axis];
      if ((kind === 'centre' || kind === 'stretch') && Math.abs(now[l] - now[r]) > Math.abs(was[l] - was[r]) + UNEVEN) found('centre', axis);
      if (root || placed) continue;
      // held to a side: on a surface that got another size, or that moved and left the shape behind
      const [x, w] = axis === 'x' ? ['x', 'width'] : ['y', 'height'];
      const apart = Math.abs(sb[w] - sa[w]) > TOLERANCES.eps || (Math.abs(sb[x] - sa[x]) > TOLERANCES.eps && Math.abs(b[x] - a[x]) <= TOLERANCES.eps);
      // what ends in the middle is no harm, unless it is a text that holds to a side
      const middle = kind !== 'stretch' && Math.abs(now[l] - now[r]) <= HOLD && (axis === 'y' || a.type !== 'text' || a.align === 'center');
      for (const [side, own] of [[l, 'a'], [r, 'b']]) {
        if ((kind !== own && kind !== 'stretch') || Math.abs(now[side] - was[side]) <= HOLD) continue;
        // a shape that hangs over an edge (a badge) hangs there as far as before, also when only it is moved
        const hangs = a.type !== 'text' && was[side] < -EPS && 4 * a.width * a.height <= sa.width * sa.height;
        // out of a crowded place is no harm
        if (hangs || (apart && !middle && !(was[side] < limit && now[side] > was[side]))) found('anchor', side);
      }
      const other = { a: 'b', b: 'a' }[kind];
      if (other && holds[axis] === other && Math.abs(now[l] - was[l]) > ACROSS) found('flip', axis);
    }
    if (a.type === 'text') continue;
    for (const [l, r, t, u] of [['left', 'right', 'top', 'bottom'], ['top', 'bottom', 'left', 'right']]) {
      if (!flush(was[l]) || !flush(was[r])) continue;
      if (!flush(now[l]) || !flush(now[r])) found('bleed', `${l} ${r}`);
      for (const side of [t, u]) if (flush(was[side]) && !flush(now[side])) found('bleed', side);
    }
  }
  return out;
}
