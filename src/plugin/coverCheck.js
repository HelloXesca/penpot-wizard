// SRS-44 FR-2: a write that puts a large solid layer over a screen's older layers, or a board over a screen. Reads only.
import { pp } from './api10/common';
import { turnCreated } from './api10/touched';
import { withNaturalOrder } from './beautyTree';
import { hidden, large, middleIn, short } from './looseParts';
import { box, freePlace } from './pageSummary';

const MADE = 50; // NFR-2
const said = new Set(); // FR-2.5: screens named in this turn

export const beginCoverTurn = () => said.clear();

export const within = (a, b) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.width <= b.x + b.width + 1 && a.y + a.height <= b.y + b.height + 1;

const named = (s) => ({ id: s.id, name: short(s.name) });
const solid = (v) => (v ?? 1) >= 0.99;
const shared = (a, al, b, bl) => Math.max(0, Math.min(a + al, b + bl) - Math.max(a, b));

/** The screen below a new board on the page, or null. Not a screen: a small board, and one that the new one holds. */
function under(s, boards, own) {
  const a = s.bounds;
  return large(a) && boards().find((o) => {
    if (o.type !== 'board' || own.has(o.id) || said.has(o.id) || hidden(o)) return false;
    const b = o.bounds;
    const backdrop = within(b, a) && Math.max(a.width - b.width, a.height - b.height) >= 1;
    return large(b) && !backdrop && (middleIn(a, b) || middleIn(b, a)) && o.children.length;
  });
}

/** How many older layers of `screen` lie wholly below the new layer `s`, when they are at least 3 and half of all. */
function below(s, screen, own) {
  if (!solid(s.opacity) || !Array.from(s.fills).some((f) => solid(f.fillOpacity) && !f.fillColorGradient?.stops.some((t) => !solid(t.opacity)))) return 0;
  const a = s.bounds;
  const b = screen.bounds;
  if (shared(a.x, a.width, b.x, b.width) * shared(a.y, a.height, b.y, b.height) * 2 < b.width * b.height) return 0;
  const kids = withNaturalOrder(pp(), () => Array.from(screen.children)); // bottom first
  const id = s.id;
  let older = 0;
  let count = 0;
  let above = false;
  for (const k of kids) {
    if (k.id === id) above = true;
    else if (!own.has(k.id) && !hidden(k)) {
      older += 1;
      if (!above && within(k.bounds, a)) count += 1;
    }
  }
  return count >= 3 && count * 2 >= older ? count : 0;
}

/** { covered?, over?, free? } for the layers a write made, or {}. `inner`: layers made inside them. */
export function covered(made, inner = []) {
  const out = {};
  try {
    const page = pp().currentPage;
    const { root } = page;
    const rootId = root.id;
    const own = new Set([...turnCreated(), ...made, ...inner]);
    let top;
    const boards = () => (top ??= Array.from(root.children));
    const hit = (key, s, screen, count) => {
      said.add(screen.id);
      out[key] = { ...named(s), count, screen: named(screen) };
    };
    for (const id of made.slice(0, MADE)) {
      const s = page.getShapeById(id);
      const type = s?.type;
      if ((type !== 'board' && type !== 'rectangle') || hidden(s)) continue;
      const parent = s.parent;
      if (parent?.id === rootId) {
        const screen = !out.over && type === 'board' && under(s, boards, own);
        if (screen) hit('over', s, screen);
      } else if (!out.covered && parent?.type === 'board' && !said.has(parent.id) && parent.parent?.id === rootId) {
        const count = below(s, parent, own);
        if (count) hit('covered', s, parent, count);
      }
    }
    if (out.over || out.covered) out.free = freePlace(boards().map(box));
  } catch {
    // no note, and the write stays as it is
  }
  return out;
}
