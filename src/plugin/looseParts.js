// SRS-42: a layer that lies on the page over a screen, but not in it. Reads only, never writes (FR-3.1).
import { withNaturalOrder } from './beautyTree';
import { foreignIn } from './api10/ownShapes';

const NAMED = 5; // as many as any answer lists; the names of the rest are not read
const LEAF = new Set(['rectangle', 'ellipse', 'text', 'path', 'image']);
// NFR-3: every property of a Penpot shape is a slow read (SRS-15 S-3), so each is read once, and no layer of a screen
const hidden = (s) => {
  const h = s.hidden;
  return h === true || (h === undefined && s.visible === false);
};
const boxOf = (s) => ({ x: s.x, y: s.y, width: s.width, height: s.height });
const large = (s) => s.width >= 320 && s.height >= 480;
const middleIn = (s, b) => {
  const x = s.x + s.width / 2;
  const y = s.y + s.height / 2;
  return x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height;
};

/** The ids of the mains and of all that holds one: from the components, not from the layers of a screen. */
function holders(penpot) {
  const held = new Set();
  for (const c of penpot.library?.local?.components ?? []) {
    try {
      for (let s = c.mainInstance(); s; s = s.parent) {
        const id = s.id;
        if (held.has(id)) break;
        held.add(id);
      }
    } catch {
      // a component without its main holds nothing here
    }
  }
  return held;
}

/** How many large boards lie right inside each board: from the boards of the page, not from a screen's children. */
function largeInside(page) {
  const out = new Map();
  for (const o of page.findShapes({ type: 'board' })) {
    if (o.width < 320 || o.height < 480) continue;
    const id = o.parent?.id;
    out.set(id, (out.get(id) ?? 0) + 1);
  }
  return out;
}

/**
 * Those of `ids` that are loose, with the screens below each (at most 2, the upper first; `more` counts the rest).
 * `own`: a Drawer's board, a screen whatever it holds, and the only one that is given back. `only`: the one board that
 * is checked; it may hold large boards, but a main or a copy is still no screen. `inner`: layers made inside the parts that `ids` does not hold.
 * @returns {{ id: string, name: string, screens: { id: string, name: string }[], more: number }[]}
 */
export function looseParts(penpot, ids, own, only, inner = []) {
  if (!ids.size) return [];
  try {
    const kids = withNaturalOrder(penpot, () => Array.from(penpot.currentPage.root.children)); // bottom first
    const boards = [];
    const parts = [];
    for (const s of kids) {
      const id = s.id;
      const type = s.type;
      if ((type !== 'board' && !ids.has(id)) || hidden(s)) continue;
      (type === 'board' ? boards : parts).push({ s, id, type });
    }
    if (!parts.length) return [];
    const box = (b) => (b.box ??= boxOf(b.s));
    let mains;
    const holds = (id) => (mains ??= holders(penpot)).has(id);
    let nested;
    const screens = new Map();
    const isScreen = (b) => {
      if (!screens.has(b.id)) {
        screens.set(b.id, b.id === own || (!b.s.isComponentInstance?.() && !holds(b.id)
          // not a backdrop or a section
          && (b.id === only || ((nested ??= largeInside(penpot.currentPage)).get(b.id) ?? 0)
            + boards.filter((o) => o !== b && large(box(o)) && middleIn(box(o), box(b))).length < 2)));
      }
      return screens.get(b.id);
    };
    const mine = boards.filter((b) => b.id === own);
    const made = new Set([...ids, ...inner]);
    const named = (b) => ({ id: b.id, name: (b.name ??= b.s.name) });
    const out = [];
    for (const { s, id, type } of parts) {
      const at = boxOf(s);
      const below = boards.filter((b) => {
        if (only && b.id !== only) return false;
        const under = box(b);
        return at.width <= under.width && at.height <= under.height && middleIn(at, under)
          && !(b.turned ??= !!b.s.rotation) && isScreen(b);
      }).reverse();
      // last: only a group or the like is read inside
      if (!below.length || holds(id) || (!LEAF.has(type) && foreignIn(s, made) !== null)) continue;
      out.push({
        id,
        name: out.length < NAMED ? s.name : '',
        screens: (mine.length ? mine : below).slice(0, 2).map(named),
        more: mine.length ? 0 : Math.max(0, below.length - 2),
      });
    }
    return out;
  } catch {
    return [];
  }
}
