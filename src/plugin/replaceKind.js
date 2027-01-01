// SRS-26 FR-5.3, FR-3.9: `replace-with-component`. The instance is placed beside the drawn part and checked; the part is
// removed last, after the wait for the layout and only when it is still as the preview read it. A kind of checkedWrite.
import { fail, ok, pp as penpotNow } from './api10/common';
import { liveComponent } from './api10/components';
import { hashOf, readNode, withNaturalOrder } from './beautyTree';
import { readMain } from './reuseMains';
import { layers, removeCreated } from './utils';

const NEED = ['strokes', 'radius', 'parts'];
const TEXT = ['fontId', 'fontFamily', 'fontVariantId', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing',
  'textTransform', 'textDecoration', 'direction', 'align', 'verticalAlign', 'growType'];
const LOOKS = { opacity: ['opacity'], 'blend mode': ['blendMode'], 'text style': TEXT, constraints: ['constraintsHorizontal', 'constraintsVertical'] };
// what the lint read does not hold, and the user can edit after the preview
const MORE = [...Object.values(LOOKS).flat(), 'shadows', 'blur', 'exports', 'fills', 'strokes', 'hidden', 'flipX', 'flipY',
  'rotation', 'borderRadiusTopLeft', 'borderRadiusTopRight', 'borderRadiusBottomRight', 'borderRadiusBottomLeft', 'clipContent', 'tokens'];

const inside = (s, id) => {
  for (let p = s; p; p = p.parent) if (p.id === id) return true;
  return false;
};
const build = (list) => list.map((l) => l.type + (l.children?.length ?? 0)).join();
const values = (layer, keys) => JSON.stringify(keys.map((k) => layer[k]));
// how a part sits in a flex board, with what an unset setting is: one list for the writes and the read-back
const DEFAULTS = { absolute: false, horizontalSizing: 'fix', verticalSizing: 'fix', alignSelf: 'auto', zIndex: 0,
  marginType: 'simple', horizontalMargin: 0, verticalMargin: 0, topMargin: 0, rightMargin: 0, bottomMargin: 0, leftMargin: 0,
  minWidth: null, maxWidth: null, minHeight: null, maxHeight: null };
const CHILD = Object.keys(DEFAULTS);
const setting = (s, k) => s.layoutChild?.[k] ?? DEFAULTS[k];
const childOf = (s) => JSON.stringify(CHILD.map((k) => setting(s, k)));
/** How a shape sits in a flex board (also SRS-25: a move carries it to the copy). */
export const layoutOf = (s) => Object.fromEntries(CHILD.map((k) => [k, setting(s, k)]));
/** Writes only what differs; Penpot may refuse a value, as a null limit, and the read-back says whether it matters. */
export function writeLayout(shape, from) {
  for (const k of CHILD) {
    if (setting(shape, k) === from[k]) continue;
    try {
      shape.layoutChild[k] = from[k];
    } catch {
      // read back by the caller
    }
  }
}
// Penpot may not take a size limit of the component off again: the preview of a replacement names it
export const layoutLost = (shape, from) => CHILD.find((k) => (DEFAULTS[k] !== null || from[k] !== null) && setting(shape, k) !== from[k]);
// images by their id: Penpot gives a written fill back with other keys and defaults
const pictures = (l) => {
  const ids = Array.isArray(l.fills) ? l.fills.filter((f) => f.fillImage).map((f) => f.fillImage.id ?? f.fillImage.name) : [];
  return ids.length ? ids.join() : null;
};
/** The own interactions aimed at the part itself or a board inside it: their aim goes with the part. */
const aimed = (shape) => {
  const ids = new Set(layers(shape).map((l) => l.id));
  const all = Array.from(shape.interactions ?? []);
  const self = all.filter((i) => ids.has(i.action?.destination?.id));
  return { self: self.length, kept: all.filter((i) => !self.includes(i)) };
};
const gist = ({ trigger, action: a = {} }) => JSON.stringify([trigger, a.type, a.destination?.id, a.url]);
const act = ({ trigger, delay, action: a = {} }) => JSON.stringify([trigger, delay, a.type, a.destination?.id, a.url, a.animation,
  a.preserveScrollPosition, a.position, a.manualPositionLocation, a.relativeTo?.id, a.closeWhenClickOutside, a.addBackgroundOverlay, a.board?.id]);

/** The values of a layout of a board and of its tracks (also SRS-36: the places of a screen). */
const LAYOUT = ('dir wrap alignItems alignContent justifyItems justifyContent rowGap columnGap topPadding rightPadding '
  + 'bottomPadding leftPadding horizontalSizing verticalSizing').split(' ');
export const layKey = (p) => {
  const layout = p?.flex || p?.grid;
  if (!layout) return '';
  const lines = p.grid ? [p.grid.rows, p.grid.columns].map((all) => Array.from(all, (t) => [t.type, t.value])) : [];
  return JSON.stringify([...LAYOUT.map((k) => layout[k] ?? null), ...lines]);
};

// SRS-36 FR-4.7: what of each layer of a component and of its copy is compared. A value that is an object is read by
// its named fields: as JSON a stroke holds Penpot's own marks, which differ, and a shadow holds only its id, which is
// the same after an edit.
const INSIDE = ['type', 'name', 'characters', ...MORE, 'backgroundBlur', 'borderRadius', 'blocked', 'proportionLock'];
const named = (spec) => {
  const fields = spec.split(' ');
  return (o, deep = {}) => (o && typeof o === 'object' ? fields.map((k) => (deep[k] ? deep[k](o[k]) : o[k] ?? null)) : o ?? null);
};
const each = (fn) => (list) => (Array.isArray(list) ? list.map((o) => fn(o)) : list ?? null);
const stops = each(named('color opacity offset'));
const gradient = (g) => named('type startX startY endX endY width stops')(g, { stops });
const image = named('id name width height mtype keepAspectRatio');
const colour = (c) => named('color opacity id fileId refId refFile gradient image')(c, { gradient, image });
const fill = named('fillColor fillOpacity fillColorRefFile fillColorRefId fillColorGradient fillImage');
const stroke = named('strokeColor strokeColorRefFile strokeColorRefId strokeOpacity strokeStyle strokeWidth strokeWidthTop '
  + 'strokeWidthRight strokeWidthBottom strokeWidthLeft strokeAlignment strokeCapStart strokeCapEnd strokeColorGradient strokeImage');
const shadow = named('style offsetX offsetY blur spread hidden color');
const blur = named('type value hidden');
const READ = {
  fills: each((f) => fill(f, { fillColorGradient: gradient, fillImage: image })),
  strokes: each((k) => stroke(k, { strokeColorGradient: gradient, strokeImage: image })),
  shadows: each((w) => shadow(w, { color: colour })),
  blur,
  backgroundBlur: blur,
  exports: each(named('type scale suffix skipChildren')),
  tokens: (t) => Object.entries(t ?? {}).sort(),
};
const motion = named('type duration easing direction way offsetEffect');
const interaction = ({ trigger, delay, action: a = {} }) => [trigger, delay, a.type, a.destination?.id, a.url, motion(a.animation),
  a.preserveScrollPosition, a.position, named('x y')(a.manualPositionLocation), a.relativeTo?.id, a.closeWhenClickOutside,
  a.addBackgroundOverlay, a.board?.id];
// of the top layer these belong to where it stands, not to what is in it
const TOP_FREE = ['name', 'rotation', 'constraintsHorizontal', 'constraintsVertical', 'child', 'cell'];
const half = (n) => Math.round(n * 2) / 2;

/** Everything inside a shape as one text, or null: a text with two styles, or a value that cannot be read. */
export function insideOf(shape) {
  try {
    return withNaturalOrder(penpotNow(), () => {
      const list = layers(shape);
      // an aim inside is the same layer of the other tree
      const nth = new Map(list.map((l, i) => [l.id, `#${i}`]));
      const out = [];
      for (const [i, l] of list.entries()) {
        if (l.type === 'text' && ['fills', ...TEXT].some((k) => l[k] === 'mixed')) return null;
        const all = Object.entries({
          ...Object.fromEntries(INSIDE.map((k) => [k, READ[k] ? READ[k](l[k]) : l[k] ?? null])),
          box: (i ? [l.x - shape.x, l.y - shape.y, l.width, l.height] : [l.width, l.height]).map(half),
          kids: l.children?.length ?? 0,
          child: childOf(l),
          cell: l.layoutCell?.row ? [l.layoutCell.row, l.layoutCell.column, l.layoutCell.rowSpan, l.layoutCell.columnSpan] : null,
          layout: layKey(l),
          interactions: Array.from(l.interactions ?? [], (n) => interaction(n).map((v) => nth.get(v) ?? v)),
        });
        out.push(all.filter(([k]) => i || !TOP_FREE.includes(k)));
      }
      return JSON.stringify(out);
    });
  } catch {
    return null;
  }
}

/** True only when the copy is proven to hold what its original holds. Not sure is false. */
export function sameInside(copy, main) {
  const text = insideOf(copy);
  return text !== null && text === insideOf(main);
}

/** What the click compares: everything but the boxes, and the boxes. A layout moves boxes by itself. */
function print(shape) {
  // in one order always: Penpot gives the children of a flex board top-most first, unless it is told otherwise
  return withNaturalOrder(penpotNow(), () => {
    const list = layers(shape);
    const all = list.map((l) => {
      const { x, y, width, height, children, ...node } = readNode(l, { need: NEED });
      return [node, l.characters, values(l, MORE), Array.from(l.interactions ?? [], act)];
    });
    const boxes = list.map((l, i) => [i ? l.x - shape.x : l.x, i ? l.y - shape.y : l.y, l.width, l.height].map(Math.round));
    return {
      all: hashOf(JSON.stringify([all, shape.parent.id, childOf(shape)])),
      geo: hashOf(JSON.stringify(boxes)),
    };
  });
}

/** A placed instance takes the settings, the position and the name of what it stands for (also SRS-25). */
export function dressCopy(copy, parent, { settings, x, y, name }) {
  if (settings) writeLayout(copy, settings);
  // a layout places its own children; only an absolute one keeps a position
  if (!(parent.flex || parent.grid) || settings?.absolute) {
    copy.x = x;
    copy.y = y;
  }
  copy.name = name;
}

const mainOf = (component) => {
  try {
    return component.mainInstance();
  } catch {
    return null;
  }
};

/** The ids of `parts` that an interaction or a flow outside them points at: replacing them would change other layers. */
export function pointedAt(pp, parts, shapes = pp.currentPage.findShapes()) {
  const owner = new Map();
  for (const part of parts) for (const l of layers(part)) if (l.type === 'board') owner.set(l.id, part.id);
  const out = new Set();
  if (!owner.size) return out;
  const note = (boardId, from) => {
    const id = owner.get(boardId);
    if (id && !(from && inside(from, id))) out.add(id);
  };
  for (const s of shapes) for (const i of s.interactions ?? []) note(i.action?.destination?.id, s);
  for (const flow of pp.currentPage.flows ?? []) note(flow.startingBoard?.id);
  return out;
}

const STEP = 150;
const scans = new Map(); // the layers still to read, by the number of the scan: two checks can overlap
let scanned = 0;

/** READ_POINTED: asked after a check, which of its candidates have no button for this (FR-5.3). A step per message. */
export function handleReadPointed({ ids = [], from = 0 }) {
  const pp = penpotNow();
  try {
    const page = pp.currentPage;
    const id = from || (scanned += 1);
    // from board to board: asking Penpot for all layers at once holds it for half a second on a large page (NFR-1)
    if (!from) scans.set(id, { page: page.id, left: [...page.root.children] });
    if (scans.size > 4) scans.delete(scans.keys().next().value);
    const { left } = scans.get(id)?.page === page.id ? scans.get(id) : { left: [] };
    const step = [];
    while (left.length && step.length < STEP) {
      const layer = left.pop();
      step.push(layer);
      for (const child of layer.children ?? []) left.push(child);
    }
    const parts = ids.map((part) => page.getShapeById(part)).filter(Boolean);
    const found = [...pointedAt(pp, parts, step)];
    if (!left.length) scans.delete(id);
    return ok('Pointed', { ids: found, next: left.length ? id : null });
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

/** Each layer of the part with its match: layer by layer when the two are built alike, else by a name only one has. */
function pairs(oldShape, other) {
  const from = layers(oldShape);
  const to = layers(other);
  const only = (list, name) => {
    const hits = list.filter((l) => l.name === name);
    return hits.length === 1 ? hits[0] : null;
  };
  const alike = build(from) === build(to);
  return from.map((o, i) => [o, alike ? to[i] : (only(from, o.name) && only(to, o.name)) || (i ? null : to[0])]);
}

/** Penpot gives a placed layer the constraints of its new parent: only others than those can be lost by the part itself. */
const ownConstraints = (s) => {
  const usual = s.parent.type === 'group' ? 'scale' : null;
  return [[s.constraintsHorizontal, 'left'], [s.constraintsVertical, 'top']].some(([v, first]) => v && v !== (usual ?? first));
};

/** What has no match in the main, and which settings of the matched layers are not those of the main (FR-3.4). */
function differences(shape, main) {
  const unmatched = { texts: [], pictures: [], layers: [] };
  const settings = [];
  const hidden = [];
  for (const [o, n] of pairs(shape, main)) {
    for (const [prop, token] of Object.entries(o.tokens ?? {})) if (n?.tokens?.[prop] !== token) settings.push(`token on ${prop} of "${o.name}"`);
    if (o.hidden && !n?.hidden) hidden.push(String(o.name));
    if (o.type === 'text' && n?.type !== 'text') unmatched.texts.push(String(o.characters));
    else if (!n && !o.hidden) (pictures(o) ? unmatched.pictures : unmatched.layers).push(String(o.name));
    if (n) for (const [what, keys] of Object.entries(LOOKS)) if (o === shape && what === 'constraints' ? ownConstraints(o) : values(o, keys) !== values(n, keys)) settings.push(`${what} of "${o.name}"`);
  }
  return { unmatched, settings, hidden };
}

/** Writes the texts and pictures of the part into the instance; returns what to read back. */
function carry(oldShape, copy) {
  const texts = [];
  const images = [];
  for (const [o, n] of pairs(oldShape, copy)) {
    if (!n) continue;
    if (o.type === 'text') {
      if (n.type !== 'text') continue;
      n.characters = o.characters;
      texts.push([n.id, o.characters]);
    } else if (pictures(o)) {
      n.fills = o.fills;
      images.push([n.id, pictures(o)]);
    }
  }
  return { texts, images };
}

/**
 * FR-3.9: what of the part the instance does not hold, or null. A flex setting the part leaves at its default may stay as
 * the component has it (Penpot may not take a size limit off; the preview names it), but not `absolute`.
 */
function missing(pp, old, copy, made) {
  if (!copy || copy.parent.id !== old.parent.id) return 'place';
  if (copy.name !== old.name) return 'name';
  const flex = !!old.parent.flex;
  const key = flex && layoutLost(copy, layoutOf(old));
  if (key) return `flex ${key}`;
  if ((!flex || old.layoutChild.absolute) && Math.max(Math.abs(copy.x - old.x), Math.abs(copy.y - old.y)) > 1) return 'position';
  if (!made.texts.every(([id, text]) => at(pp, id)?.characters === text)) return 'text';
  if (!made.images.every(([id, ids]) => at(pp, id) && pictures(at(pp, id)) === ids)) return 'picture';
  const own = Array.from(copy.interactions ?? [], gist);
  return aimed(old).kept.every((i) => own.includes(gist(i))) ? null : 'interaction';
}

const at = (pp, id) => pp.currentPage.getShapeById(id);

export const replaceWithComponent = {
  target: 'layer',
  max: 20,
  hold: true,
  check(pp, { asset, targets = [] }) {
    const { comp } = liveComponent(asset?.id, asset?.libraryId);
    const main = comp && mainOf(comp);
    if (!main) return { reason: 'asset-gone' };
    // the preview read the main; a main changed since would place another thing than it said
    if (asset.value && asset.value !== print(main).all) return { reason: 'asset-changed' };
    // one scan of the page for all the parts of this request, and only when it is asked: a click asks after its wait
    let found;
    return { args: { component: comp, pointed: () => (found ??= pointedAt(pp, targets.map((t) => at(pp, t.id)).filter(Boolean))) } };
  },
  read(target, pp) {
    const shape = at(pp, target.id);
    return shape?.parent ? { shape, print: print(shape) } : null;
  },
  same: ({ shape, print: now }, expects) => !blocked(shape) && now.all === expects.all && now.geo === expects.geo,
  // FR-3.4: what the preview shows
  look(target, pp, { component, pointed }) {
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
        self: aimed(shape).self,
        // limits the component sets and the part does not
        limits: parent.flex ? CHILD.filter((k) => /^(min|max)/.test(k)).filter((k) => shape.layoutChild?.[k] == null && main.layoutChild?.[k] != null)
          .map((k) => k.replace(/(Width|Height)/, ' $1').toLowerCase()) : [],
        own: shape.interactions?.length ?? 0,
        inner: all.slice(1).filter((l) => l.interactions?.length).length,
        fx: all.filter((l) => l.shadows?.length || l.blur || l.exports?.length).length,
        mixed: all.filter((l) => l.type === 'text' && [l.fontSize, l.fontWeight, l.fontFamily, l.fills].includes('mixed')).map((l) => l.name),
        pointedAt: pointed().has(shape.id),
        ...differences(shape, main),
        topBoard: shape.type === 'board' && parent.id === pp.currentPage.root.id,
      };
    });
  },
  write(target, pp, { component }, expects, made) {
    withNaturalOrder(pp, () => {
      const old = at(pp, target.id);
      const parent = old.parent;
      made.page = pp.currentPage.id;
      const copy = component.instance();
      made.id = copy.id;
      if (copy.parent.id !== parent.id) parent.appendChild(copy);
      copy.setParentIndex(old.parentIndex); // beside the part
      dressCopy(copy, parent, { settings: parent.flex ? layoutOf(old) : null, x: old.x, y: old.y, name: old.name });
      Object.assign(made, carry(old, copy));
      for (const i of aimed(old).kept) copy.addInteraction(i.trigger, i.action, i.delay);
    });
  },
  wrote(target, pp, args, expects, { shape }, made) {
    made.why = missing(pp, shape, at(pp, made.id), made);
    return !made.why;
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
      const takeBack = (outcome) => (removeCreated(copy).note ? 'unknown' : outcome);
      let free = false;
      try {
        free = !args.pointed().has(target.id);
      } catch {
        // not known who points at it: the part stays
      }
      const now = go && old && free && print(old);
      // FR-3.6: in a layout both are moved and sized by Penpot while they are beside each other
      if (!now || now.all !== expects.all || !(old.parent.flex || now.geo === expects.geo)) return takeBack('skipped');
      made.why = missing(pp, old, copy, made);
      if (made.why) return takeBack('failed');
      // other parts were replaced and layers added since the write: beside the part again, then it takes its place
      copy.setParentIndex(old.parentIndex);
      if (Math.abs(copy.parentIndex - old.parentIndex) !== 1) return takeBack('failed');
      try {
        old.remove();
      } catch {
        // the read below says whether it stayed
      }
      return at(pp, target.id) ? takeBack('failed') : 'fixed';
    });
  },
};
