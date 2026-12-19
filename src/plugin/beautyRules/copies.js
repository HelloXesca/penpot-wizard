// FR-2.6 (as changed by spike S-5): every component copy is linted as its own subtree; findings with the same signature are merged into one. Pure.
import { cleanName, findingKey } from './shared';

const inside = (info, frame) => {
  for (let p = info; p; p = p.parent) if (p === frame) return true;
  return false;
};

/** The deepest component root with a component id that is, or holds, every shape and the container of the draft. */
function frameOf(d) {
  const els = [...d.shapes, ...(d.container ? [d.container] : [])];
  for (let p = els[0]; p; p = p.parent) {
    if (p.node.componentRoot && p.node.componentId && els.every((e) => inside(e, p))) return p;
  }
  return null;
}

const pathIn = (info, frame) => {
  const out = [];
  for (let p = info; p && p !== frame; p = p.parent) out.push(p.parent ? p.parent.children.indexOf(p) : 0);
  return out.reverse().join('.');
};

/** Merges the drafts of copies of one component that say the same thing. Drafts outside components are returned as they are. */
export function mergeCopies(index, drafts) {
  const out = [];
  const groups = new Map();
  for (const d of drafts) {
    const frame = frameOf(d);
    if (!frame) { out.push(d); continue; }
    const ids = [...d.shapes, ...(d.container ? [d.container] : [])].map((e) => pathIn(e, frame));
    const sig = findingKey({ rule: d.rule, variant: `${d.variant}@${frame.node.componentId}`, shapeIds: ids, ...d.keyNumbers });
    let g = groups.get(sig);
    if (!g) {
      g = { items: [], slot: out.length };
      groups.set(sig, g);
      out.push(null);
    }
    g.items.push({ d, frame });
  }
  for (const g of groups.values()) {
    const frames = new Set(g.items.map((i) => i.frame));
    if (frames.size < 2) {
      for (const [k, it] of g.items.entries()) { if (k === 0) out[g.slot] = it.d; else out.push(it.d); }
      continue;
    }
    const pick = g.items.find((i) => i.frame.node.component === 'main') ?? [...g.items].sort((a, b) => (a.frame.node.id < b.frame.node.id ? -1 : a.frame.node.id > b.frame.node.id ? 1 : 0))[0];
    out[g.slot] = { ...pick.d, copies: frames.size, message: `${pick.d.message} (in ${frames.size} instances of "${cleanName(pick.frame.node)}")` };
  }
  return out;
}
