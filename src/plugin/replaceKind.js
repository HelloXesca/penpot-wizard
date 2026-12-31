// SRS-26 FR-5.3, FR-3.9: `replace-with-component`. The instance is placed beside the drawn part and checked; the part is
// removed last, after the wait for the layout and only when it is still as the preview read it. A kind of checkedWrite.
import { fail, ok, pp as penpotNow } from './api10/common';
import { liveComponent } from './api10/components';
import { hashOf, readNode, withNaturalOrder } from './beautyTree';
import { readMain } from './reuseMains';
import { placeInParent, removeCreated } from './utils';

const NEED = ['strokes', 'radius', 'parts'];
const CHILD = ['absolute', 'horizontalSizing', 'verticalSizing', 'alignSelf', 'zIndex'];

const layers = (s) => [s, ...Array.from(s.children ?? []).flatMap(layers)];
const inside = (s, id) => {
  for (let p = s; p; p = p.parent) if (p.id === id) return true;
  return false;
};
const build = (list) => list.map((l) => l.type + (l.children?.length ?? 0)).join();

/** What the click compares: everything but the boxes, and the boxes. A layout moves boxes by itself. */
function print(shape) {
  const all = layers(shape).map((l) => {
    const { x, y, width, height, children, ...node } = readNode(l, { need: NEED });
    return [node, l.characters, l.interactions?.length];
  });
  const boxes = layers(shape).map((l, i) => [i ? l.x - shape.x : l.x, i ? l.y - shape.y : l.y, l.width, l.height].map(Math.round));
  return {
    all: hashOf(JSON.stringify([all, shape.parent.id, CHILD.map((k) => shape.layoutChild?.[k])])),
    geo: hashOf(JSON.stringify(boxes)),
  };
}

const mainOf = (component) => {
  try {
    return component.mainInstance();
  } catch {
    return null;
  }
};

/** The ids of `parts` that an interaction or a flow outside them points at: replacing them would change other layers. */
export function pointedAt(pp, parts) {
  const owner = new Map();
  for (const part of parts) for (const l of layers(part)) if (l.type === 'board') owner.set(l.id, part.id);
  const out = new Set();
  if (!owner.size) return out;
  const note = (boardId, from) => {
    const id = owner.get(boardId);
    if (id && !(from && inside(from, id))) out.add(id);
  };
  for (const s of pp.currentPage.findShapes()) for (const i of s.interactions ?? []) note(i.action?.destination?.id, s);
  for (const flow of pp.currentPage.flows ?? []) note(flow.startingBoard?.id);
  return out;
}

/** READ_POINTED: the panel asks once after a check which of its candidates have no button for this (FR-5.3). */
export function handleReadPointed({ ids = [] }) {
  const pp = penpotNow();
  try {
    const parts = ids.map((id) => pp.currentPage.getShapeById(id)).filter(Boolean);
    return ok('Pointed', { ids: [...pointedAt(pp, parts)] });
  } catch (e) {
    return fail(String(e?.message ?? e));
  }
}

/** FR-5.3: a part in a grid, locked, flipped or rotated is never replaced, nor a main component: its copies need it. */
const blocked = (s) => {
  if (s.parent?.grid) return 'grid';
  if (s.blocked) return 'locked';
  if (s.isComponentMainInstance?.()) return 'main';
  return !s.parent || s.flipX || s.flipY || (s.rotation ?? 0) % 360 !== 0 ? 'rotated' : null;
};

/** Layer by layer when the two are built alike, else by a layer name only one has on each side (R-5). */
function carry(oldShape, copy) {
  const from = layers(oldShape);
  const to = layers(copy);
  const only = (list, name) => {
    const hits = list.filter((l) => l.name === name);
    return hits.length === 1 ? hits[0] : null;
  };
  const alike = build(from) === build(to);
  const texts = [];
  from.forEach((o, i) => {
    const n = alike ? to[i] : o.type === 'text' && only(from, o.name) && only(to, o.name);
    if (!n) return;
    if (o.type === 'text' && n.type === 'text') {
      n.characters = o.characters;
      texts.push([n.id, o.characters]);
    } else if (Array.isArray(o.fills) && o.fills.some((f) => f.fillImage)) n.fills = o.fills;
  });
  return texts;
}

const at = (pp, id) => pp.currentPage.getShapeById(id);

/** Puts `shape` at `parentIndex` of its parent; placeInParent counts from the front in a flex board. */
const putAtIndex = (parent, shape, parentIndex) => {
  const count = parent.children.length - (shape.parent?.id === parent.id ? 1 : 0);
  placeInParent(parent, shape, parent.flex ? count - parentIndex : parentIndex);
};

export const replaceWithComponent = {
  target: 'layer',
  max: 20,
  hold: true,
  check(pp, { asset }) {
    const { comp } = liveComponent(asset?.id, asset?.libraryId);
    const main = comp && mainOf(comp);
    if (!main) return { reason: 'asset-gone' };
    // the preview read the main; a main changed since would place another thing than it said
    if (asset.value && asset.value !== print(main).all) return { reason: 'asset-changed' };
    return { args: { component: comp } };
  },
  read(target, pp) {
    const shape = at(pp, target.id);
    return shape?.parent ? { shape, print: print(shape) } : null;
  },
  same: ({ shape, print: now }, expects) => !blocked(shape) && now.all === expects.all && now.geo === expects.geo,
  // FR-3.4: what the preview shows
  look(target, pp, { component }) {
    return withNaturalOrder(pp, () => {
      const shape = at(pp, target.id);
      const main = mainOf(component);
      const all = layers(shape);
      const parent = shape.parent;
      let inMain = false;
      for (let p = parent; p; p = p.parent) inMain ||= !!p.isComponentMainInstance?.();
      return {
        expects: print(shape),
        part: readMain(shape),
        main: readMain(main),
        mainHash: print(main).all,
        parent: parent.flex ? 'flex' : parent.grid ? 'grid' : null,
        inMain,
        name: String(shape.name),
        blocked: blocked(shape),
        own: shape.interactions?.length ?? 0,
        inner: all.slice(1).filter((l) => l.interactions?.length).length,
        fx: all.filter((l) => l.shadows?.length || l.blur || l.exports?.length).length,
        mixed: all.filter((l) => l.type === 'text' && [l.fontSize, l.fontWeight, l.fontFamily, l.fills].includes('mixed')).map((l) => l.name),
        pointedAt: pointedAt(pp, [shape]).has(shape.id),
        topBoard: shape.type === 'board' && parent.id === pp.currentPage.root.id,
      };
    });
  },
  write(target, pp, { component }, expects, made) {
    withNaturalOrder(pp, () => {
      const old = at(pp, target.id);
      const parent = old.parent;
      made.page = pp.currentPage.id;
      made.index = old.parentIndex;
      const copy = component.instance();
      made.id = copy.id;
      putAtIndex(parent, copy, made.index);
      if (parent.flex) for (const k of CHILD) copy.layoutChild[k] = old.layoutChild[k];
      if (!parent.flex || old.layoutChild.absolute) {
        copy.x = old.x;
        copy.y = old.y;
      }
      copy.name = old.name;
      made.texts = carry(old, copy);
      for (const i of old.interactions ?? []) copy.addInteraction(i.trigger, i.action, i.delay);
    });
  },
  wrote(target, pp, args, expects, { shape }, made) {
    const copy = at(pp, made.id);
    return !!copy && copy.parent.id === shape.parent.id && copy.name === shape.name
      && made.texts.every(([id, text]) => at(pp, id)?.characters === text)
      && (copy.interactions?.length ?? 0) >= (shape.interactions?.length ?? 0);
  },
  /** Takes the instance away again; false when it stays. */
  restore(target, pp, before, made) {
    if (!made.id) return true;
    // Penpot ignores a write to a page that is not open
    if (pp.currentPage.id !== made.page) return false;
    return !removeCreated(at(pp, made.id)).note;
  },
  settle(target, pp, args, expects, made, go) {
    if (pp.currentPage.id !== made.page) return 'unknown';
    return withNaturalOrder(pp, () => {
      const old = at(pp, target.id);
      const copy = at(pp, made.id);
      const now = go && old && copy && print(old);
      // FR-3.6: in a layout both are moved and sized by Penpot while they are beside each other
      if (!now || now.all !== expects.all || !(old.parent.flex || now.geo === expects.geo) || copy.parent.id !== old.parent.id) {
        return removeCreated(copy).note ? 'unknown' : 'skipped';
      }
      try {
        old.remove();
      } catch {
        // the read below says whether it stayed
      }
      if (at(pp, target.id)) return removeCreated(copy).note ? 'unknown' : 'failed';
      if (copy.parentIndex !== made.index) putAtIndex(copy.parent, copy, made.index);
      return 'fixed';
    });
  },
};
