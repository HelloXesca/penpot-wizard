// SRS-19 FR-3: the pages and layer tree of the open file, for the File hierarchy panel. Read only (NFR-2).
// Plugin realm (SES): no forbidden tokens, no performance clock, Date.now() only. Every shape read is a round
// trip (NFR-1), so the tree is read level by level (breadth first over the whole file) under three caps
// and a time budget; whatever is cut is marked so the panel can say so (FR-3.7).
// Model: specs/quint/srs19_file_hierarchy.qnt (inv_capped, inv_depth, inv_parentClosed, inv_truncFlag).
// SRS-21 FR-2: opt-in geometry (box, paint) with { geometry: true }; without it the reply is the SRS-19 reply.
import { withNaturalOrder } from './beautyTree';
import { errorText, fail, ok } from './api10/common';

export const FILE_TREE_DEFAULTS = Object.freeze({ maxNodes: 2000, maxDepth: 12, readBudgetMs: 4000 });
const LIMITS = Object.freeze({ maxNodes: [1, 5000], maxDepth: [1, 30], readBudgetMs: [50, 15000] });
// Types that never have children: no `children` read for them (A-10).
const LEAF_TYPES = new Set(['text', 'rectangle', 'ellipse', 'path', 'image', 'svg-raw']);

/** FR-3.5, A-4: the effective caps; a non-finite value takes the default. */
export function clampCaps(payload) {
  const out = {};
  for (const key of Object.keys(FILE_TREE_DEFAULTS)) {
    const v = Number(payload?.[key]);
    const [lo, hi] = LIMITS[key];
    out[key] = Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.floor(v))) : FILE_TREE_DEFAULTS[key];
  }
  return out;
}

const safe = (fn, fallback) => {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
};

// SRS-21 FR-2.3: only these types get a `paint` read.
const PAINT_TYPES = new Set(['rectangle', 'ellipse', 'image']);
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** SRS-21 FR-2.2, A-1: the box in page coordinates, or null. A rotated layer uses `bounds` only. */
function readBox(shape) {
  const r = safe(() => shape.rotation, 0);
  const rotation = finite(r) ? r : 0;
  if (rotation % 180 !== 0) {
    const box = safe(() => {
      const b = shape.bounds;
      if (!b || typeof b !== 'object') return null;
      return { x: b.x, y: b.y, width: b.width, height: b.height };
    }, null);
    return box && finite(box.x) && finite(box.y) && finite(box.width) && finite(box.height) ? box : null;
  }
  const x = safe(() => shape.x, NaN);
  const y = safe(() => shape.y, NaN);
  const width = safe(() => shape.width, NaN);
  const height = safe(() => shape.height, NaN);
  return finite(x) && finite(y) && finite(width) && finite(height) ? { x, y, width, height } : null;
}

/** SRS-21 FR-2.3, A-2: true when some fill or stroke has an opacity above 0. No colour is read out. */
function readPaint(shape) {
  const visible = (list, key) =>
    safe(
      () =>
        Array.isArray(list) &&
        list.some((p) => {
          const o = p?.[key];
          return (finite(o) ? o : 1) > 0;
        }),
      false,
    );
  return visible(safe(() => shape.fills, null), 'fillOpacity') || visible(safe(() => shape.strokes, null), 'strokeOpacity');
}

/** FR-3.3: one shape -> one node without children, or null when it has no id. Never throws. */
export function readLayerNode(shape, { geometry = false } = {}) {
  const id = safe(() => shape.id, null);
  if (typeof id !== 'string' || !id) return null;
  const node = {
    id,
    name: String(safe(() => shape.name, '') ?? ''),
    type: String(safe(() => shape.type, 'unknown')),
  };
  // A-1: isComponentInstance() is true for every descendant of an instance; only the head is marked.
  if (safe(() => shape.isComponentInstance(), false)) {
    const head = safe(() => shape.isComponentHead(), null);
    const isHead = head === null ? safe(() => shape.isComponentRoot(), false) : head;
    if (isHead) {
      const name = safe(() => shape.component()?.name, null);
      if (typeof name === 'string') node.component = { name };
      if (safe(() => shape.isComponentMainInstance(), false)) node.isMainComponent = true;
    }
  }
  if (safe(() => shape.hidden, false) === true) node.hidden = true; // A-11
  if (geometry === true) {
    const box = readBox(shape);
    if (box) node.box = box;
    if (PAINT_TYPES.has(node.type)) node.paint = readPaint(shape);
  }
  return node;
}

/** FR-3.2 to FR-3.7: read every page and its layers. May throw only when there is no file. */
export function readFileTree(pp, caps, now = () => Date.now(), { geometry = false } = {}) {
  const withGeometry = geometry === true;
  return withNaturalOrder(pp, () => {
    const { maxNodes, maxDepth, readBudgetMs } = caps;
    const start = now();
    const timeUp = () => now() - start >= readBudgetMs;
    const pages = Array.from(pp.currentFile.pages);
    const currentPageId = safe(() => pp.currentPage?.id, null) ?? null;
    const reasons = new Set();
    let count = 0;

    const mark = (item, n, reason) => {
      item.out.childrenTruncated = true;
      item.out.childCount = n;
      reasons.add(reason);
    };

    const pageNodes = pages.map((p) => ({
      id: safe(() => p.id, ''),
      name: String(safe(() => p.name, '') ?? ''),
      isCurrent: safe(() => p.id, null) === currentPageId,
      children: [],
    }));
    let level = pages.map((p, i) => ({ out: pageNodes[i], src: safe(() => p.root, null), depth: 0, container: true }));

    while (level.length) {
      const next = [];
      for (const item of level) {
        if (!item.container) continue;
        if (timeUp()) {
          item.out.childrenTruncated = true; // unread, so the count is unknown (A-3)
          reasons.add('time');
          continue;
        }
        const kids = safe(() => Array.from(item.src.children), []).reverse(); // top-most layer first (FR-3.4)
        if (kids.length === 0) continue;
        if (item.depth + 1 > maxDepth) {
          mark(item, kids.length, 'maxDepth');
          continue;
        }
        for (const kid of kids) {
          if (count >= maxNodes) {
            mark(item, kids.length, 'maxNodes');
            break;
          }
          if (timeUp()) {
            mark(item, kids.length, 'time');
            break;
          }
          const node = readLayerNode(kid, { geometry: withGeometry });
          if (!node) continue;
          const container = !LEAF_TYPES.has(node.type);
          if (container) node.children = [];
          item.out.children.push(node);
          count += 1;
          next.push({ out: node, src: kid, depth: item.depth + 1, container });
        }
      }
      level = next;
    }

    const reason = ['time', 'maxNodes', 'maxDepth'].find((r) => reasons.has(r));
    return {
      currentPageId,
      pages: pageNodes,
      nodeCount: count,
      truncated: !!reason,
      ...(reason ? { truncatedReason: reason } : {}),
      caps: { ...caps },
      ...(withGeometry ? { geometry: true } : {}),
    };
  });
}

export function handleGetFileTree(payload) {
  const pp = globalThis.penpot;
  if (!pp?.currentFile) return fail('No Penpot file is open.');
  try {
    const tree = readFileTree(pp, clampCaps(payload), undefined, { geometry: payload?.geometry === true });
    const layers = tree.nodeCount;
    const pageCount = tree.pages.length;
    return ok(
      `Read ${layers} layer(s) on ${pageCount} page(s).${tree.truncated ? ` Truncated (${tree.truncatedReason}).` : ''}`,
      tree,
    );
  } catch (err) {
    return fail(`Could not read the file: ${errorText(err)}`);
  }
}
