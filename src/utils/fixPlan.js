// SRS-34 FR-9.2, FR-9.3: a finding's fix as writes and the shapes that are left alone. Pure; runs in the panel. A write names absolute target values:
//   { id, x?, y?, w?, h?, fs?, fw?, r?, fill?, gap?: [row, column], pad?: [top, right, bottom, left] }
import { indexTree } from './fixCopy';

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
    else if (action === 'font-size') write(fix.shapeId).fs = value;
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
  const writes = [...byId.values()].map((w) => changedWrite(idx.get(w.id).node, w)).filter(Boolean);
  return writes.length ? { writes } : { why: 'no-change' };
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
  return null;
}

const depthOf = (idx, id) => {
  let d = 0;
  for (let p = idx.get(id)?.parent; p; p = idx.get(p.id).parent) d += 1;
  return d;
};

/** Parents before their children: a write of a parent moves what is in it. */
export const parentsFirst = (idx, writes) => [...writes].sort((a, b) => depthOf(idx, a.id) - depthOf(idx, b.id));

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
