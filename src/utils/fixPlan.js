// SRS-34 FR-9.2 to FR-9.4: a finding's fix as writes, the shapes that are left alone, and the search for a plan on a
// copy of the page. Pure; runs in the panel. A write names absolute target values:
//   { id, x?, y?, w?, h?, fs?, fw?, r?, fill?, gap?: [row, column], pad?: [top, right, bottom, left] }
import { lintDesign } from '../plugin/beautyLint';
import { analyzeLayout } from '../plugin/layoutCheck';
import { anchorsOf, applyWrites, better, contentBox, indexTree, painted, regionsOf, scoreRegion, sumScores, surfaceAmong } from './fixCopy';
import { alike, damageOf, guardOf, spreadsLefts } from './fixGuard';
import { TOLERANCES } from '../plugin/beautyRules/shared';

export const FIX_ACTIONS = ['move', 'align', 'inset', 'margin', 'resize', 'height', 'separate', 'spacing', 'padding', 'gap', 'radius', 'font-size', 'colour'];
const MOVE_ACTIONS = new Set(['move', 'align', 'inset', 'margin', 'separate', 'spacing']);
const SIDES = ['top', 'right', 'bottom', 'left'];
const PADS = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'];
const round = (v) => Math.round(v * 100) / 100;

/** A shape that auto layout places: a move of it would not stay. */
export const placedByLayout = (node, parent) => !!parent?.layout && node.absolute !== true;

/** The value a write key replaces, from a node of the tree. */
export function oldValue(node, key) {
  if (key === 'x' || key === 'y') return node[key];
  if (key === 'w') return node.width;
  if (key === 'h') return node.height;
  if (key === 'fs') return node.fontSize;
  if (key === 'fw') return node.fontWeight;
  if (key === 'r') return node.borderRadius ?? 0;
  if (key === 'fill') return node.fills?.[0]?.color;
  if (key === 'gap') return [node.rowGap ?? 0, node.columnGap ?? 0];
  return PADS.map((k) => node[k] ?? 0);
}

export const sameValue = (a, b) => {
  if (Array.isArray(a)) return Array.isArray(b) && a.every((v, i) => sameValue(v, b[i]));
  if (typeof a === 'string') return typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
  return Math.abs(a - b) <= 0.5;
};

/** Drops the keys that are already there; null when nothing is left. */
export function changedWrite(node, write) {
  const keys = Object.keys(write).filter((k) => k !== 'id' && !sameValue(write[k], oldValue(node, k)));
  return keys.length ? Object.fromEntries([['id', write.id], ...keys.map((k) => [k, write[k]])]) : null;
}

function paddingSides(finding) {
  const { fix, measured, rule } = finding;
  if (fix.side) return [fix.side];
  if (measured?.sides) return measured.sides.map((s) => s.side ?? s);
  if (rule === 'B-1') return fix.dx !== undefined ? ['left', 'right'] : fix.dy !== undefined ? ['top', 'bottom'] : [];
  return rule === 'Q-1' ? ['left', 'right'] : [];
}

const GEOMETRY = ['x', 'y', 'w', 'h'];
const SHARE = { a: 0, b: 1, centre: 0.5, stretch: 0 };

/** The same change of one axis for a shape as the anchor says, from the change of what it lies on. */
function followed(kid, surface, d, only) {
  const held = anchorsOf(kid, surface, { only });
  const along = (axis, shift, grow) => {
    const kind = held[axis];
    return [shift + SHARE[kind] * grow, kind === 'stretch' ? grow : 0];
  };
  const [dx, dw] = along('x', d.dx, d.dw);
  let [dy, dh] = along('y', d.dy, d.dh);
  // the only label of a control ends in its middle when the control changes height, however far off it was
  if (only && d.dh && surface.height <= TOLERANCES.q12.controlHeight) {
    const box = contentBox(kid);
    dy = d.dy + d.dh / 2 - ((box.y0 + box.y1) / 2 - surface.y - surface.height / 2);
  }
  return { dx, dy, dw, dh };
}

/**
 * Writes for what lies on the shapes a fix moves or resizes, into `byId`: later siblings on them, and what is in a
 * resized board without a layout. Each holds to its side, or to the middle, of what it lies on.
 */
function carry(idx, byId) {
  const own = new Set(byId.keys());
  const add = (node, key, value) => {
    if (!byId.has(node.id)) byId.set(node.id, { id: node.id });
    byId.get(node.id)[key] = round(value);
  };
  // `holder`: the resized board, which takes its children along by itself
  const spread = (kids, moved, holder) => {
    for (const kid of kids) {
      if (kid.hidden || own.has(kid.id) || moved.has(kid.id)) continue;
      const on = surfaceAmong(kids, kid)?.id ?? holder?.node.id;
      if (!moved.has(on)) continue;
      const only = kid.type === 'text' && kids.filter((k) => k !== idx.get(on).node && !k.hidden && (surfaceAmong(kids, k)?.id ?? holder?.node.id) === on).length === 1;
      const d = followed(kid, idx.get(on).node, moved.get(on), only);
      moved.set(kid.id, d);
      const by = holder ? moved.get(holder.node.id) : { dx: 0, dy: 0 };
      if (d.dx !== by.dx || d.dy !== by.dy) {
        add(kid, 'x', kid.x + d.dx);
        add(kid, 'y', kid.y + d.dy);
      }
      if (d.dw) add(kid, 'w', kid.width + d.dw);
      if (d.dh) add(kid, 'h', kid.height + d.dh);
      into(kid, d);
    }
  };
  const into = (node, d) => {
    if (node.type === 'board' && !node.layout && (d.dw || d.dh)) spread(node.children, new Map([[node.id, d]]), { node });
  };
  for (const id of own) {
    const write = byId.get(id);
    if (!GEOMETRY.some((k) => write[k] !== undefined)) continue;
    const { node, parent } = idx.get(id);
    const d = { dx: (write.x ?? node.x) - node.x, dy: (write.y ?? node.y) - node.y, dw: (write.w ?? node.width) - node.width, dh: (write.h ?? node.height) - node.height };
    // a shape that covers its parent is its background: what is on it is on the parent
    if (parent && !parent.layout && painted(node) && node.width * node.height < 0.9 * parent.width * parent.height) {
      spread(parent.children, new Map([[id, d]]));
    }
    into(node, d);
  }
}

/** Siblings alike in a row get a new size together: tabs, buttons side by side. */
const rowOf = (node, parent) => (parent?.children ?? []).filter((k) => k !== node && !k.hidden && alike(k, node) && Math.abs(k.y - node.y) <= 0.5);

/** A text's siblings of its font size, box and line: their font size is changed together or not at all. */
const alikeTexts = (node, parent) => (node.type === 'text' ? (parent?.children ?? []).filter((k) => k !== node && !k.hidden && alike(k, node)) : []);

const SIZES = { w: ['width', 'x', 'dx'], h: ['height', 'y', 'dy'] };

/**
 * What a finding resizes grows away from the side it holds to on what it lies on: a button at the foot of a card grows
 * upwards, one in the middle both ways. On the screen itself only what sits at the foot or the right edge does.
 */
function growAway(idx, byId) {
  for (const write of byId.values()) {
    if (write.w === undefined && write.h === undefined) continue;
    const { node, parent } = idx.get(write.id);
    if (!parent || parent.isPage || parent.layout) continue;
    const surface = surfaceAmong(parent.children, node) ?? parent;
    const root = surface === parent && idx.get(parent.id).parent?.isPage;
    const held = anchorsOf(node, surface, { loose: !root });
    for (const [size, [dim, at]] of Object.entries(SIZES)) {
      if (write[size] === undefined || write[at] !== undefined) continue;
      const grow = write[size] - node[dim];
      const kind = held[at];
      const far = kind === 'b' && (!root || surface[dim] - (node[at] - surface[at]) - node[dim] <= 32);
      const share = far ? 1 : kind === 'centre' && !root ? 0.5 : 0;
      if (share && grow) write[at] = round(node[at] - share * grow);
    }
  }
}

/**
 * FR-9.2: the kinds of fix code makes, as `rule action`. A kind is in only if it did no harm on the random screens and
 * the trees read from Penpot, and was seen to repair something there (SRS-34 §10). All other findings stay for the
 * agent (`not-by-code`): among them paddings, corner radii, colours, moving overlaps apart, and Q-9 sizes of buttons.
 */
export const ALLOWED_KINDS = new Set([
  'B-1 move', 'B-2 align', 'B-5 font-size', 'B-11 font-size', 'B-11 move', 'Q-1 margin', 'Q-2 inset', 'Q-4 spacing',
  'Q-6 resize', 'Q-9 font-size',
]);
const kindOf = (finding) => `${finding.rule} ${finding.fix?.action}`;
const isFix = (finding) => FIX_ACTIONS.includes(finding.fix?.action);
/** Whether code makes this finding's fix (FR-9.2). */
export const madeByCode = (finding) => isFix(finding) && ALLOWED_KINDS.has(kindOf(finding));

/** The writes that carry out a finding's fix (FR-9.2), or why none is made. */
export function writesOfFinding(finding, idx) {
  const fix = finding.fix;
  const action = fix?.action;
  if (!FIX_ACTIONS.includes(action)) return { why: 'no-fix' };
  const byId = new Map();
  const write = (id) => {
    if (!byId.has(id)) byId.set(id, { id });
    return byId.get(id);
  };
  const has = (id) => !!idx.get(id);

  if (MOVE_ACTIONS.has(action) || action === 'resize' || action === 'height') {
    const moves = fix.moves?.length ? fix.moves : fix.shapeId ? [fix] : [];
    if (moves.some((m) => !has(m.shapeId))) return { why: 'gone' };
    for (const m of moves) {
      const { node, parent } = idx.get(m.shapeId);
      if ((m.dx || m.dy) && placedByLayout(node, parent)) return { why: 'in-layout' };
      // without `moves` the sizes of a resize are read below
      if (!fix.moves?.length && !m.dx && !m.dy) continue;
      const w = write(m.shapeId);
      if (m.dx) w.x = round(node.x + m.dx);
      if (m.dy) w.y = round(node.y + m.dy);
      if (m.width !== undefined) w.w = round(m.width);
      if (m.height !== undefined) w.h = round(m.height);
    }
    if (action === 'resize' || action === 'height' || (action === 'spacing' && fix.height !== undefined)) {
      if (fix.shapeId && !has(fix.shapeId)) return { why: 'gone' };
      if (fix.shapeId && !fix.moves?.some((m) => m.shapeId === fix.shapeId)) {
        if (fix.width !== undefined) write(fix.shapeId).w = round(fix.width);
        if (fix.height !== undefined) write(fix.shapeId).h = round(fix.height);
      }
    }
    if (!byId.size) {
      const hit = fix.shapeId && idx.get(fix.shapeId);
      return { why: action === 'separate' && hit && placedByLayout(hit.node, hit.parent) ? 'in-layout' : 'no-value' };
    }
  } else {
    if (!has(fix.shapeId)) return { why: fix.shapeId ? 'gone' : 'no-value' };
    const { node } = idx.get(fix.shapeId);
    const value = fix.value;
    if (value === undefined || value === null) return { why: 'no-value' };
    if (action === 'radius') write(fix.shapeId).r = value;
    else if (action === 'font-size') {
      write(fix.shapeId).fs = value;
      for (const k of alikeTexts(node, idx.get(fix.shapeId).parent)) write(k.id).fs = value;
    }
    else if (action === 'colour') write(fix.shapeId).fill = value;
    else {
      if (!node.layout) return { why: 'no-value' };
      if (action === 'gap') {
        const [row, column] = oldValue(node, 'gap');
        write(fix.shapeId).gap = node.layout === 'grid' ? [value, value] : node.dir?.startsWith('row') ? [row, value] : [value, column];
      } else {
        const sides = paddingSides(finding);
        if (!sides.length) return { why: 'no-value' };
        const old = oldValue(node, 'pad');
        write(fix.shapeId).pad = SIDES.map((s, i) => (sides.includes(s) ? value : old[i]));
      }
    }
  }
  // a new size is given to the ones alike beside it too
  for (const w of [...byId.values()]) {
    if (w.w === undefined && w.h === undefined) continue;
    const { node, parent } = idx.get(w.id);
    for (const k of rowOf(node, parent)) {
      if (byId.has(k.id) || placedByLayout(k, parent)) continue;
      if (w.w !== undefined) write(k.id).w = w.w;
      if (w.h !== undefined) write(k.id).h = w.h;
    }
  }
  growAway(idx, byId);
  const targets = [...byId.keys()];
  carry(idx, byId);
  // under a written shape a value that stays is written too: writing the parent moves it
  const under = (id) => {
    for (let p = idx.get(id).parent; p; p = idx.get(p.id).parent) if (byId.has(p.id)) return true;
    return false;
  };
  const writes = [...byId.values()].map((w) => (under(w.id) ? w : changedWrite(idx.get(w.id).node, w))).filter(Boolean);
  return writes.length ? { writes, targets } : { why: 'no-change' };
}

/**
 * FR-9.3: why this write is not made, or null. Locked shapes and library text styles are not in the tree: the plugin
 * names them and they come back in `locked`.
 */
export function protectedWhy(write, idx, locked = new Set()) {
  const hit = idx.get(write.id);
  if (!hit) return 'gone';
  const { node } = hit;
  if (locked.has(write.id)) return 'protected';
  // only what was read in full is written; a turned shape would not be compared right by the plugin
  if (node.scope !== undefined || node.isPage) return 'protected';
  for (let h = hit; h; h = h.parent && idx.get(h.parent.id)) {
    if (h.node.hidden || h.node.component || (h.node.rotation ?? 0) % 360 !== 0) return 'protected';
  }
  if (node.tokens?.length) return 'protected';
  if (write.fill !== undefined) {
    const paint = node.fills?.[0];
    if (paint?.kind !== 'solid' || paint.refId) return 'protected';
  }
  if (node.mixed && (write.fs !== undefined || write.fw !== undefined || write.fill !== undefined)) return 'protected';
  // a position inside a group is not written yet (planWrite.js)
  if ((write.x !== undefined || write.y !== undefined) && hit.parent?.type === 'group') return 'in-group';
  return null;
}

const depthOf = (idx, id) => {
  let d = 0;
  for (let p = idx.get(id)?.parent; p; p = idx.get(p.id).parent) d += 1;
  return d;
};

/** Parents before their children: a write of a parent moves what is in it. */
export const parentsFirst = (idx, writes) => [...writes].sort((a, b) => depthOf(idx, a.id) - depthOf(idx, b.id));

/**
 * True when a group and a shape inside it are both written: a group's box follows what is in it, so the put-back could
 * not tell that from a change of the user.
 */
export function groupAndInside(idx, writes) {
  const ids = new Set(writes.map((w) => w.id));
  return writes.some((w) => {
    for (let p = idx.get(w.id)?.parent; p; p = idx.get(p.id).parent) if (p.type === 'group' && ids.has(p.id)) return true;
    return false;
  });
}

const boxOfNode = (n) => ({ id: n.id, x: n.x, y: n.y, w: n.width, h: n.height });

/** The values the writes start from, and the boxes of their parents (compared only). */
export function expectsOf(tree, writes) {
  const idx = indexTree(tree);
  const written = new Set(writes.map((w) => w.id));
  const near = new Map();
  const expects = writes.map((w) => {
    const { node, parent } = idx.get(w.id);
    if (parent && !parent.isPage && !written.has(parent.id)) near.set(parent.id, boxOfNode(parent));
    const old = boxOfNode(node);
    for (const k of Object.keys(w)) if (!(k in old)) old[k] = oldValue(node, k);
    return old;
  });
  return { expects, near: [...near.values()] };
}

/**
 * One write per shape from the start tree to the end tree, for every key the steps wrote. A shape under a written one
 * keeps its values even when they are the start values: writing its parent moves it.
 */
export function mergedWrites(start, end, list) {
  const from = indexTree(start);
  const to = indexTree(end);
  const keys = new Map();
  for (const w of list) {
    const set = keys.get(w.id) ?? keys.set(w.id, new Set()).get(w.id);
    for (const k of Object.keys(w)) if (k !== 'id') set.add(k);
  }
  const underWritten = (id) => {
    for (let p = from.get(id).parent; p; p = from.get(p.id).parent) if (keys.has(p.id)) return true;
    return false;
  };
  const writes = [];
  for (const [id, set] of keys) {
    const w = Object.fromEntries([['id', id], ...[...set].map((k) => [k, oldValue(to.get(id).node, k)])]);
    const out = underWritten(id) ? w : changedWrite(from.get(id).node, w);
    if (out) writes.push(out);
  }
  return parentsFirst(from, writes);
}

// --------------------------------------------------------------- the search

/** Regions whose score a write can change: the one that holds it, or all when it is a region root or spans regions. */
export function affectedRegions(regions, writes) {
  const hit = new Set();
  for (const w of writes) {
    const r = regions.find((region) => region.ids.has(w.id));
    if (!r || r.id === w.id) return regions;
    hit.add(r);
  }
  return hit.size > 1 ? regions : [...hit];
}

const errorsIn = (r) => r.issues.filter((i) => i.severity === 'error').length;

/** The findings of a state in the order they are tried: regions with layout errors, then warnings, then by excess. */
const orderedFindings = (state) =>
  state.regions
    .flatMap((r) => r.findings.map((finding, i) => ({ finding, i, errors: errorsIn(r) })))
    .sort((a, b) =>
      (b.errors > 0) - (a.errors > 0) ||
      (a.finding.level === b.finding.level ? 0 : a.finding.level === 'warning' ? -1 : 1) ||
      b.finding.excess - a.finding.excess || a.i - b.i)
    .map((x) => x.finding);

function candidates(state, locked, kinds) {
  const idx = indexTree(state.tree);
  const seen = new Set();
  const out = [];
  for (const finding of orderedFindings(state)) {
    if (!kinds.has(kindOf(finding))) continue;
    const { writes, targets } = writesOfFinding(finding, idx);
    if (!writes || writes.some((w) => protectedWhy(w, idx, locked))) continue;
    const identity = JSON.stringify(writes);
    if (seen.has(identity)) continue;
    seen.add(identity);
    out.push({ finding, writes, targets, identity });
  }
  return out;
}

const fewerWrites = (a, b) => a.count - b.count;
const byScore = (a, b) => (better(a.score, b.score) ? -1 : better(b.score, a.score) ? 1 : fewerWrites(a, b));

/**
 * FR-9.4. Up to `width` sequences side by side, `maxSteps` fixes, `budgetMs` of time; every step makes the score of
 * the copy better. `locked`: ids the plugin would not write.
 */
export function planFixes(tree, {
  lintOptions, skipKeys = new Set(), locked = new Set(), maxSteps = 20, width = 4, budgetMs = 300,
  branch = 2, tries = 6, now = () => performance.now(), lint = lintDesign, layout = analyzeLayout, kinds = ALLOWED_KINDS,
} = {}) {
  const started = now();
  let lints = 0;
  let tried = 0;
  const opts = { lintOptions, skipKeys, lint: (...a) => { lints += 1; return lint(...a); }, layout };
  const regions = regionsOf(tree).map((r) => scoreRegion(tree, r.id, opts));
  const root = { tree, regions, score: sumScores(regions), steps: [], applied: [], count: 0, dead: new Set(), unmodelled: new Set(), harm: new Set(), targets: new Set() };
  const guard = guardOf(tree);
  let beam = [root];
  let best = root;
  let w = width;
  let narrowest = width;
  let depth = 0;
  let cut = 'done';

  search: for (; ;) {
    if (depth >= maxSteps) {
      cut = 'steps';
      break;
    }
    const children = new Map();
    for (const state of beam.slice(0, w)) {
      let improved = 0;
      let here = 0;
      const idx = indexTree(state.tree);
      const made = state.steps.flatMap((s) => s.writes);
      for (const c of candidates(state, locked, kinds)) {
        if (state.dead.has(c.identity) || groupAndInside(idx, [...made, ...c.writes])) continue;
        if (now() - started >= budgetMs) {
          cut = 'time';
          break;
        }
        tried += 1;
        here += 1;
        const next = applyWrites(state.tree, c.writes);
        const targets = new Set([...state.targets, ...c.targets]);
        let child = null;
        if (next.unmodelled) state.unmodelled.add(c.identity);
        // FR-9.4: a veto, not a score: an error fixed could otherwise pay for it
        else if (damageOf(tree, next, { guard, targets, writes: c.writes, pageBackground: lintOptions?.pageBackground }).length || (c.finding.fix.action === 'margin' && spreadsLefts(state.tree, next, c.writes))) state.harm.add(c.identity);
        else {
          const changed = new Map(affectedRegions(state.regions, c.writes).map((r) => [r.id, scoreRegion(next, r.id, opts)]));
          const scored = state.regions.map((r) => changed.get(r.id) ?? r);
          const score = sumScores(scored);
          if (better(score, state.score)) {
            const applied = [...state.applied, c.identity];
            child = {
              tree: next, regions: scored, score, applied, count: state.count + c.writes.length,
              steps: [...state.steps, { key: c.finding.key, rule: c.finding.rule, action: c.finding.fix.action, writes: c.writes, score }],
              dead: state.dead, unmodelled: state.unmodelled, harm: state.harm, targets,
            };
          }
        }
        if (child) {
          improved += 1;
          const key = [...child.applied].sort().join('\n');
          if (!children.has(key)) children.set(key, child);
          if (byScore(child, best) < 0) best = child;
        } else state.dead.add(c.identity);
        // at least one step is looked for, so that "done" means that nothing helps
        if (improved >= branch || (here >= tries && improved > 0)) break;
      }
      if (cut === 'time') break;
    }
    if (!children.size) break search;
    depth += 1;
    beam = [...children.values()].sort(byScore);
    for (const c of beam) {
      // the same objects: `best` may be one of them
      c.dead = new Set(c.dead);
      c.unmodelled = new Set(c.unmodelled);
      c.harm = new Set(c.harm);
    }
    if (cut === 'time') break;
    // fewer sequences when the clock is short (D-5.5-4)
    const perTry = (now() - started) / Math.max(1, tried);
    const room = (budgetMs - (now() - started)) / ((maxSteps - depth) * 3 * perTry || 1);
    w = Math.max(1, Math.min(width, Math.floor(room)));
    narrowest = Math.min(narrowest, w);
  }

  const writes = mergedWrites(tree, best.tree, best.steps.flatMap((s) => s.writes));
  const idx = indexTree(best.tree);
  const whyOf = (finding) => {
    if (isFix(finding) && !kinds.has(kindOf(finding))) return 'not-by-code';
    const made = writesOfFinding(finding, idx);
    if (!made.writes) return made.why === 'no-change' ? 'no-help' : made.why;
    const kept = made.writes.map((x) => protectedWhy(x, idx, locked)).filter(Boolean);
    if (kept.length) return kept.includes('protected') ? 'protected' : kept[0];
    const identity = JSON.stringify(made.writes);
    if (best.unmodelled.has(identity)) return 'layout-unknown';
    if (best.harm.has(identity)) return 'harm';
    return best.dead.has(identity) ? 'no-help' : 'not-tried';
  };
  const brief = ({ key, rule, level, message }) => ({ key, rule, level, message });
  return {
    steps: best.steps,
    writes,
    ...expectsOf(tree, writes),
    base: root.score,
    score: best.score,
    targets: [...best.targets],
    found: regions.flatMap((r) => r.findings).map(brief),
    issues: regions.flatMap((r) => r.issues),
    left: orderedFindings(best).map((f) => ({ ...brief(f), why: whyOf(f) })),
    stats: { lints, depth, width: narrowest, cut },
  };
}
