// E2E-only trial (SRS-34 spike 6.12, way B; never merged). After the agent's repair: reads both trees, sets back what
// harms and, when the screen is then not better, everything. Pure. A block is one surface with what lies on it.
import { better, indexTree, regionsOf, scoreOf, surfaceAmong } from '@/utils/fixCopy.js'
import { damageOf, guardOf } from '@/utils/fixGuard.js'
import { lintOptionsOf } from '@/utils/fixRun.js'
import { DEFAULT_RULE_IDS } from '@/plugin/beautyLint'
const ROUNDS = 3;

/** The tree of what lies on what: a shape hangs from the shape it is on, else from its parent. */
function logical(tree) {
  const idx = indexTree(tree);
  const up = new Map();
  const kids = new Map();
  const roots = new Set();
  const add = (on, node) => { if (!kids.has(on)) kids.set(on, []); kids.get(on).push(node); };
  const walk = (node) => {
    const list = (node.children ?? []).filter((c) => !c.hidden);
    for (const c of list) {
      const on = surfaceAmong(node.children, c) ?? node;
      up.set(c.id, on.id);
      add(on.id, c);
      walk(c);
    }
  };
  for (const r of regionsOf(tree)) { roots.add(r.id); walk(r); }
  const kidsOf = (id) => kids.get(id) ?? [];
  const under = (id, out = []) => { for (const k of kidsOf(id)) { out.push(k.id); under(k.id, out); } return out; };
  return { idx, up, kidsOf, roots, under };
}


export const VALUES = {
  x: (n) => n.x, y: (n) => n.y, w: (n) => n.width, h: (n) => n.height, fs: (n) => n.fontSize, fw: (n) => n.fontWeight,
  r: (n) => n.borderRadius ?? 0, fill: (n) => n.fills?.[0]?.color?.toLowerCase(),
  gap: (n) => [n.rowGap ?? 0, n.columnGap ?? 0],
  pad: (n) => [n.paddingTop ?? 0, n.paddingRight ?? 0, n.paddingBottom ?? 0, n.paddingLeft ?? 0],
};
export const differs = (a, b) => (Array.isArray(a) ? a.some((v, i) => differs(v, b[i])) : typeof a === 'number' ? Math.abs(a - b) > 0.5 : a !== b);
export const changedKeys = (a, b) => Object.keys(VALUES).filter((k) => differs(VALUES[k](a), VALUES[k](b)));

/** The tree before, with the values of `now` (id -> node): the shapes both have, in the places they had. */
const merged = (node, now) => ({ ...(now.get(node.id) ?? node), children: (node.children ?? []).map((c) => merged(c, now)) });

export function checkUndo(before, after, { lintOptions = lintOptionsOf({}, DEFAULT_RULE_IDS) } = {}) {
  const { pageBackground } = lintOptions;
  const damage = (tree) => damageOf(before, tree, { guard, pageBackground });
  const [was, will] = [indexTree(before), indexTree(after)];
  const L = logical(before);
  const removed = [...was.keys()].filter((id) => !will.has(id));
  const added = [...will.keys()].filter((id) => !was.has(id));
  const now = new Map([...will].filter(([id]) => was.has(id)).map(([id, h]) => [id, h.node]));
  const changed = new Map();
  const rewritten = [];
  for (const [id, n] of now) {
    const keys = changedKeys(was.get(id).node, n);
    if (keys.length) changed.set(id, keys);
    if (was.get(id).node.characters !== n.characters) rewritten.push(id);
  }
  const blockOf = (id) => {
    const on = L.up.get(id);
    return L.kidsOf(id).length || !on || L.roots.has(on) ? id : on;
  };
  const blocks = new Map();
  for (const id of changed.keys()) {
    const b = blockOf(id);
    if (!blocks.has(b)) blocks.set(b, []);
    blocks.get(b).push(id);
  }
  const back = new Set();
  const current = () => new Map([...now].map(([id, n]) => [id, back.has(id) ? was.get(id).node : n]));
  const guard = guardOf(before);
  let tree = merged(before, current());
  let all = false;
  let harm = damage(tree);
  const found = harm;
  for (let round = 0; harm.length && round < ROUNDS; round += 1) {
    const named = new Set();
    for (const d of harm) {
      const ids = [d.id, ...String(d.side).split(' ')].filter((i) => was.has(i));
      const hit = ids.flatMap((i) => [blockOf(i), L.up.get(i) && blockOf(L.up.get(i))]).filter((b) => blocks.has(b) && blocks.get(b).some((i) => !back.has(i)));
      // harm that no block is known for: nothing is kept
      if (!hit.length) all = true;
      for (const b of hit) named.add(b);
    }
    if (all) break;
    for (const b of named) for (const id of blocks.get(b)) back.add(id);
    tree = merged(before, current());
    harm = damage(tree);
  }
  const score = (t) => scoreOf(t, { lintOptions }).score;
  const [s0, sAgent] = [score(before), score(merged(before, now))];
  if (harm.length) all = true;
  if (!all && !better(score(tree), s0)) all = changed.size > back.size;
  if (all) for (const id of changed.keys()) back.add(id);
  const writes = setBack(was, now, changed, back);
  return {
    harm: countKinds(found),
    writes,
    all: all || (changed.size > 0 && back.size === changed.size),
    counts: { changed: changed.size, blocks: blocks.size, blocksBack: [...blocks.values()].filter((ids) => ids.every((i) => back.has(i))).length, shapesBack: back.size, removed: removed.length, added: added.length, textsRewritten: rewritten.length },
    score: { before: s0, agent: sAgent, checked: score(merged(before, current())) },
    tree: merged(before, current()),
  };
}

export const countKinds = (list) => list.reduce((acc, d) => ({ ...acc, [d.kind]: (acc[d.kind] ?? 0) + 1 }), {});

/** Old values for what is set back, parents first; what stays under a written shape is written with its own place. */
function setBack(was, now, changed, back) {
  const writes = new Map();
  for (const id of back) writes.set(id, { id, ...Object.fromEntries(changed.get(id).map((k) => [k, VALUES[k](was.get(id).node)])) });
  const walk = (node, moved) => {
    const write = writes.get(node.id);
    const shifts = write && (write.x !== undefined || write.y !== undefined);
    if (moved && now.has(node.id)) {
      const from = back.has(node.id) ? was.get(node.id).node : now.get(node.id);
      writes.set(node.id, { ...(write ?? { id: node.id }), x: from.x, y: from.y });
    }
    for (const c of node.children ?? []) walk(c, moved || !!shifts);
  };
  walk(was.values().next().value.node, false);
  const order = [...was.keys()];
  return [...writes.values()].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}
