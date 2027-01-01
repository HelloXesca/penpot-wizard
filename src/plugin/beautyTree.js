// Reads Penpot shapes into the plain node tree the beauty lint works on (SRS-15 FR-1.1, FR-1.3, FR-19.8).
// Runs in the plugin realm (the engine itself runs in the panel): touches `penpot` shapes only through reads. Every read is a round trip (S-3), so each
// property is read only when a rule needs it.
import { TOKEN_PROPS, TOKEN_VALUE_TYPES, typesOf } from '../utils/tokenProps';
import { connectedLibraries } from './api10/common';
import { openDetaches } from './api10/detached';
import { typographyOf } from './projectAssets';

const OPAQUE_OPACITY = 0.9;
const MAX_CONTEXT_CHILDREN = 300;
const MAX_CHAIN_STEPS = 40;
const SHADOW_MIN_OPACITY = 0.04;
const MAX_LIBRARY_ITEMS = 500;
const MAX_LIBRARIES = 10;
const MAX_TYPOGRAPHIES = 200;
const HEX = /^#?([0-9a-f]{6})$/i;

/** Run `fn` with penpot.flags.naturalChildOrdering = true (children bottom first), then restore it. */
export function withNaturalOrder(pp, fn) {
  const flags = pp?.flags;
  const has = !!flags && 'naturalChildOrdering' in flags;
  const previous = has ? flags.naturalChildOrdering : undefined;
  try {
    if (has) flags.naturalChildOrdering = true;
    return fn();
  } finally {
    if (has) flags.naturalChildOrdering = previous;
  }
}

const num = (v) => (v === 'mixed' || v == null ? NaN : parseFloat(v));
const orNull = (v) => (Number.isFinite(v) ? v : null);

const hexOf = (value) => {
  const v = typeof value === 'string' ? value.trim() : '';
  const m = HEX.exec(v);
  if (m) return m[1].toLowerCase();
  const s = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(v);
  return s ? (s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toLowerCase() : null;
};

function toPaints(fills) {
  if (!Array.isArray(fills)) return [];
  return fills.map((f) => {
    if (f?.fillImage) return { kind: 'image' };
    if (f?.fillColorGradient) return { kind: 'gradient' };
    const hex = hexOf(f?.fillColor);
    if (!hex) return { kind: 'unknown' };
    const o = Number.isFinite(f.fillOpacity) ? Math.max(0, Math.min(1, f.fillOpacity)) : 1;
    return { kind: 'solid', color: '#' + hex, opacity: o, ...(f.fillColorRefId ? { refId: String(f.fillColorRefId) } : {}) };
  });
}

/** FNV-1a, 32 bit. */
export function hashOf(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

const MAX_COMMANDS = 400;

/** SRS-26 FR-1.5: the drawing of a path, the same wherever it sits. */
function pathSigOf(get, x, y) {
  const list = Array.from(get('commands', null) ?? []);
  if (!list.length) return hashOf(String(get('d', '') ?? ''));
  const out = list.slice(0, MAX_COMMANDS).map((c) => c.command + Object.entries(c.params ?? {}).map(([k, v]) => {
    const n = typeof v === 'number' ? Math.round((v - (/^(c[12])?x$/.test(k) ? x : /^(c[12])?y$/.test(k) ? y : 0)) * 10) / 10 : v;
    return `${k}${n}`;
  }).join());
  return hashOf(out.join(';') + list.length);
}

/** One shape -> one node, without children. Never throws. */
export function readNode(shape, { need = [], parentHasLayout = false, light = false } = {}) {
  const needs = need instanceof Set ? need : new Set(need);
  const get = (k, d) => {
    try {
      const v = shape[k];
      return v === undefined ? d : v;
    } catch {
      return d;
    }
  };
  const group = (fn) => {
    try {
      fn();
    } catch {
      /* a failed read keeps the defaults */
    }
  };
  const type = get('type', '');
  const rotation = Number.isFinite(get('rotation', 0)) ? get('rotation', 0) : 0;
  let box = { x: get('x', NaN), y: get('y', NaN), width: get('width', NaN), height: get('height', NaN) };
  if (rotation % 180 !== 0) {
    const b = get('bounds', null);
    if (b && [b.x, b.y, b.width, b.height].every(Number.isFinite)) box = { x: b.x, y: b.y, width: b.width, height: b.height };
  }
  const rawFills = get('fills', []);
  const opacity = get('opacity', 1);
  const node = {
    id: get('id', ''),
    name: String(get('name', '')),
    type,
    ...box,
    hidden: get('hidden', false) === true || get('visible', true) === false,
    opacity: Number.isFinite(opacity) ? opacity : 1,
    rotation,
    blendMode: get('blendMode', 'normal') || 'normal',
    fills: toPaints(rawFills),
    opaque: false,
    content: false,
    clip: type === 'board' ? get('clipContent', true) !== false : false,
    children: [],
  };
  const arr = Array.isArray(rawFills) ? rawFills : [];
  const hasImage = type === 'image' || arr.some((f) => f?.fillImage);
  node.opaque =
    type !== 'text' && type !== 'group' &&
    (hasImage || arr.some((f) => (Number.isFinite(f?.fillOpacity) ? f.fillOpacity : 1) >= OPAQUE_OPACITY && !!(f?.fillColor || f?.fillImage || f?.fillColorGradient)));
  node.content = type === 'text' || hasImage;
  // strokes, and (SRS-28 FR-1.4) the shadows that can be seen; also read on a context shape when Q-11 or Q-12 runs: its edge may separate it from a card
  const edges = () => {
    if (needs.has('strokes') && type !== 'text' && type !== 'group') {
      group(() => {
        const out = [];
        for (const [i, s] of Array.from(get('strokes', []) ?? []).slice(0, 4).entries()) {
          const width = Number(s?.strokeWidth);
          if (!(width > 0)) continue;
          const hex = hexOf(s.strokeColor);
          const link = !needs.has('reuse') ? {} : {
            i,
            ...(s.strokeColorRefId ? { refId: String(s.strokeColorRefId) } : {}),
            ...(s.strokeColorGradient ? { kind: 'gradient' } : {}),
          };
          out.push({ color: hex ? '#' + hex : null, opacity: Number.isFinite(s.strokeOpacity) ? s.strokeOpacity : 1, width, ...link });
        }
        if (out.length) node.strokes = out;
      });
    }
    // SRS-28 FR-1.4: the shadows that can be seen, only on boards and rectangles (the shapes Q-11 and Q-12 take for a card)
    if (needs.has('shadows') && (type === 'board' || type === 'rectangle')) {
      group(() => {
        const out = [];
        for (const s of Array.from(get('shadows', []) ?? []).slice(0, 4)) {
          if (!s || s.hidden === true) continue;
          const alpha = Number.isFinite(s.color?.opacity) ? s.color.opacity : 1;
          const size = [s.blur, s.spread, s.offsetX, s.offsetY].reduce((a, v) => a + (Number.isFinite(v) ? Math.abs(v) : 0), 0);
          if (alpha < SHADOW_MIN_OPACITY || !(size > 0)) continue;
          out.push({ inner: s.style === 'inner-shadow' });
        }
        if (out.length) node.shadows = out;
      });
    }
  };
  if (light) {
    if (needs.has('shadows')) edges();
    return node;
  }

  if (type === 'text') {
    group(() => {
      const raw = {};
      for (const k of ['fills', 'fontSize', 'fontWeight', 'lineHeight', 'align', 'verticalAlign']) raw[k] = k === 'fills' ? rawFills : get(k, null);
      const mixedKeys = Object.keys(raw).filter((k) => raw[k] === 'mixed');
      if (mixedKeys.length) {
        node.mixed = true;
        if (mixedKeys.includes('fontSize') || mixedKeys.includes('lineHeight')) node.mixedLines = true;
        if (typeof shape.getRange === 'function') {
          try {
            const r = shape.getRange(0, 1);
            for (const k of mixedKeys) if (r && r[k] !== undefined && r[k] !== 'mixed') raw[k] = r[k];
          } catch {
            /* stays mixed */
          }
        }
        node.fills = toPaints(raw.fills);
        const size = num(raw.fontSize);
        if (raw.fills === 'mixed' || !Number.isFinite(size)) node.mixedUnknown = true;
      }
      node.growType = get('growType', 'fixed');
      node.align = ['left', 'center', 'right', 'justify'].includes(raw.align) ? raw.align : null;
      node.verticalAlign = ['top', 'center', 'bottom'].includes(raw.verticalAlign) ? raw.verticalAlign : null;
      node.fontSize = orNull(num(raw.fontSize));
      const w = raw.fontWeight;
      node.fontWeight = w === 'mixed' || w == null ? null : w === 'bold' ? 700 : w === 'normal' ? 400 : orNull(num(w)) ?? 400;
      node.lineHeight = orNull(num(raw.lineHeight));
      const chars = String(get('characters', '') ?? '');
      node.characters = chars.slice(0, 40);
      node.charCount = chars.length;
      if (needs.has('typo')) {
        const one = (k) => { const v = get(k, null); return v === 'mixed' ? null : v; };
        node.fontFamily = one('fontFamily');
        node.fontStyle = one('fontStyle');
        node.letterSpacing = orNull(num(one('letterSpacing')));
        const textCase = get('textTransform', null);
        node.textTransform = textCase === 'mixed' ? null : textCase ?? 'none';
      }
    });
    if (needs.has('textBounds')) {
      group(() => {
        const tb = get('textBounds', null);
        node.textBounds = tb && [tb.x, tb.y, tb.width, tb.height].every(Number.isFinite) && tb.width > 0 && tb.height > 0
          ? { x: tb.x, y: tb.y, width: tb.width, height: tb.height }
          : null;
      });
    }
  }

  if (type === 'board') {
    group(() => {
      const flex = get('flex', null);
      const grid = flex ? null : get('grid', null);
      const l = flex || grid;
      if (!l) return;
      const side = (k, fallback) => (Number.isFinite(l[k]) ? l[k] : Number.isFinite(l[fallback]) ? l[fallback] : 0);
      node.layout = flex ? 'flex' : 'grid';
      if (flex) node.dir = l.dir;
      node.alignItems = l.alignItems;
      node.justifyContent = l.justifyContent;
      node.rowGap = Number.isFinite(l.rowGap) ? l.rowGap : 0;
      node.columnGap = Number.isFinite(l.columnGap) ? l.columnGap : 0;
      node.paddingTop = side('topPadding', 'verticalPadding');
      node.paddingRight = side('rightPadding', 'horizontalPadding');
      node.paddingBottom = side('bottomPadding', 'verticalPadding');
      node.paddingLeft = side('leftPadding', 'horizontalPadding');
    });
  }
  if (parentHasLayout) group(() => { node.absolute = get('layoutChild', null)?.absolute === true; });

  {
    group(() => {
      if (typeof shape.isComponentInstance === 'function' && shape.isComponentInstance()) {
        node.component = typeof shape.isComponentMainInstance === 'function' && shape.isComponentMainInstance() ? 'main' : 'copy';
        node.componentRoot = typeof shape.isComponentRoot === 'function' && shape.isComponentRoot() === true;
      }
    });
  }
  if (type === 'group') group(() => { if (typeof shape.isMask === 'function' && shape.isMask()) node.masked = true; });
  if (needs.has('parts')) {
    // FR-1.5: two gradients are alike only with the same stops
    group(() => {
      (Array.isArray(rawFills) ? rawFills : []).forEach((f, i) => {
        const g = f?.fillColorGradient;
        if (g && node.fills[i]) node.fills[i].grad = [g.type, ...Array.from(g.stops ?? [], (s) => [s.color, s.opacity, s.offset])];
      });
    });
    if (type === 'path' || type === 'boolean' || type === 'svg-raw') group(() => { node.pathSig = pathSigOf(get, node.x, node.y); });
    if (type === 'group' || type === 'board') {
      group(() => {
        if (get('blocked', false) === true) node.locked = true;
        if (get('flipX', false) === true || get('flipY', false) === true) node.flipped = true;
      });
    }
  }
  if (needs.has('radius')) group(() => { node.borderRadius = orNull(num(get('borderRadius', NaN))); });
  // SRS-26 R-6 reports a radius only where the four corners are equal
  if (needs.has('corners') && (type === 'board' || type === 'rectangle')) {
    group(() => {
      const corners = TOKEN_PROPS.radius.attrs.map((k) => get(k, null)).filter(Number.isFinite);
      if (corners.some((v) => v !== corners[0])) node.cornersDiffer = true;
    });
  }
  edges();
  if (needs.has('tokens') && type !== 'group') {
    group(() => {
      const t = get('tokens', null);
      const names = t ? Object.keys(t).filter((k) => typeof t[k] === 'string' && t[k]) : [];
      if (names.length) node.tokens = names;
    });
  }
  if (node.componentRoot === true) {
    group(() => { if (typeof shape.component === 'function') node.componentId = shape.component()?.id ?? null; });
  }
  return node;
}

const isHexColour = (v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null);

const colourOf = (c) => ({
  id: c.id, name: String(c.name ?? ''), color: isHexColour(c.color), opacity: Number.isFinite(c.opacity) ? c.opacity : 1,
});

// SRS-26 FR-1.10: what R-1 (colours) and R-6 (numbers) compare with besides the open file's colours. `themed`: the
// value can change with a theme, or another set has a token of this name.
function activeTokens(pp) {
  const colourTokens = [];
  const valueTokens = [];
  const names = new Map();
  const catalog = pp.library?.local?.tokens;
  for (const set of Array.from(catalog?.sets ?? [])) {
    for (const t of Array.from(set.tokens ?? [])) {
      const name = String(t.name ?? '');
      names.set(name, (names.get(name) ?? 0) + 1);
      if (!set.active) continue;
      if (t.type === 'color') {
        const hex = hexOf(t.resolvedValue);
        if (hex && colourTokens.length < MAX_LIBRARY_ITEMS) colourTokens.push({ id: t.id, name, value: '#' + hex });
      } else if (TOKEN_VALUE_TYPES.includes(t.type)) {
        const value = Number(t.resolvedValue);
        if (Number.isFinite(value) && valueTokens.length < MAX_LIBRARY_ITEMS) valueTokens.push({ id: t.id, name, type: t.type, value });
      }
    }
  }
  const themes = Array.from(catalog?.themes ?? []).length > 0;
  return { colourTokens, valueTokens: valueTokens.map((t) => ({ ...t, themed: themes || names.get(t.name) > 1 })) };
}

const typographiesOf = (lib) => Array.from(lib.typographies ?? []).slice(0, MAX_TYPOGRAPHIES).map(typographyOf);

/** Whether there is a text style to compare with: without one the texts are not read for it. */
function hasTypography(pp) {
  try {
    return [pp.library.local, ...connectedLibraries().slice(0, MAX_LIBRARIES)].some((l) => l.typographies?.length);
  } catch {
    return false;
  }
}

const libraryColoursOf = (lib) => {
  try {
    return {
      id: lib.id,
      name: String(lib.name ?? ''),
      colours: Array.from(lib.colors ?? []).slice(0, MAX_LIBRARY_ITEMS).map((c) => ({ ...colourOf(c), path: String(c.path ?? '') })),
      ...(lib.typographies?.length ? { typographies: typographiesOf(lib) } : {}),
    };
  } catch {
    return { id: lib.id, name: String(lib.name ?? ''), failed: true };
  }
};

function chainOf(shape) {
  const out = [];
  let p = shape;
  for (let i = 0; i < MAX_CHAIN_STEPS && p; i += 1) {
    out.push(p);
    p = p.parent ?? null;
  }
  return out;
}

/**
 * Builds the tree for the lint. Targets: `shapeIds`, else the selection (unless scope is 'page'),
 * else the page. A selection is read in full, its ancestors as `chain`, their other children as
 * `context` (box only, children never read): FR-19.8.
 */
export function buildLintTree(pp, opts = {}) {
  const run = createRead(pp, opts);
  return run.finish(withNaturalOrder(pp, () => {
    run.sliceStart();
    let step;
    do step = run.walk.next();
    while (!step.done);
    return step.value;
  }));
}

/**
 * SRS-15 NFR-2: the same read in slices, with `pause` between them so that Penpot stays usable. The child order is
 * natural only while a slice runs. Throws when another page is shown after a pause. Without `pause` it is one slice.
 */
export async function buildLintTreeSteps(pp, opts = {}, { pause, sliceMs = 40 } = {}) {
  const run = createRead(pp, opts);
  const { now = Date.now } = opts;
  const pageId = pp.currentPage.id;
  for (;;) {
    const step = withNaturalOrder(pp, () => {
      const start = now();
      run.sliceStart();
      let next;
      do next = run.walk.next();
      while (!next.done && (!pause || now() - start < sliceMs));
      run.sliceEnd();
      return next;
    });
    if (step.done) return run.finish(step.value);
    await pause();
    if (pp.currentPage?.id !== pageId) throw new Error('The page changed while it was read');
  }
}

// The read as a walk that yields after each shape. The budget counts reading time only, from the moment the children
// of the page are fetched, and it cuts nothing before `minShapes` shapes are read.
function createRead(pp, { shapeIds, scope = 'auto', need = [], libraries = false, maxShapes = 4000, maxDepth = 30, readBudgetMs = 120, minShapes = 0, now = Date.now }) {
  const page = pp?.currentPage;
  if (!page) throw new Error('No current page');
  const needs = new Set(need);
  if (needs.has('typo') && !hasTypography(pp)) needs.delete('typo');
  // read once: R-6 needs the four corners only when there is a radius token to compare with
  let tokens = { colourTokens: [], valueTokens: [] };
  if (needs.has('reuse')) try { tokens = activeTokens(pp); } catch { /* none */ }
  if (needs.has('radius') && tokens.valueTokens.some((t) => t.type === 'borderRadius')) needs.add('corners');
  const t0 = now();
  const rootShape = page.root;
  const rootId = rootShape?.id;

  let kind = 'page';
  let targets = [];
  if (Array.isArray(shapeIds) && shapeIds.length) {
    targets = shapeIds.map((id) => page.getShapeById(id)).filter(Boolean);
    if (!targets.length) throw new Error('No shape found for the given ids');
    kind = 'shapes';
  } else if (scope !== 'page') {
    const sel = Array.from(pp.selection ?? []).filter((s) => s && s.id);
    if (sel.length) {
      targets = sel;
      kind = 'selection';
    }
  }
  if (targets.some((s) => s.id === rootId)) {
    kind = 'page';
    targets = [];
  }

  let count = 0;
  let reason = null;
  let spent = 0; // reading time of the slices that ended
  let since = null; // where the time of the running slice is counted from; null before the clock starts
  const overBudget = () => count >= minShapes && spent + (now() - since) > readBudgetMs;
  const fullIds = new Set();
  const chainIds = new Set();
  const parentIds = new Set();

  if (kind !== 'page') {
    const lifted = [];
    for (const s of targets) {
      const keepSelf = s.type === 'board' || s.type === 'group';
      const p = s.parent ?? null;
      const t = !keepSelf && p && p.id !== rootId ? p : s;
      if (!lifted.some((l) => l.id === t.id)) lifted.push(t);
    }
    const ids = new Set(lifted.map((s) => s.id));
    for (const s of lifted) {
      const chain = chainOf(s);
      if (chain.slice(1).some((a) => ids.has(a.id))) continue;
      fullIds.add(s.id);
      if (s.parent?.id) parentIds.add(s.parent.id);
      for (const a of chain.slice(1)) chainIds.add(a.id);
    }
    for (const id of fullIds) chainIds.delete(id);
  }

  const childrenOf = (shape) => {
    try {
      return 'children' in shape && Array.isArray(shape.children) ? shape.children : [];
    } catch {
      return [];
    }
  };

  function* read(shape, depth, mode, parentHasLayout, light) {
    const node = readNode(shape, { need: needs, parentHasLayout, light });
    count += 1;
    yield;
    if (mode === 'context') {
      node.scope = 'context';
      node.unread = true;
      return node;
    }
    if (mode === 'chain') node.scope = 'chain';
    if (node.hidden) return node; // the lint skips hidden shapes and everything under them
    const kids = childrenOf(shape);
    if (depth === 0) since = now();
    if (!kids.length) return node;
    const cut = (why) => {
      node.cut = why;
      reason = reason || why;
    };
    if (depth >= maxDepth) { cut('depth'); return node; }
    if (overBudget()) { cut('time'); return node; }
    const hasLayout = !!node.layout;
    if (mode === 'chain') {
      const picked = [];
      const anchors = [];
      kids.forEach((c, i) => { if (fullIds.has(c.id) || chainIds.has(c.id)) anchors.push(i); });
      const ctxKids = kids
        .map((c, i) => ({ c, i, d: anchors.length ? Math.min(...anchors.map((a) => Math.abs(a - i))) : i }))
        .filter(({ c }) => !fullIds.has(c.id) && !chainIds.has(c.id))
        .sort((a, b) => a.d - b.d || a.i - b.i);
      const keep = new Set(ctxKids.slice(0, MAX_CONTEXT_CHILDREN).map((k) => k.i));
      if (ctxKids.length > MAX_CONTEXT_CHILDREN) node.cut = 'context'; // not a truncation of the lint
      for (let i = 0; i < kids.length; i += 1) {
        const c = kids[i];
        const isFull = fullIds.has(c.id);
        const isChain = chainIds.has(c.id);
        if (!isFull && !isChain && !keep.has(i)) continue;
        if (count >= maxShapes) { cut('cap'); break; }
        if (overBudget()) { cut('time'); break; }
        if (isFull) picked.push(yield* read(c, depth + 1, 'full', hasLayout, false));
        else if (isChain) picked.push(yield* read(c, depth + 1, 'chain', hasLayout, false));
        else picked.push(yield* read(c, depth + 1, 'context', hasLayout, !parentIds.has(shape.id)));
      }
      node.children = picked;
      return node;
    }
    for (const c of kids) {
      if (count >= maxShapes) { cut('cap'); break; }
      if (overBudget()) { cut('time'); break; }
      node.children.push(yield* read(c, depth + 1, 'full', hasLayout, false));
    }
    return node;
  }

  // SRS-26 FR-1.2: R-6 asks whether the page uses a token of a type, with a selection too. The types the selected part
  // does not use are looked for on the whole page, in what is left of the reading time: a cut search finds no more.
  // A layer counts where buildIndex takes it: not hidden, transparent or tiny (the skip values of the rules), nor
  // under such a layer.
  let wanted;
  // `it` is a shape of the page (`shape`) or a node of the selected part
  function* seek(it, depth, above, shape) {
    if (!wanted.size || spent + (now() - since) > readBudgetMs) return;
    yield;
    const kids = childrenOf(it);
    // a shape with nothing under it and no token looked for: nothing else of it is read
    if (shape && !kids.length) {
      // a layer that cannot be read has no token
      try {
        if (!typesOf(Object.keys(it.tokens || {})).some((t) => wanted.has(t))) return;
      } catch {
        return;
      }
    }
    const node = shape ? readNode(it, { need: ['tokens'] }) : it;
    const opacity = above * node.opacity;
    // the page itself always counts
    if (depth && (node.hidden || opacity <= 0.01 || (node.width < 2 && node.height < 2))) return;
    typesOf(node.tokens).forEach((t) => wanted.delete(t));
    if (depth < maxDepth) for (const c of kids) yield* seek(c, depth + 1, opacity, shape);
  }

  function* walk() {
    const root = yield* read(rootShape, 0, kind === 'page' ? 'full' : 'chain', false, false);
    if (kind !== 'page' && needs.has('tokenUse')) {
      wanted = new Set(tokens.valueTokens.map((t) => t.type));
      yield* seek(root, 0, 1);
      yield* seek(rootShape, 0, 1, true);
      // `used`: the page has a token of this type on a layer
      tokens.valueTokens.forEach((t) => { t.used = !wanted.has(t.type); });
    }
    return root;
  }

  const finish = (root) => {
    root.name = String(page.name ?? '');
    root.isPage = true;
    root.clip = false;
    root.fills = [];

    let pageBackground = null;
    try { pageBackground = isHexColour(page.background); } catch { /* no background */ }
    let libraryColours = null;
    if (needs.has('library')) {
      try {
        const list = pp.library?.local?.colors ?? [];
        libraryColours = Array.from(list).slice(0, MAX_LIBRARY_ITEMS)
          .map((c) => ({ ...colourOf(c), ...(needs.has('reuse') ? { path: String(c.path ?? '') } : {}) }));
      } catch { libraryColours = []; }
      try {
        root.typographySizes = Array.from(pp.library?.local?.typographies ?? []).slice(0, 200).map((t) => num(t?.fontSize)).filter(Number.isFinite);
      } catch { root.typographySizes = []; }
    }

    const reuse = {};
    if (needs.has('reuse')) {
      try { reuse.localLibraryId = pp.library.local.id ?? null; } catch { reuse.localLibraryId = null; }
      Object.assign(reuse, tokens);
      reuse.detached = openDetaches(page.id);
      if (needs.has('typo')) try { reuse.typographies = typographiesOf(pp.library.local); } catch { reuse.typographies = []; }
      if (libraries) {
        try { reuse.libraries = connectedLibraries().slice(0, MAX_LIBRARIES).map(libraryColoursOf); } catch { reuse.libraries = []; }
      }
    }

    return {
      ...reuse,
      root,
      scope: { kind, pageId: page.id ?? null, pageName: String(page.name ?? ''), shapeIds: [...fullIds] },
      pageBackground,
      libraryColours,
      shapes: count,
      truncated: reason === 'cap' || reason === 'time',
      truncatedReason: reason,
      msRead: Math.max(0, now() - t0),
    };
  };

  return {
    walk: walk(),
    sliceStart: () => { if (since !== null) since = now(); },
    sliceEnd: () => { if (since !== null) spent += now() - since; },
    finish,
  };
}
