// Test helpers for the beauty lint (SRS-15): node builders, a seeded random generator and a fake
// Penpot that records every write.

// ---------------------------------------------------------------- nodes (the lint tree)
export const solid = (color, opacity = 1) => ({ kind: 'solid', color, opacity });

const base = (type, id, x, y, width, height, extra = {}) => ({
  id, name: id, type, x, y, width, height,
  hidden: false, opacity: 1, rotation: 0, blendMode: 'normal',
  fills: [], opaque: false, content: false, clip: false, children: [],
  ...extra,
});

export const page = (children = [], extra = {}) =>
  base('board', 'page', 0, 0, 5000, 5000, { name: 'Page', isPage: true, children, ...extra });

export const board = (id, x, y, w, h, children = [], extra = {}) =>
  base('board', id, x, y, w, h, { fills: [solid('#ffffff')], opaque: true, clip: true, children, ...extra });

export const rect = (id, x, y, w, h, extra = {}) =>
  base('rectangle', id, x, y, w, h, { fills: [solid('#cccccc')], opaque: true, ...extra });

export const ellipse = (id, x, y, w, h, extra = {}) =>
  base('ellipse', id, x, y, w, h, { fills: [solid('#cccccc')], opaque: true, ...extra });

export const path = (id, x, y, w, h, extra = {}) => base('path', id, x, y, w, h, { fills: [solid('#222222')], opaque: true, ...extra });

export const text = (id, x, y, w, h, extra = {}) =>
  base('text', id, x, y, w, h, {
    growType: 'auto-width', align: 'left', verticalAlign: 'top', textBounds: null,
    fontSize: 16, fontWeight: 400, lineHeight: 1.2, characters: id, charCount: id.length,
    fills: [solid('#000000')], content: true, ...extra,
  });

export function group(id, children, extra = {}) {
  const x0 = Math.min(...children.map((c) => c.x));
  const y0 = Math.min(...children.map((c) => c.y));
  const x1 = Math.max(...children.map((c) => c.x + c.width));
  const y1 = Math.max(...children.map((c) => c.y + c.height));
  return base('group', id, x0, y0, x1 - x0, y1 - y0, { children, ...extra });
}

/** A button: a board with a background rectangle and a text. Text width 48, `dx` from the left. */
export function button(id, { x = 100, y = 100, w = 120, h = 40, tx = 36, tw = 48, th = 20, ty, name = 'Button', text: label = 'Buy', align = 'center', extra = {}, textExtra = {} } = {}) {
  const t = text(`${id}-t`, x + tx, y + (ty ?? (h - th) / 2), tw, th, { characters: label, charCount: label.length, align, ...textExtra });
  return board(id, x, y, w, h, [t], { name, ...extra });
}

// ---------------------------------------------------------------- seeded random
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- tree helpers
export function mapTree(node, fn) {
  const copy = fn({ ...node });
  copy.children = (node.children ?? []).map((c) => mapTree(c, fn));
  return copy;
}

export function findNode(node, id) {
  if (node.id === id) return node;
  for (const c of node.children ?? []) {
    const f = findNode(c, id);
    if (f) return f;
  }
  return null;
}

/** Moves nodes by their fix (moves[], or shapeId + dx + dy), returning a new tree. */
export function applyFix(tree, fix) {
  const moves = fix.moves ?? [{ shapeId: fix.shapeId, dx: fix.dx ?? 0, dy: fix.dy ?? 0 }];
  const byId = new Map(moves.map((m) => [m.shapeId, m]));
  const shift = (node, dx, dy) => ({ ...node, x: node.x + dx, y: node.y + dy, children: node.children.map((c) => shift(c, dx, dy)) });
  const go = (node) => {
    const m = byId.get(node.id);
    if (m) return shift(node, m.dx ?? 0, m.dy ?? 0);
    return { ...node, children: node.children.map(go) };
  };
  return go(tree);
}

// ---------------------------------------------------------------- fake Penpot
const toFills = (fills) =>
  (fills ?? []).map((f) => {
    if (f.kind === 'solid') return { fillColor: f.color.toUpperCase(), fillOpacity: f.opacity, ...(f.refId ? { fillColorRefId: f.refId } : {}) };
    if (f.kind === 'gradient') return { fillColorGradient: { type: 'linear', stops: [] }, fillOpacity: 1 };
    if (f.kind === 'image') return { fillImage: { id: 'img' }, fillOpacity: 1 };
    return {};
  });

const ALLOWED_CALLS = new Set(['getShapeById', 'getRange', 'isComponentInstance', 'isComponentMainInstance', 'isComponentRoot', 'isMask', 'waitForLayoutUpdate', 'component']);

/**
 * A Penpot whose shapes are built from lint nodes. `node.raw` overrides raw shape properties
 * (for 'mixed' values and strings), `node.range` is what getRange(0, 1) returns.
 * `log.writes` has every assignment and every method call outside the read allow-list;
 * `log.flagWrites` every write to flags.naturalChildOrdering; `log.reads` counts reads per property.
 */
export function fakePenpot(tree, { selection = [], background = '#E8E9EA', waitForLayoutUpdate, naturalChildOrdering = false, library: lib = {} } = {}) {
  const log = { writes: [], flagWrites: [], reads: {}, calls: [] };
  const flagsTarget = { naturalChildOrdering };
  const flags = new Proxy(flagsTarget, {
    set(t, p, v) { log.flagWrites.push(v); t[p] = v; return true; },
  });
  const byId = new Map();

  const guard = (target, label) =>
    new Proxy(target, {
      get(t, p, r) {
        if (typeof p === 'string') log.reads[p] = (log.reads[p] ?? 0) + 1;
        const v = Reflect.get(t, p, r);
        if (typeof v === 'function' && typeof p === 'string') {
          return (...a) => {
            log.calls.push(`${label}.${p}`);
            if (!ALLOWED_CALLS.has(p)) log.writes.push(`${label}.${p}()`);
            return v.apply(t, a);
          };
        }
        return v;
      },
      set(t, p, v) { log.writes.push(`${label}.${String(p)}=`); return Reflect.set(t, p, v); },
      defineProperty(t, p, d) { log.writes.push(`${label}.${String(p)} defined`); return Reflect.defineProperty(t, p, d); },
      deleteProperty(t, p) { log.writes.push(`${label}.${String(p)} deleted`); return Reflect.deleteProperty(t, p); },
    });

  const make = (node, parent) => {
    const kids = [];
    const spec = {
      id: node.id, name: node.name, type: node.type, x: node.x, y: node.y, width: node.width, height: node.height,
      hidden: node.hidden, opacity: node.opacity, rotation: node.rotation, blendMode: node.blendMode,
      fills: toFills(node.fills).map((f, i) => guard(f, `${node.id}.fills[${i}]`)),
      parent,
    };
    if (node.bounds) spec.bounds = node.bounds;
    if (node.type === 'text') {
      Object.assign(spec, {
        growType: node.growType, align: node.align, verticalAlign: node.verticalAlign,
        fontSize: node.fontSize, fontWeight: node.fontWeight, lineHeight: node.lineHeight,
        characters: node.characters, textBounds: node.textBounds ?? null,
      });
      if (node.range) spec.getRange = () => guard({ ...node.range }, `${node.id}.range`);
    }
    if (node.type === 'board') {
      spec.clipContent = node.clip;
      if (node.layout) {
        const l = {
          alignItems: node.alignItems, justifyContent: node.justifyContent, rowGap: node.rowGap ?? 0, columnGap: node.columnGap ?? 0,
          topPadding: node.paddingTop ?? 0, rightPadding: node.paddingRight ?? 0, bottomPadding: node.paddingBottom ?? 0, leftPadding: node.paddingLeft ?? 0,
          ...(node.layout === 'flex' ? { dir: node.dir ?? 'row' } : {}),
        };
        spec[node.layout] = guard(l, `${node.id}.${node.layout}`);
      }
    }
    if (node.absolute !== undefined) spec.layoutChild = guard({ absolute: node.absolute }, `${node.id}.layoutChild`);
    if (node.strokes) spec.strokes = node.strokes.map((s) => ({ strokeColor: s.color, strokeOpacity: s.opacity, strokeWidth: s.width }));
    if (node.tokens) spec.tokens = Object.fromEntries(node.tokens.map((k) => [k, 'token']));
    if (node.componentId !== undefined) spec.component = () => (node.componentId === null ? null : { id: node.componentId });
    if (node.borderRadius !== undefined) spec.borderRadius = node.borderRadius;
    spec.isComponentInstance = () => !!node.component;
    spec.isComponentMainInstance = () => node.component === 'main';
    spec.isComponentRoot = () => !!node.componentRoot;
    spec.isMask = () => !!node.masked;
    Object.assign(spec, node.raw ?? {});
    const shape = guard(spec, node.id);
    if (node.type === 'board' || node.type === 'group' || node.children.length) {
      Object.defineProperty(spec, 'children', {
        configurable: true,
        get: () => (flagsTarget.naturalChildOrdering ? kids : [...kids].reverse()),
      });
    }
    byId.set(node.id, shape);
    for (const c of node.children) kids.push(make(c, shape));
    return shape;
  };

  const root = make(tree, null);
  const pageTarget = {
    id: 'pg1', name: tree.name ?? 'Page', root, background,
    getShapeById: (id) => byId.get(id) ?? null,
  };
  const currentPage = guard(pageTarget, 'page');
  const history = guard({ undoBlockBegin: () => 'blk', undoBlockFinish: () => {} }, 'history');
  const library = guard({ local: { colors: lib.colors ?? [], typographies: lib.typographies ?? [], ...(lib.tokens ? { tokens: lib.tokens } : {}) } }, 'library');
  const target = {
    flags, currentPage, history, library,
    selection: selection.map((id) => byId.get(id)).filter(Boolean),
    waitForLayoutUpdate: waitForLayoutUpdate ?? (() => Promise.resolve()),
  };
  const penpot = new Proxy(target, {
    set(t, p, v) { log.writes.push(`penpot.${String(p)}=`); return Reflect.set(t, p, v); },
    defineProperty(t, p, d) { log.writes.push(`penpot.${String(p)} defined`); return Reflect.defineProperty(t, p, d); },
  });
  return { penpot, log, byId, flags: flagsTarget };
}
