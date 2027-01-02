// SRS-42: a layer that lies on the page over a screen, but not in it. Reads only, never writes (FR-3.1).
import { withNaturalOrder } from './beautyTree';
import { foreignIn, holdsMain } from './api10/ownShapes';

const hidden = (s) => s.hidden === true || s.visible === false;
const large = (s) => s.type === 'board' && s.width >= 320 && s.height >= 480;
const middleIn = (s, b) => {
  const x = s.x + s.width / 2;
  const y = s.y + s.height / 2;
  return x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height;
};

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
    const boards = kids.filter((b) => b.type === 'board' && !hidden(b));
    // a board is read inside only when a part lies over it, and once
    const screens = new Map();
    const isScreen = (b) => {
      if (!screens.has(b.id)) {
        screens.set(b.id, b.id === own || (!b.isComponentInstance?.() && !holdsMain(b)
          // not a backdrop or a section
          && (b.id === only || Array.from(b.children ?? []).filter(large).length + boards.filter((o) => o !== b && large(o) && middleIn(o, b)).length < 2)));
      }
      return screens.get(b.id);
    };
    const mine = boards.filter((b) => b.id === own);
    const made = new Set([...ids, ...inner]);
    return kids.flatMap((s) => {
      if (!ids.has(s.id) || s.type === 'board' || hidden(s)) return [];
      const below = boards.filter((b) => (!only || b.id === only) && !b.rotation
        && s.width <= b.width && s.height <= b.height && middleIn(s, b) && isScreen(b)).reverse();
      // last: these two read what is inside the part
      if (!below.length || holdsMain(s) || foreignIn(s, made) !== null) return [];
      return [{
        id: s.id,
        name: s.name,
        screens: (mine.length ? mine : below).slice(0, 2).map((b) => ({ id: b.id, name: b.name })),
        more: mine.length ? 0 : Math.max(0, below.length - 2),
      }];
    });
  } catch {
    return [];
  }
}
