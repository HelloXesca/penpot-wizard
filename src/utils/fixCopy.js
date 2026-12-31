// SRS-34 FR-9.4: a copy of the tree the lint read, writes on the copy, and its score. Pure; runs in the panel.
import { lintDesign } from '../plugin/beautyLint';
import { analyzeLayout } from '../plugin/layoutCheck';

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
  const [pos, size, cross, crossSize] = row ? ['x', 'width', 'y', 'height'] : ['y', 'height', 'x', 'width'];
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

/** True when the copy cannot say what Penpot would do with this write (FR-9.6 looks at the real page). */
function apply(node, w) {
  if (w.x !== undefined || w.y !== undefined) shift(node, (w.x ?? node.x) - node.x, (w.y ?? node.y) - node.y);
  if (w.w !== undefined) node.width = w.w;
  if (w.h !== undefined) node.height = w.h;
  if (w.fs !== undefined) {
    const k = w.fs / (node.fontSize || w.fs);
    node.fontSize = w.fs;
    if (node.textBounds) {
      node.textBounds.width *= k;
      node.textBounds.height *= k;
    }
  }
  if (w.fw !== undefined) node.fontWeight = w.fw;
  if (w.r !== undefined) node.borderRadius = w.r;
  if (w.fill !== undefined && node.fills?.[0]) node.fills[0].color = w.fill;
  if (w.gap === undefined && w.pad === undefined) return false;
  const old = Object.fromEntries(['rowGap', 'columnGap', ...PADS].map((k) => [k, node[k] ?? 0]));
  Object.assign(node, old);
  if (w.gap) [node.rowGap, node.columnGap] = w.gap;
  if (w.pad) PADS.forEach((k, i) => { node[k] = w.pad[i]; });
  return !reflow(node, old);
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
