// SRS-42: a layer that lies on the page over a screen, but not in it. Reads only, never writes (FR-3.1).
import { withNaturalOrder } from './beautyTree';
import { foreignIn } from './api10/ownShapes';

const NAMED = 5; // as many as any answer lists; the names of the rest are not read
const LEAF = new Set(['rectangle', 'ellipse', 'text', 'path', 'image']);
// NFR-3: every property of a Penpot shape is a slow read (SRS-15 S-3), so each is read once, and no layer of a screen
export const short = (name) => (name.length > 40 ? `${name.slice(0, 37)}...` : name);
export const hidden = (s) => {
  const h = s.hidden;
  return h === true || (h === undefined && s.visible === false);
};
// each side is read when first asked for, and once
const boxOf = (s) => {
  let x, y, width, height;
  return {
    get x() { return (x ??= s.x); },
    get y() { return (y ??= s.y); },
    get width() { return (width ??= s.width); },
    get height() { return (height ??= s.height); },
  };
};
const overlap = (a, b) => a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;
export const large = (s) => s.width >= 320 && s.height >= 480;
export const middleIn = (s, b) => {
  const x = s.x + s.width / 2;
  const y = s.y + s.height / 2;
  return x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height;
};

// A main component is a board (a shape or a text becomes one; tried in Penpot), so only boards are asked for one
const isMain = (s) => s.isComponentMainInstance?.() === true;
const mainBelow = (s) => Array.from(s.children ?? []).some((c) => (c.type === 'board' && isMain(c)) || mainBelow(c));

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
    const rootId = penpot.currentPage.root.id;
    const top = new Map(); // id of a board directly on the page, hidden too
    for (const s of kids) {
      const id = s.id;
      const type = s.type;
      if (type !== 'board' && !ids.has(id)) continue;
      const entry = { s, id, type };
      if (type === 'board') top.set(id, entry);
      if (!hidden(s)) (type === 'board' ? boards : parts).push(entry);
    }
    if (!parts.length) return [];
    const box = (b) => (b.box ??= boxOf(b.s));
    // the boards of the page, from one call: no layer of a screen is read for them
    let every;
    const deep = () => (every ??= Array.from(penpot.currentPage.findShapes({ type: 'board' }), (s) => {
      const id = s.id;
      return top.get(id) ?? { s, id };
    }).filter((o) => o.id !== rootId && !top.has(o.id)));
    // the board directly on the page that holds a board further down
    const pageBoard = (o) => {
      for (let p = o.s.parent; p; p = p.parent) {
        const id = p.id;
        if (top.has(id)) return id;
      }
      return null;
    };
    // only a board that meets the screen's box is asked: a main wholly outside the box of its screen is not seen
    const holds = (b) => isMain(b.s) || deep().some((o) => overlap(box(o), box(b))
      && (o.main ??= isMain(o.s)) && (o.at ??= pageBoard(o)) === b.id);
    // how many large boards lie right inside each board
    let nested;
    const largeInside = () => {
      if (!nested) {
        nested = new Map();
        for (const o of deep()) {
          if (!large(box(o))) continue;
          const id = o.s.parent?.id;
          nested.set(id, (nested.get(id) ?? 0) + 1);
        }
      }
      return nested;
    };
    const screens = new Map();
    const isScreen = (b) => {
      if (!screens.has(b.id)) {
        screens.set(b.id, b.id === own || (!b.s.isComponentInstance?.()
          // not a backdrop or a section
          && (b.id === only || (largeInside().get(b.id) ?? 0)
            + boards.filter((o) => o !== b && large(box(o)) && middleIn(box(o), box(b))).length < 2)
          && !holds(b)));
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
      if (!below.length || (!LEAF.has(type) && (foreignIn(s, made) !== null || mainBelow(s)))) continue;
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
