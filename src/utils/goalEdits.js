// SRS-34 FR-10: small edits by goal. Code takes the values from the design, tries the possible edits on the copy and
// picks the one nearest to the asked amount. Pure; runs in the panel.
import { lintDesign, standOuts, textContrasts } from '../plugin/beautyLint';
import { mode } from '../plugin/beautyRules/shared';
import { contrast, parseColour } from '../plugin/colourMath';
import { analyzeLayout } from '../plugin/layoutCheck';
import { applyWrites, better, indexTree, regionsOf, scoreRegion, sumScores } from './fixCopy';
import { damageOf, fadedOf, filled, guardOf, harmful, leastRoom, standingAt } from './fixGuard';
import { affectedRegions, changedWrite, expectsOf, oldValue, parentsFirst, groupAndInside, mergedWrites, placedByLayout, protectedWhy } from './fixPlan';

export const GOALS = ['more-space', 'less-space', 'bigger', 'smaller', 'stronger', 'quieter', 'line-up'];
export const AMOUNTS = { 'a-little': 1.2, clearly: 1.5, 'a-lot': 2 };
const LESS = new Set(['less-space', 'smaller', 'quieter']);
/** The goals about how much a shape stands out (SRS-34 FR-10.7): no text is spared the contrast rule because it was asked. */
export const PROMINENCE = new Set(['stronger', 'quieter']);
const MAX_EDITS = 400;
const MAX_VALUES = 24;
const MAX_ALIKE = 30;
const NEIGHBOUR_PX = 24;
const BUDGET_MS = 300;
const MAX_TEXT = 500;
const SIDES = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'];

const AXES = { x: ['x', 'width', 'y', 'height'], y: ['y', 'height', 'x', 'width'] };
const LINES = [
  ['left', 'x', (n) => n.x, (n, v) => v],
  ['centre', 'x', (n) => n.x + n.width / 2, (n, v) => v - n.width / 2],
  ['right', 'x', (n) => n.x + n.width, (n, v) => v - n.width],
  ['top', 'y', (n) => n.y, (n, v) => v],
  ['middle', 'y', (n) => n.y + n.height / 2, (n, v) => v - n.height / 2],
  ['bottom', 'y', (n) => n.y + n.height, (n, v) => v - n.height],
];

const visibleKids = (n) => (n.children ?? []).filter((c) => !c.hidden && !c.absolute);
const solidOf = (n) => (n.fills?.length === 1 && n.fills[0].kind === 'solid' ? n.fills[0].color.toLowerCase() : null);

/** The nodes in order along the axis on which they form one line, or null. */
function lineOf(nodes) {
  if (nodes.length < 2) return null;
  for (const axis of ['x', 'y']) {
    const [pos, size, cross, crossSize] = AXES[axis];
    const sorted = [...nodes].sort((a, b) => a[pos] - b[pos]);
    const inLine = sorted.every((n, i) => !i || (n[pos] >= sorted[i - 1][pos] + sorted[i - 1][size] - 0.5 &&
      n[cross] < sorted[i - 1][cross] + sorted[i - 1][crossSize] && sorted[i - 1][cross] < n[cross] + n[crossSize]));
    if (inLine) return { axis, nodes: sorted };
  }
  return null;
}

const gapsOfLine = ({ axis, nodes }) => {
  const [pos, size] = AXES[axis];
  return nodes.slice(1).map((n, i) => n[pos] - (nodes[i][pos] + nodes[i][size]));
};
const mean = (list) => list.reduce((a, b) => a + b, 0) / (list.length || 1);

// --------------------------------------------------------------- the values of the design

/** The values used most, at most 24, sorted. */
const top = (values) => {
  const uses = new Map();
  for (const v of values) uses.set(v, (uses.get(v) ?? 0) + 1);
  return [...uses.keys()].sort((a, b) => uses.get(b) - uses.get(a)).slice(0, MAX_VALUES)
    .sort((a, b) => (a > b ? 1 : a < b ? -1 : 0));
};

export function designValues(tree, { libraryColours, typographySizes } = {}) {
  const spacing = [];
  const textSizes = [...(typographySizes ?? [])];
  const weights = [];
  const heights = {};
  const textColours = [];
  const surfaceColours = [];
  const space = (v) => {
    const r = Math.round(v);
    if (r >= 1 && r <= 200) spacing.push(r);
  };
  for (const { node } of indexTree(tree).values()) {
    if (node.isPage) continue;
    if (node.layout) [node.rowGap, node.columnGap, ...SIDES.map((k) => node[k])].forEach((v) => space(v ?? 0));
    else {
      const line = lineOf(visibleKids(node));
      if (line) gapsOfLine(line).forEach(space);
    }
    if (Number.isFinite(node.height)) (heights[node.type] ??= []).push(Math.round(node.height));
    const colour = solidOf(node);
    if (node.type === 'text') {
      if (Number.isFinite(node.fontSize)) textSizes.push(node.fontSize);
      if (Number.isFinite(node.fontWeight)) weights.push(node.fontWeight);
      if (colour) textColours.push(colour);
    } else if (colour) surfaceColours.push(colour);
  }
  const library = (libraryColours ?? []).map((c) => c.color?.toLowerCase()).filter(Boolean);
  const used = spacing.filter((v, i) => spacing.indexOf(v) !== i);
  return {
    spacing: top(new Set(spacing).size < 3 ? spacing : spacing.filter((v) => used.includes(v))),
    textSizes: top(textSizes),
    weights: top(weights),
    heights: Object.fromEntries(Object.entries(heights).map(([k, v]) => [k, top(v)])),
    textColours: top([...textColours, ...library]),
    surfaceColours: top([...surfaceColours, ...library]),
  };
}

// --------------------------------------------------------------- the levers

/** The colour behind a shape: a solid shape under it, else its parent's, else the page. */
function behind(idx, node, pageBackground) {
  for (let hit = idx.get(node.id); hit?.parent; hit = idx.get(hit.parent.id)) {
    const { node: n, parent } = hit;
    const under = parent.children.slice(0, parent.children.indexOf(n)).reverse().find((s) =>
      !s.hidden && solidOf(s) && s.x <= node.x && s.y <= node.y && s.x + s.width >= node.x + node.width && s.y + s.height >= node.y + node.height);
    if (under) return solidOf(under);
    if (!parent.isPage && solidOf(parent)) return solidOf(parent);
  }
  return pageBackground ?? '#ffffff';
}

const contrastOf = (a, b) => contrast(parseColour(a), parseColour(b));

/**
 * The levers of one shape for a goal: { kind, label, old, values, writesFor(node, idx, value), measure(node, idx) }.
 * `writesFor` gives null when the shape has no such lever, so the same lever serves the shapes alike.
 */
function leversOf(goal, node, idx, values, pageBackground) {
  const levers = [];
  const add = (kind, label, old, list, writesFor, measure) =>
    levers.push({ kind, label, old, values: list, writesFor, measure });
  if (goal === 'more-space' || goal === 'less-space') {
    if (node.layout) {
      const main = node.layout === 'grid' ? null : node.dir?.startsWith('row') ? 1 : 0;
      const gapOf = (n) => (main === null ? (n.rowGap ?? 0) : oldValue(n, 'gap')[main]);
      add('gap', 'the gap', gapOf(node), values.spacing, (n, i, v) => {
        if (n.layout !== node.layout) return null;
        const [row, column] = oldValue(n, 'gap');
        return [{ id: n.id, gap: main === null ? [v, v] : main === 1 ? [row, v] : [v, column] }];
      }, gapOf);
      const pads = oldValue(node, 'pad');
      const common = mode(pads, 0.5);
      const sides = pads.map((p) => Math.abs(p - common) <= 0.5);
      const padOf = (n) => mean(oldValue(n, 'pad').filter((_, k) => sides[k]));
      add('pad', 'the padding', common, values.spacing, (n, i, v) =>
        (n.layout ? [{ id: n.id, pad: oldValue(n, 'pad').map((p, k) => (sides[k] ? v : p)) }] : null), padOf);
      // a twin has the same value on every side that is written, not only the same mean
      levers[levers.length - 1].same = (n) => oldValue(n, 'pad').every((p, k) => !sides[k] || Math.abs(p - pads[k]) <= 0.5);
    } else {
      const line = (n) => lineOf(visibleKids(n));
      const own = (node.type === 'board' || node.type === 'group') && line(node);
      if (own) {
        const gapOf = (n) => mean(gapsOfLine(line(n) ?? { axis: own.axis, nodes: [] }));
        add('children', 'the space between the parts', Math.round(gapOf(node)), values.spacing, (n, i, v) => {
          const l = line(n);
          if (!l || n.layout || l.nodes.length !== own.nodes.length) return null;
          const moves = spread(l, v);
          const [, size] = AXES[l.axis];
          const grown = v * (l.nodes.length - 1) - gapsOfLine(l).reduce((a, b) => a + b, 0);
          const key = l.axis === 'x' ? 'w' : 'h';
          return n.type === 'board' ? [{ id: n.id, [key]: n[size] + grown }, ...moves] : moves;
        }, gapOf);
        const gaps = gapsOfLine(own);
        levers[levers.length - 1].same = (n) => {
          const l = line(n);
          return !!l && gapsOfLine(l).every((g, k) => Math.abs(g - gaps[k]) <= 0.5);
        };
      }
    }
    return levers;
  }
  if (goal === 'bigger' || goal === 'smaller') {
    if (node.type === 'text') {
      add('fs', 'the font size', node.fontSize, values.textSizes, (n, i, v) => (n.type === 'text' ? [{ id: n.id, fs: v }] : null), (n) => n.fontSize);
    } else {
      add('size', 'the height', Math.round(node.height), values.heights[node.type] ?? [], (n, i, v) =>
        (n.type === node.type && n.height > 0 ? [{ id: n.id, w: Math.round((n.width * v) / n.height), h: v }] : null), (n) => n.height);
    }
    return levers;
  }
  if (node.type === 'text') {
    add('fw', 'the font weight', node.fontWeight, values.weights, (n, i, v) => (n.type === 'text' ? [{ id: n.id, fw: v }] : null), (n) => n.fontWeight);
  }
  const colour = solidOf(node);
  if (colour) {
    const back = behind(idx, node, pageBackground);
    const measure = (n, i) => (solidOf(n) ? contrastOf(solidOf(n), behind(i, n, pageBackground)) : 0);
    add('fill', 'the colour', colour, node.type === 'text' ? values.textColours : values.surfaceColours, (n, i, v) =>
      (solidOf(n) ? [{ id: n.id, fill: v }] : null), measure);
    levers[levers.length - 1].contrastOld = contrastOf(colour, back);
    levers[levers.length - 1].back = back;
  }
  return levers;
}

/** Moves that give a line the gap `v`; the first stays. */
function spread({ axis, nodes }, v) {
  const [pos, size] = AXES[axis];
  let at = nodes[0][pos] + nodes[0][size] + v;
  return nodes.slice(1).map((n) => {
    const move = { id: n.id, [axis]: at };
    at += n[size] + v;
    return move;
  });
}

// --------------------------------------------------------------- alike

export function alikeOf(idx, id) {
  const { node, parent } = idx.get(id);
  const close = (a, b) => Math.abs(a - b) <= 1;
  const at = parent?.children.indexOf(node);
  const out = [];
  for (const { node: n, parent: p } of idx.values()) {
    if (out.length >= MAX_ALIKE - 1) break;
    if (n === node || !p || n.type !== node.type || !close(n.width, node.width) || !close(n.height, node.height)) continue;
    if (n.fontSize !== node.fontSize || n.fontWeight !== node.fontWeight) continue;
    if (p.type !== parent.type || !close(p.width, parent.width) || !close(p.height, parent.height)) continue;
    if (p.children.length !== parent.children.length || p.children.indexOf(n) !== at) continue;
    out.push(n);
  }
  return out;
}

const indexes = new WeakMap();
/** One index for each tree that is measured: a twin edit measures the same tree many times. */
const indexed = (tree) => indexes.get(tree) ?? indexes.set(tree, indexTree(tree)).get(tree);

/** The value of each changed shape, read from a later tree; `measure` is that of the shape asked for. */
function measuresOf(lever, id, also) {
  const measures = [id, ...also].map((shape) => (after) => {
    const i = indexed(after);
    return lever.measure(i.get(shape).node, i);
  });
  return { measure: measures[0], measures };
}

// --------------------------------------------------------------- the possible edits

/**
 * @returns {{ edits: object[], why: string|null, container?: string, name?: string }} at most 400 edits; `why` says
 *   why there is none
 */
export function possibleEdits(tree, { shapeIds = [], goal, amount = 'clearly', alike = false, line = null }, values, { locked = new Set(), pageBackground = null, exclude = new Set(), together = [] } = {}) {
  const idx = indexTree(tree);
  const targets = shapeIds.map((id) => idx.get(id)).filter(Boolean);
  const edits = [];
  let blocked = null;
  const refuse = (why, extra = {}) => { blocked ??= { why, ...extra }; };
  const inLayout = ({ node, parent }) => refuse('in-layout', { name: node.name, container: parent.name });
  const nameOf = (n) => n.name || n.type;

  const less = LESS.has(goal);
  const rightWay = (ratio) => (less ? ratio < 0.98 : ratio > 1.02) && ratio <= 4 && ratio >= 0.25;
  const push = (edit) => {
    if (edits.length >= MAX_EDITS || (edit.kind !== 'line-up' && !rightWay(edit.ratio))) return;
    // every write must change something, be allowed, and not move what auto layout places
    const writes = [];
    for (const w of edit.writes) {
      const hit = idx.get(w.id);
      const changed = changedWrite(hit.node, w);
      if (!changed) continue;
      const kept = protectedWhy(changed, idx, locked);
      if (kept) return refuse(kept, { name: nameOf(hit.node) });
      if ((changed.x !== undefined || changed.y !== undefined) && placedByLayout(hit.node, hit.parent)) return inLayout(hit);
      writes.push(changed);
    }
    if (groupAndInside(idx, writes)) return refuse('group');
    if (writes.length) edits.push({ ...edit, writes: parentsFirst(idx, writes) });
  };

  const oneParent = targets.length > 1 && targets.every((t) => t.parent === targets[0].parent);
  const spacing = goal === 'more-space' || goal === 'less-space';

  if (goal === 'line-up') {
    const lineEdit = (label, moves, refId, keep, meant) => {
      const px = moves.map((m) => Math.abs((m.x ?? m.y) - idx.get(m.id).node[m.x === undefined ? 'y' : 'x']));
      // SRS-34 FR-11.3: a named edge leaves only its own line
      if (!moves.length || (line && label !== line)) return;
      push({
        kind: 'line-up', label, name: nameOf(idx.get(refId).node), others: keep, ...(meant ? { meant } : {}),
        writes: moves, change: px.reduce((a, b) => a + b, 0), distance: Math.max(...px),
        measure: (after) => Math.max(0, ...moves.map((m) => Math.abs((m.x ?? m.y) - indexTree(after).get(m.id).node[m.x === undefined ? 'y' : 'x']))),
      });
    };
    if (oneParent) {
      for (const [label, axis, lineAt, posFor] of LINES) {
        for (const ref of targets) {
          const v = lineAt(ref.node);
          const moves = targets.filter((t) => t !== ref && Math.abs(lineAt(t.node) - v) > 0.5)
            .map((t) => ({ id: t.node.id, [axis]: Math.round(posFor(t.node, v) * 100) / 100 }));
          lineEdit(label, moves, ref.node.id, targets.length - 1);
        }
      }
    } else if (targets.length === 1) {
      const [{ node, parent }] = targets;
      if (parent && placedByLayout(node, parent)) inLayout(targets[0]);
      else if (parent) {
        const neighbours = parent.children.filter((c) => c !== node && !c.hidden);
        for (const [label, axis, lineAt, posFor] of LINES) {
          const centre = label === 'centre' || label === 'middle';
          for (const ref of [...neighbours, ...(centre && !parent.isPage ? [parent] : [])]) {
            const v = lineAt(ref);
            const d = Math.abs(lineAt(node) - v);
            if (d <= 0.5 || (ref !== parent && d > NEIGHBOUR_PX)) continue;
            // a line two shapes alike already share: going to it is what was asked
            const standing = standingAt(parent, node, lineAt, v);
            const meant = standing.length >= 2 ? { ids: [node.id], axis, room: leastRoom(parent, standing, axis) } : null;
            lineEdit(label, [{ id: node.id, [axis]: Math.round(posFor(node, v) * 100) / 100 }], ref.id, 0, meant);
          }
        }
      }
    }
    return finish();
  }

  if (spacing && oneParent) {
    const [{ parent }] = targets;
    const line = lineOf(targets.map((t) => t.node));
    if (parent?.layout) inLayout(targets[0]);
    else if (line) {
      const old = mean(gapsOfLine(line));
      const ids = line.nodes.map((n) => n.id);
      for (const v of values.spacing) {
        push({
          kind: 'line', label: 'the space between the shapes', name: nameOf(line.nodes[0]), others: ids.length - 1, meant: { spaced: [ids] },
          old: Math.round(old), value: v, writes: spread(line, v), ratio: v / (old <= 0 ? 4 : old), change: Math.abs(v - old),
          measure: (after) => mean(gapsOfLine({ axis: line.axis, nodes: ids.map((id) => indexTree(after).get(id).node) })),
        });
      }
    }
    return finish();
  }

  for (const target of targets) {
    const { node } = target;
    const levers = leversOf(goal, node, idx, values, pageBackground);
    if (spacing && !levers.length && target.parent && placedByLayout(node, target.parent)) inLayout(target);
    // a shape asked for has its own edit, and one already changed keeps it
    const likes = [
      ...(alike ? alikeOf(idx, node.id).filter((n) => !shapeIds.includes(n.id) && !exclude.has(n.id)) : []),
      ...together.map((id) => idx.get(id).node),
    ];
    for (const lever of levers) {
      for (const v of lever.values) {
        const own = lever.writesFor(node, idx, v);
        if (!own) continue;
        const writes = [...own];
        const also = [];
        for (const n of likes) {
          const more = lever.writesFor(n, idx, v);
          // a protected one is left out, it does not stop the edit
          if (!more || more.some((w) => protectedWhy(w, idx, locked) || ((w.x ?? w.y) !== undefined && placedByLayout(idx.get(w.id).node, idx.get(w.id).parent)))) continue;
          if (!more.some((w) => changedWrite(idx.get(w.id).node, w))) continue;
          // only a shape that starts from the same value, and that the value takes the asked way too
          if (lever.kind === 'fill') {
            const back = behind(idx, n, pageBackground);
            if (solidOf(n) !== lever.old || !rightWay(contrastOf(v, back) / contrastOf(lever.old, back))) continue;
          } else if (lever.same ? !lever.same(n) : Math.abs(lever.measure(n, idx) - lever.measure(node, idx)) > 0.5) continue;
          writes.push(...more);
          also.push(n.id);
        }
        const contrastNew = lever.kind === 'fill' ? contrastOf(v, lever.back) : null;
        const ratio = contrastNew === null ? v / (lever.old <= 0 ? 4 : lever.old) : contrastNew / lever.contrastOld;
        push({
          kind: lever.kind, label: lever.label, name: nameOf(node), others: 0, also: also.length, ids: [node.id, ...also], old: lever.old, value: v, writes, ratio,
          change: contrastNew === null ? Math.abs(v - lever.old) : Math.abs(contrastNew - lever.contrastOld),
          ...measuresOf(lever, node.id, also),
          ...(lever.kind === 'gap' || lever.kind === 'children' ? { meant: { spaced: [node.id, ...also].map((id) => visibleKids(idx.get(id).node).map((c) => c.id)) } } : {}),
        });
      }
    }
  }
  return finish();

  function finish() {
    const target = Math.log(less ? 1 / AMOUNTS[amount] : AMOUNTS[amount]);
    const kept = goal === 'line-up' ? edits : edits.map((e) => ({ ...e, distance: Math.abs(Math.log(e.ratio) - target) }));
    if (kept.length) return { edits: kept, why: null };
    if (!targets.length) return { edits: kept, why: 'gone' };
    return { edits: kept, ...(blocked ?? { why: 'nothing-fits' }) };
  }
}

// --------------------------------------------------------------- the pick

/** True when the shapes asked for are changed together by one edit: they are lined up, or spaced as one line. */
function asOne(idx, { shapeIds, goal }) {
  if (goal === 'line-up') return true;
  if (goal !== 'more-space' && goal !== 'less-space') return false;
  const targets = shapeIds.map((id) => idx.get(id)).filter(Boolean);
  const parent = targets[0]?.parent;
  return !!parent && targets.every((t) => t.parent === parent) && (!!parent.layout || !!lineOf(targets.map((t) => t.node)));
}

/** Siblings of one type and size: changed alone, each would be unlike the others (`damageOf`). */
function twins(idx, a, b) {
  const [p, q] = [idx.get(a), idx.get(b)];
  return !!p && !!q && p.parent === q.parent && p.node.type === q.node.type && p.node.fontSize === q.node.fontSize &&
    Math.abs(p.node.width - q.node.width) <= 0.5 && Math.abs(p.node.height - q.node.height) <= 0.5;
}

/**
 * FR-10.1: every shape asked for is changed, each by the edit that fits it, one after the other on the copy. `skipped`
 * names the shapes that could not be.
 */
export function pickEdit(tree, request, options = {}) {
  const ids = [...new Set(request.shapeIds ?? [])];
  const idx = indexTree(tree);
  if (ids.length < 2 || asOne(idx, { ...request, shapeIds: ids })) return pickOne(tree, request, options);
  const { budgetMs = BUDGET_MS, now = () => performance.now(), lintOptions } = options;
  const values = options.values ?? designValues(tree, { libraryColours: lintOptions?.libraryColours, typographySizes: tree.typographySizes });
  const started = now();
  const done = new Set();
  const picks = [];
  const skipped = [];
  let copy = tree;
  let first = null;
  let regions;
  const skip = (id, why) => {
    const node = idx.get(id)?.node;
    skipped.push({ name: node ? node.name || node.type : id, why });
  };
  // a shape that fits only once another is changed is tried again, while a round changes something
  let round = ids;
  while (round.length) {
    const again = [];
    const had = picks.length;
    for (const id of round) {
      if (done.has(id)) continue;
      const left = budgetMs - (now() - started);
      if (first && left <= 0) {
        skip(id, 'time');
        continue;
      }
      const one = { ...request, shapeIds: [id] };
      // what is changed already counts as changed by this request, as it does for the check after writing
      const how = { ...options, values, budgetMs: left, regions, base: tree, made: done, written: picks.flatMap((p) => p.writes), spaced: picks.flatMap((p) => p.edit.meant?.spaced ?? []), exclude: new Set([...ids, ...done]) };
      // equals that are all asked for take one value, judged as they will stand together
      const together = ids.filter((other) => other !== id && !done.has(other) && twins(idx, id, other));
      let got = together.length ? pickOne(copy, one, { ...how, together }) : null;
      if (got?.status !== 'ok') got = pickOne(copy, one, how);
      first ??= got;
      regions = got.regions;
      if (got.status !== 'ok') {
        if (got.why === 'nothing-fits') again.push(id);
        else skip(id, got.why);
        continue;
      }
      if (groupAndInside(idx, [...picks.flatMap((p) => p.writes), ...got.writes])) {
        skip(id, 'group');
        continue;
      }
      regions = got.after;
      got.edit.ids.forEach((changed) => done.add(changed));
      picks.push(got);
      copy = applyWrites(copy, got.writes);
      delete copy.unmodelled;
    }
    round = picks.length > had ? again.filter((id) => !done.has(id)) : [];
    if (!round.length) again.filter((id) => !done.has(id)).forEach((id) => skip(id, 'nothing-fits'));
  }
  // a shape that may not be changed says more than "nothing fits" of its equals
  if (!picks.length) return { ...first, ...(skipped.some((s) => s.why === 'protected') ? { why: 'protected' } : {}), skipped };
  const parts = picks.map((p) => p.edit);
  const writes = mergedWrites(tree, copy, parts.flatMap((p) => p.writes));
  const changed = parts.flatMap((p) => p.ids);
  const asked = changed.filter((id) => ids.includes(id)).length;
  const spaced = parts.flatMap((p) => p.meant?.spaced ?? []);
  const edit = { ...parts[0], writes, parts, others: asked - 1, also: changed.length - asked, ...(spaced.length ? { meant: { spaced } } : {}) };
  return { status: 'ok', edit, writes, ...expectsOf(tree, writes), base: first.base, score: picks.at(-1).score, regions: first.regions, skipped };
}

/**
 * FR-10.3, FR-10.4: nearest amount, then best score, then smallest change; an edit that adds a layout error or a warning
 * is not taken. Lazy: edits are tried in groups of equal distance until one group has a survivor.
 */
function pickOne(tree, request, {
  lintOptions, skipKeys = new Set(), locked = new Set(), budgetMs = BUDGET_MS, now = () => performance.now(),
  lint = lintDesign, layout = analyzeLayout, values, regions: known, exclude, together, made = [], written = [], spaced = [], base: start = tree,
} = {}) {
  const started = now();
  const opts = { lintOptions, skipKeys, lint, layout };
  const design = values ?? designValues(tree, { libraryColours: lintOptions?.libraryColours, typographySizes: tree.typographySizes });
  const { edits, why, ...rest } = possibleEdits(tree, request, design, { locked, pageBackground: lintOptions?.pageBackground, exclude, together });
  const regions = known ?? regionsOf(tree).map((r) => scoreRegion(tree, r.id, opts));
  const base = sumScores(regions);
  const nothing = (reason) => ({ status: 'nothing', why: reason, ...rest, writes: [], base, regions });
  if (!edits.length) return nothing(why);
  const guard = guardOf(start);

  const sorted = edits.map((e, i) => [e, i]).sort((a, b) => a[0].distance - b[0].distance || a[1] - b[1]).map(([e]) => e);
  let found = null;
  let group = sorted[0].distance;
  const refusedBy = {}; // why edits were not taken, as counts (FR-11.11)
  const refused = (kinds) => kinds.forEach((k) => { refusedBy[k] = (refusedBy[k] ?? 0) + 1; });
  for (const edit of sorted) {
    if (edit.distance - group > 0.01) {
      if (found) break;
      group = edit.distance;
    }
    if (now() - started >= budgetMs) {
      if (found) break;
      return nothing('time');
    }
    const next = applyWrites(tree, edit.writes);
    if (next.unmodelled && edit.writes.some((w) => w.x !== undefined || w.y !== undefined)) continue;
    if (!wentRightWay(edit, request.goal, tree, next)) continue;
    const { meant } = spaced.length ? { meant: { spaced: [...spaced, ...(edit.meant?.spaced ?? [])] } } : edit;
    const harm = harmful(damageOf(start, next, { guard, targets: new Set([...made, ...edit.writes.map((w) => w.id)]), asked: PROMINENCE.has(request.goal) ? undefined : filled([...written, ...edit.writes]), pageBackground: lintOptions?.pageBackground, meant }), { meant });
    if (harm.length) {
      refused([...new Set(harm.map((d) => d.kind))]);
      continue;
    }
    const lost = PROMINENCE.has(request.goal) ? unseen(guard, start, next, edit.writes, lintOptions?.pageBackground) : [];
    if (lost.length) {
      refused([...new Set(lost.map((d) => d.kind))]);
      continue;
    }
    const changed = new Map(affectedRegions(regions, edit.writes).map((r) => [r.id, scoreRegion(next, r.id, opts)]));
    const scored = regions.map((r) => changed.get(r.id) ?? r);
    const score = sumScores(scored);
    if (score[0] > base[0] || score[1] > base[1]) {
      refused(['score']);
      continue;
    }
    if (!found || better(score, found.score) || (!better(found.score, score) && edit.change < found.edit.change)) {
      found = { edit, score, after: scored };
    }
  }
  if (!found) return { ...nothing('nothing-fits'), refusedBy };
  return { status: 'ok', edit: found.edit, writes: found.edit.writes, ...expectsOf(tree, found.edit.writes), base, score: found.score, regions, after: found.after };
}

/**
 * FR-10.7, beside damageOf: what a change of prominence leaves unseen (`faded`), and a written text that passed B-4 and
 * no longer does, also when its colour stayed (a lighter weight needs more contrast). `guard` keeps what `base` was.
 */
function unseen(guard, base, after, writes, pageBackground) {
  guard.standOuts ??= standOuts(base, pageBackground);
  guard.failing ??= textContrasts(base, pageBackground);
  const ids = new Set(writes.map((w) => w.id));
  const failing = [...textContrasts(after, pageBackground).keys()].filter((id) => ids.has(id) && !guard.failing.has(id));
  return [...fadedOf(base, after, { pageBackground, was: guard.standOuts }), ...failing.map((id) => ({ kind: 'contrast', id }))];
}

/** FR-10.5: the lever of every changed shape, read back on the real page, went the asked way. */
export function wentRightWay(edit, goal, before, after) {
  return (edit.parts ?? [edit]).every((part) => {
    if (part.kind === 'line-up') return part.measure(after) <= 0.5;
    return (part.measures ?? [part.measure]).every((measure) => {
      const d = measure(after) - measure(before);
      return (LESS.has(goal) ? -d : d) > (part.kind === 'fill' ? 0.01 : 0.5);
    });
  });
}

// --------------------------------------------------------------- the result text

const cut = (text) => (text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1)}…` : text);
const short = (name) => (String(name).length > 60 ? `${String(name).slice(0, 59)}…` : String(name));
const shown = (v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v);

const NOT_CHANGED = {
  'in-layout': 'placed by auto layout', protected: 'hidden, locked or linked', 'nothing-fits': 'no value fits', time: 'time limit', gone: 'not found', group: 'in a group that also changes', 'in-group': 'inside a group', 'not-by-code': 'not done by code',
};

const oneEdit = (edit) => (edit.kind === 'line-up'
  ? `lined up ${edit.others ? `${edit.others + 1} shapes` : 'the shape'}, ${edit.label} to "${short(edit.name)}"`
  : `${edit.label} of "${short(edit.name)}"${edit.others ? ` and ${edit.others} more` : ''}, ${shown(edit.old)} to ${shown(edit.value)}`);

/** Several shapes: the values are said only when they are the same for all. */
function whatOf(edit) {
  const same = (edit.parts ?? []).every((p) => p.label === edit.label && p.old === edit.old && p.value === edit.value);
  return same ? oneEdit(edit) : `changed "${short(edit.name)}" and ${edit.others} more`;
}

const NOTHING = {
  'not-better': 'Nothing changed: in Penpot the edit added a layout error or a warning, so it was taken back.',
  harm: 'Nothing changed: in Penpot the edit moved a shape too close to an edge or off centre, so it was taken back.',
  'in-group': 'Nothing changed: the shape is inside a group, where it cannot be moved yet.',
  'not-by-code': 'Nothing changed: this kind of fix is not done by code. Ask the agent.',
  changed: 'Nothing was changed. The design changed while the edit was worked out.',
  protected: 'Nothing changed: the shape is hidden, locked, in a component or linked to a token or the library.',
  page: 'Nothing changed: the open page is not the one the edit was worked out for.',
  'layout-stale': 'Nothing changed: Penpot had not finished the layout. Try again.',
  'layout-unavailable': 'Nothing changed: this Penpot cannot say when its layout is ready, so a change could not be checked.',
};

/** FR-10.6: a status and what changed, at most 500 characters, no shape list. */
export function goalResultText(result) {
  const { status, why, goal, amount, change: edit, skipped = [] } = result;
  const missed = skipped.length
    ? ` Not changed: ${skipped.map((s) => `"${short(s.name)}" (${NOT_CHANGED[s.why] ?? s.why})`).join(', ')}.`
    : '';
  if (status === 'applied' || status === 'kept') {
    const also = edit.also ? ` Also ${edit.also} alike.` : '';
    if (why === 'user-changed') return cut(`Changed, but not checked: ${whatOf(edit)}. You changed the page meanwhile, so nothing was taken back.${missed}`);
    if (why === 'gone') return cut(`Changed, but not checked: ${whatOf(edit)}. The undo step was already closed, so nothing was taken back.${missed}`);
    if (result.unchecked) return cut(`Changed, but not checked: ${whatOf(edit)}.${also}${missed}`);
    return cut(`Done: ${whatOf(edit)}.${also}${missed}`);
  }
  if (status === 'stopped') return 'Stopped. Nothing was changed.';
  if (status === 'busy') return 'Nothing changed: another fix is running.';
  if (status === 'failed') {
    return result.outcomeUnknown
      ? 'It is not known whether anything was changed: Penpot did not answer in time.'
      : 'Nothing changed: the edit could not be made.';
  }
  if (why === 'in-layout') return cut(`Nothing changed: "${short(result.name)}" is placed by auto layout. Call adjust on its container "${short(result.container)}".`);
  return NOTHING[why] ?? cut(`Nothing changed: no value of this design fits ${goal} (${amount}) here without a new layout error or warning.`);
}
