// look-at geometry and planning (SRS-15 FR-24). Pure: no stores, no DOM, no `penpot`. Runs in the panel.
// Boxes are { x, y, width, height } in design px (page coordinates). Zoom is counted in quarter steps.
// Mirrors specs/lean/srs15/Srs15/View.lean (zoom, grow, toPicture, cellX, cellY).
import { buildIndex } from '../plugin/designUnits';
import { lintDesign } from '../plugin/beautyLint';
import { findRows } from '../plugin/beautyRules/b3UnevenSpacing';
import { siblingButtons, textContentBox } from '../plugin/beautyRules/containers';
import { cleanName, mergeTolerances, union } from '../plugin/beautyRules/shared';
import { contrast, parseColour } from '../plugin/colourMath';

export const MAX_ZOOM = 16;
export const MIN_SCALE = 0.05;
export const MAX_EXPORT_SIDE = 4096;
export const CELL = 512;
export const CELL_GAP = 16;
export const CELL_LABEL = 32;
export const SHEET_COLS = 3;
export const OVERLAY_KINDS = ['bounds', 'centre', 'gaps', 'grid', 'findings'];
export const OVERLAY_PALETTE = ['#ff00aa', '#00c2ff', '#ffd400', '#00d26a', '#ff5a1f', '#7a3cff'];
export const MAX_FINDINGS = 15;
const MAX_PICTURE = 2048;
const MAX_GAPS = 12;
const EDGE = 1e-6;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rnd = (v) => Math.round(v * 10) / 10;
const fmtN = (v) => String(rnd(v));
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// ---------------------------------------------------------------- zoom and crop (FR-24.2, FR-24.3)

/** Lean View.zoom: min(4 * maxZoom, max(1, floor(4 * maxPx / longest))). */
export function zoomQuarters(maxPx, maxZoom, longest) {
  const L = Number.isFinite(longest) && longest > 0 ? longest : 1;
  return Math.min(4 * maxZoom, Math.max(1, Math.floor((4 * maxPx) / L)));
}

export const defaultMargin = (box) => clamp(0.25 * Math.max(box.width, box.height), 16, 200);

/** Lean View.grow. */
export const grow = (m, box) => ({ x: box.x - m, y: box.y - m, width: box.width + 2 * m, height: box.height + 2 * m });

/** `minScale`: the floor below 1/4 × (0.05; a sheet cell passes 0 so it never overflows its cell). A picture never exceeds 2,048 px. */
export function planView({ box, margin, areaW = 1024, areaH = areaW, maxZoom = MAX_ZOOM, minScale = MIN_SCALE }) {
  const w = Math.max(box.width, EDGE);
  const h = Math.max(box.height, EDGE);
  let m = Number.isFinite(margin) ? clamp(margin, 0, 1000) : defaultMargin(box);
  let marginShrunk = false;
  let belowFloor = false;
  if (w + 2 * m > 4 * areaW || h + 2 * m > 4 * areaH) {
    m = Math.max(0, Math.min((4 * areaW - w) / 2, (4 * areaH - h) / 2));
    marginShrunk = true;
  }
  let quarters;
  let scale;
  if (w > 4 * areaW || h > 4 * areaH) {
    m = 0;
    belowFloor = true;
    quarters = 0;
    scale = Math.min(Math.max(minScale, Math.min(areaW / w, areaH / h)), MAX_PICTURE / Math.max(w, h));
  } else {
    quarters = Math.min(zoomQuarters(areaW, maxZoom, w + 2 * m), zoomQuarters(areaH, maxZoom, h + 2 * m));
    scale = quarters / 4;
  }
  return { margin: m, marginShrunk, crop: grow(m, box), quarters, scale, belowFloor };
}

const FRACTIONS = { 1: '1/4', 2: '1/2', 3: '3/4' };
export function zoomLabel(scale) {
  const q = Math.round(scale * 4);
  if (scale >= 0.25 && Math.abs(scale * 4 - q) < 1e-9) {
    if (q % 4 === 0) return `${q / 4} ×`;
    if (q < 4) return `${FRACTIONS[q]} ×`;
    return `${q / 4} ×`;
  }
  return `${Math.round(scale * 100) / 100} ×`;
}

export function contains(outer, inner, eps = 1e-6) {
  return outer.x <= inner.x + eps && outer.y <= inner.y + eps && outer.x + outer.width >= inner.x + inner.width - eps && outer.y + outer.height >= inner.y + inner.height - eps;
}

/** FR-24.4 (A-2): the nearest fitting ancestor that holds the whole crop, else the outermost that fits; -1 if none fits. */
export function pickAncestor(ancestors, crop, scale, maxSide = MAX_EXPORT_SIDE) {
  const fits = (a) => a.width * scale <= maxSide && a.height * scale <= maxSide;
  let outermost = -1;
  for (let i = 0; i < ancestors.length; i += 1) {
    if (!fits(ancestors[i])) continue;
    if (contains(ancestors[i], crop)) return i;
    outermost = i;
  }
  return outermost;
}

/** crop ∩ bounds, and the px cut from each side. */
export function clampCrop(crop, bounds) {
  const x0 = Math.max(crop.x, bounds.x);
  const y0 = Math.max(crop.y, bounds.y);
  const x1 = Math.min(crop.x + crop.width, bounds.x + bounds.width);
  const y1 = Math.min(crop.y + crop.height, bounds.y + bounds.height);
  if (x1 <= x0 || y1 <= y0) return { crop: { ...bounds }, cut: { left: 0, top: 0, right: 0, bottom: 0 } };
  return {
    crop: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 },
    cut: { left: x0 - crop.x, top: y0 - crop.y, right: crop.x + crop.width - x1, bottom: crop.y + crop.height - y1 },
  };
}

export const pictureSize = (crop, scale) => ({ width: Math.max(1, Math.round(crop.width * scale)), height: Math.max(1, Math.round(crop.height * scale)) });

/** Lean View.toPicture. */
export const toPicture = (ox, oy, k, box) => ({ x: (box.x - ox) * k, y: (box.y - oy) * k, width: box.width * k, height: box.height * k });

// ---------------------------------------------------------------- export origin (S-6, R-19)

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
/** { width, height } from a PNG header (Uint8Array or a structured-clone object of bytes), or null. */
export function pngSize(bytes) {
  if (!bytes || typeof bytes !== 'object') return null;
  for (let i = 0; i < 24; i += 1) if (!Number.isInteger(bytes[i])) return null;
  for (let i = 0; i < 8; i += 1) if (bytes[i] !== PNG_SIGNATURE[i]) return null;
  const u32 = (o) => ((bytes[o] * 256 + bytes[o + 1]) * 256 + bytes[o + 2]) * 256 + bytes[o + 3];
  return { width: u32(16), height: u32(20) };
}

const strokeReach = (s) => (s.align === 'outer' ? s.width : s.align === 'inner' ? 0 : s.width / 2);

/** What Penpot may add around the shape's box in the export; a data table, one row per known behaviour. */
export function paddingCandidates(style = {}) {
  const strokes = style.strokes ?? [];
  const shadows = style.shadows ?? [];
  const out = [{ name: 'none', left: 0, top: 0, right: 0, bottom: 0 }];
  const sw = Math.max(0, ...strokes.map(strokeReach));
  if (sw > 0) out.push({ name: 'stroke', left: sw, top: sw, right: sw, bottom: sw });
  const base = sw > 0 ? Math.ceil(Math.SQRT2 * sw) : 0;
  // SRS-15 L-6, measured in Penpot: a layer blur alone pads 4 x blur per side
  const blur2 = (sw > 0 || shadows.length ? 2 : 4) * (style.blur ?? 0);
  const ax = shadows.length ? Math.max(...shadows.map((d) => Math.abs(d.x) + 2 * d.spread + 2 * d.blur + 10)) : 0;
  const ay = shadows.length ? Math.max(...shadows.map((d) => Math.abs(d.y) + 2 * d.spread + 2 * d.blur + 10)) : 0;
  // `wasm`: the browser renderer, per side (asymmetric for an offset shadow). A guess from S-6, to be confirmed by the live S-6 check.
  const reach = (side) => Math.max(0, ...shadows.map((d) => d.spread + d.blur - (side === 'left' ? d.x : side === 'top' ? d.y : -(side === 'right' ? d.x : d.y)))) + sw + (style.blur ?? 0);
  if (sw > 0 || shadows.length || (style.blur ?? 0) > 0) {
    out.push({ name: 'wasm', left: reach('left'), right: reach('right'), top: reach('top'), bottom: reach('bottom') });
  }
  if (base > 0 || shadows.length || blur2 > 0) {
    out.push({ name: 'exporter', left: base + ax + blur2, right: base + ax + blur2, top: base + ay + blur2, bottom: base + ay + blur2 });
  }
  // SRS-15 L-6, measured: a shadow alone pads twice the `exporter` row. How an offset splits that between the two
  // sides of its axis is not known, so a shadow with an offset fits no row here and stays not exact.
  if (shadows.length && !sw && !style.blur && shadows.every((d) => !d.x && !d.y)) {
    out.push({ name: 'exporter2', left: 2 * ax, right: 2 * ax, top: 2 * ay, bottom: 2 * ay });
  }
  return out;
}

/** Where the exported PNG starts, in design px. `exact: false` means overlays must not be drawn. */
export function exportOrigin({ box, scale, imgW, imgH, style }) {
  for (const c of paddingCandidates(style)) {
    if (Math.abs(imgW - (box.width + c.left + c.right) * scale) <= 1 && Math.abs(imgH - (box.height + c.top + c.bottom) * scale) <= 1) {
      return { x: box.x - c.left, y: box.y - c.top, exact: true, how: c.name };
    }
  }
  const ex = (imgW / scale - box.width) / 2;
  const ey = (imgH / scale - box.height) / 2;
  return { x: box.x - ex, y: box.y - ey, exact: false, how: 'guess' };
}

// ---------------------------------------------------------------- sheet (FR-24.5)

export const cellX = (i) => (i % SHEET_COLS) * (CELL + CELL_GAP);
export const cellY = (i) => Math.floor(i / SHEET_COLS) * (CELL + CELL_GAP);

export function sheetLayout(n) {
  const cells = [];
  for (let i = 0; i < n; i += 1) {
    const x = cellX(i);
    const y = cellY(i);
    cells.push({
      x, y, width: CELL, height: CELL,
      picture: { x, y, width: CELL, height: CELL - CELL_LABEL },
      label: { x, y: y + CELL - CELL_LABEL, width: CELL, height: CELL_LABEL },
    });
  }
  return { width: Math.min(n, SHEET_COLS) * (CELL + CELL_GAP) - CELL_GAP, height: Math.ceil(n / SHEET_COLS) * (CELL + CELL_GAP) - CELL_GAP, cells };
}

/** The two label lines of a sheet cell (12 px monospace: cut by characters). */
export function cellLabel({ name, path = [], scale }) {
  return [cut(`"${name}" · ${Number.isFinite(scale) ? zoomLabel(scale) : '—'}`, 70), cut(path.join(' › '), 70)];
}

// ---------------------------------------------------------------- overlay colours (FR-24.6)

/** Main colours of an RGBA buffer: 4 bits per channel buckets with >= 5 % of the opaque pixels, largest first. */
export function mainColours(rgba, max = 4) {
  const buckets = new Map();
  let total = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    total += 1;
    const k = ((rgba[i] >> 4) << 8) | ((rgba[i + 1] >> 4) << 4) | (rgba[i + 2] >> 4);
    const b = buckets.get(k) ?? { n: 0, r: 0, g: 0, b: 0, k };
    b.n += 1;
    b.r += rgba[i];
    b.g += rgba[i + 1];
    b.b += rgba[i + 2];
    buckets.set(k, b);
  }
  const hex = (v) => Math.round(v).toString(16).padStart(2, '0');
  return [...buckets.values()]
    .filter((b) => b.n >= 0.05 * total)
    .sort((a, b) => b.n - a.n || a.k - b.k)
    .slice(0, max)
    .map((b) => `#${hex(b.r / b.n)}${hex(b.g / b.n)}${hex(b.b / b.n)}`);
}

/** [first, second]: the palette colours that stand out most from the image's main colours. Deterministic. */
export function pickOverlayColours(main = [], palette = OVERLAY_PALETTE) {
  const rgb = main.map(parseColour).filter(Boolean);
  const scored = palette.map((hex, i) => {
    const c = parseColour(hex);
    return { hex, i, score: rgb.length && c ? Math.min(...rgb.map((m) => contrast(c, m))) : 0 };
  });
  scored.sort((a, b) => b.score - a.score || a.i - b.i);
  return [scored[0].hex, scored[1].hex];
}

// ---------------------------------------------------------------- gaps (FR-24.6)

const bx = (b) => ({ x0: b.x, y0: b.y, x1: b.x + b.width, y1: b.y + b.height, w: b.width, h: b.height });
const fromBx = (b) => ({ x: b.x0, y: b.y0, width: b.w, height: b.h });

/** Container padding around the content: left, right, top, bottom (B-1). */
export function containerGaps(container, content) {
  const cx = content.x + content.width / 2;
  const cy = content.y + content.height / 2;
  const R = (box) => box.x + box.width;
  const B = (box) => box.y + box.height;
  return [
    { kind: 'B-1', axis: 'x', side: 'left', from: container.x, to: content.x, at: cy, value: content.x - container.x },
    { kind: 'B-1', axis: 'x', side: 'right', from: R(content), to: R(container), at: cy, value: R(container) - R(content) },
    { kind: 'B-1', axis: 'y', side: 'top', from: container.y, to: content.y, at: cx, value: content.y - container.y },
    { kind: 'B-1', axis: 'y', side: 'bottom', from: B(content), to: B(container), at: cx, value: B(container) - B(content) },
  ];
}

/** Gaps between neighbours of the rows B-3 sees; rows that hold `focusId` (all rows when null). */
export function rowGaps(items, focusId, eps = mergeTolerances().eps) {
  const cands = items.map((it, index) => ({ id: it.id, name: it.name, box: bx(it.box), index }));
  const out = [];
  for (const axis of ['x', 'y']) {
    const [a0, a1, c0, c1] = axis === 'x' ? ['x0', 'x1', 'y0', 'y1'] : ['y0', 'y1', 'x0', 'x1'];
    for (const row of findRows(cands, axis, eps)) {
      if (row.length < 2 || (focusId != null && !row.some((m) => m.id === focusId))) continue;
      for (let i = 1; i < row.length; i += 1) {
        const p = row[i - 1];
        const q = row[i];
        const value = q.box[a0] - p.box[a1];
        if (!(value > 0)) continue;
        out.push({
          kind: 'B-3', axis, from: p.box[a1], to: q.box[a0], value,
          at: (Math.max(p.box[c0], q.box[c0]) + Math.min(p.box[c1], q.box[c1])) / 2, between: [p.name, q.name],
        });
      }
    }
  }
  return out;
}

/** All gaps of a cell the overlays and the text part show, nearest to the object first, at most 12. */
export function cellGaps(cell) {
  const l = cell.lint;
  if (!l) return { container: [], rows: [] };
  const container = l.container && l.content ? containerGaps(l.container.box, l.content.box) : [];
  const rows = l.children.length >= 2 ? rowGaps(l.children, null) : rowGaps(l.siblings, cell.id);
  const cx = cell.box.x + cell.box.width / 2;
  const cy = cell.box.y + cell.box.height / 2;
  const dist = (g) => (g.axis === 'x' ? Math.hypot((g.from + g.to) / 2 - cx, g.at - cy) : Math.hypot(g.at - cx, (g.from + g.to) / 2 - cy));
  const near = (list) => [...list].sort((a, b) => dist(a) - dist(b));
  const room = Math.max(0, MAX_GAPS - container.length);
  return { container, rows: near(rows).slice(0, room) };
}

// ---------------------------------------------------------------- from the inspect step to a cell (FR-24.4, FR-24.11)

// A-1: `unit` uses a simplified FR-19.1 rule here (a board, or a group with 2+ visible children), because the unit is needed
// before the lint tree is read. It can differ from the lint's units (component roots, icons).
const isUnitAncestor = (a) => a.type === 'board' || (a.type === 'group' && a.kids >= 2);

/**
 * Decides what to export and how to show it, for one inspected shape (A-1 to A-8).
 * `shape`: { id, name, type, box, hidden, ancestors: [{ id, name, type, box, hidden, clip, kids, fill }] nearest first }.
 */
export function planTarget(shape, { context = 'surroundings', margin, areaW, areaH, page = {}, minScale }) {
  const ancestors = shape.ancestors ?? [];
  const hidden = shape.hidden ? 'self' : ancestors.some((a) => a.hidden) ? 'ancestor' : false;
  const cell = {
    id: shape.id,
    name: cleanName({ name: shape.name, type: shape.type }),
    type: shape.type,
    path: [cleanName({ name: page.name, type: 'page' }), ...ancestors.map((a) => cleanName(a)).reverse()],
    ancestorIds: ancestors.map((a) => a.id),
    hidden,
    box: shape.box,
    context,
    asked: context,
    fallback: null,
    view: null,
    target: null,
    clip: null,
    backdrop: null,
    unitId: null,
  };
  if (![shape.box.x, shape.box.y, shape.box.width, shape.box.height].every(Number.isFinite)) return { ...cell, error: 'its size is unknown' };
  const visible = ancestors.map((a, i) => ({ a, i })).filter(({ a }) => !a.hidden);
  const asTarget = (a, i) => ({ id: a.id, name: cleanName(a), type: a.type, box: a.box, index: i });
  let actual = context === 'alone' && hidden ? 'surroundings' : context;
  let target = null;
  let view = planView({ box: shape.box, margin, areaW, areaH, minScale });

  if (actual === 'unit') {
    const hit = visible.find(({ a }) => isUnitAncestor(a));
    if (hit) {
      target = asTarget(hit.a, hit.i);
      cell.unitId = hit.a.id;
      view = planView({ box: hit.a.box, margin: 0, areaW, areaH, minScale });
    } else {
      actual = 'surroundings';
      cell.fallback = 'no-unit';
    }
  }
  if (actual === 'surroundings') {
    const k = pickAncestor(visible.map(({ a }) => a.box), view.crop, view.scale);
    if (k >= 0) target = asTarget(visible[k].a, visible[k].i);
    else {
      actual = 'alone';
      cell.fallback = ancestors.length ? 'no-ancestor' : 'top-level';
    }
  }
  if (!target) {
    if (hidden === 'self') return { ...cell, error: 'it is hidden and nothing around it can be shown' };
    target = { id: shape.id, name: cell.name, type: shape.type, box: shape.box, index: -1 };
  }
  cell.context = actual;
  cell.view = view;
  cell.target = target;
  const ci = ancestors.findIndex((a) => a.clip && !contains(a.box, shape.box, 0.5));
  if (ci >= 0) {
    const a = ancestors[ci];
    cell.clip = { id: a.id, name: cleanName(a), box: a.box, applied: target.index >= 0 && ci <= target.index };
  }
  const above = ancestors.slice(target.index + 1).find((a) => a.fill);
  cell.backdrop = above ? above.fill : page.background ?? null;
  return cell;
}

// ---------------------------------------------------------------- lint data for overlays and text (FR-24.6, FR-24.7)

/**
 * Runs the lint on the tree the plugin returned and picks, per cell, the container, the content, the
 * neighbours and the findings. `cells`: planTarget results. Returns { byId, findings }.
 */
export function lintContext(tree, cells) {
  const index = buildIndex(tree.root, {});
  const result = lintDesign(tree.root, { pageBackground: tree.pageBackground, libraryColours: tree.libraryColours, layoutStale: tree.layout !== 'ok' });
  const tol = mergeTolerances();
  const toBox = (i) => fromBx(i.box);
  const ref = (i) => ({ id: i.node.id, name: cleanName(i.node), box: toBox(i) });
  const contentOf = (i) => {
    const t = textContentBox(i.node);
    return { x0: t.x ? t.x[0] : i.box.x0, x1: t.x ? t.x[1] : i.box.x1, y0: t.y ? t.y[0] : i.box.y0, y1: t.y ? t.y[1] : i.box.y1 };
  };
  const fix = (b) => ({ ...b, w: b.x1 - b.x0, h: b.y1 - b.y0 });
  const subtree = (i, set) => {
    set.add(i.node.id);
    for (const c of i.children) subtree(c, set);
    return set;
  };
  const byId = new Map();
  const wanted = [];
  for (const cell of cells) {
    if (cell.error || cell.hidden) continue;
    const info = [cell.id, ...cell.ancestorIds].map((id) => index.byId.get(id)).find(Boolean);
    if (!info) continue;
    const p = info.parent;
    const pc = p?.container;
    let container = null;
    let content = null;
    if (pc?.kind === 'box' && (pc.text === info || pc.icon === info)) {
      container = p;
      content = union([pc.text, pc.icon].filter(Boolean).map((t) => fix(contentOf(t))));
    } else if (pc?.kind === 'flex' && pc.content.includes(info)) {
      container = p;
      content = union(pc.content.map((c) => c.box));
    } else {
      const pair = p ? siblingButtons(p, tol).find((b) => b.text === info) : null;
      // FR-19.6, as B-1: an icon's frame centres its glyph; the object may be the frame or the glyph
      const frame = [p, info].find((i) => i?.isUnit && i.unit.role === 'icon' && i.node.type === 'board' && i.children.length);
      if (pair) {
        container = pair.box;
        content = fix(contentOf(info));
      } else if (info.container) {
        container = info;
        const c = info.container;
        content = c.kind === 'box' ? union([c.text, c.icon].filter(Boolean).map((t) => fix(contentOf(t)))) : union(c.content.map((x) => x.box));
      } else if (frame) {
        container = frame;
        content = union(frame.children.map((x) => x.box));
      }
    }
    const set = subtree(info, new Set());
    if (cell.unitId && index.byId.get(cell.unitId)) subtree(index.byId.get(cell.unitId), set);
    wanted.push({ cell, set });
    byId.set(cell.id, {
      container: container ? ref(container) : null,
      content: content && container ? { box: fromBx(content) } : null,
      siblings: p ? p.children.slice(0, 50).map(ref) : [],
      children: info.children.slice(0, 50).map(ref),
      findingKeys: [],
    });
  }
  const level = (f) => (f.level === 'warning' ? 0 : 1);
  const all = result.findings
    .map((f) => ({ f, ids: [...f.shapes.map((s) => s.id), ...(f.container ? [f.container.id] : [])] }))
    .filter(({ ids }) => wanted.some(({ set }) => ids.some((id) => set.has(id))))
    .sort((a, b) => level(a.f) - level(b.f))
    .slice(0, MAX_FINDINGS);
  const findings = all.map(({ f, ids }, k) => {
    const boxOf = (id) => {
      const i = index.byId.get(id);
      return i ? toBox(i) : null;
    };
    for (const { cell, set } of wanted) if (ids.some((id) => set.has(id))) byId.get(cell.id).findingKeys.push(f.key);
    return {
      n: k + 1, key: f.key, rule: f.rule, level: f.level, message: f.message, measured: f.measured,
      shapes: f.shapes.map((s) => ({ id: s.id, name: s.name, box: boxOf(s.id) })).filter((s) => s.box),
      ...(f.container ? { container: { id: f.container.id, name: f.container.name, box: boxOf(f.container.id) } } : {}),
    };
  });
  return { byId, findings, truncated: !!tree.truncated || !!result.truncated, layout: tree.layout };
}

// ---------------------------------------------------------------- the draw plan for one cell (FR-24.4 to FR-24.6, FR-24.11)

const sideWord = (c) => ['left', 'top', 'right', 'bottom'].filter((s) => c[s] > 0.5);

/** Marks of the same spot are set side by side, so that each number can be read; at the right edge, one row down. All stay inside. */
const MARK = 18;
function freeSpot(ops, x, y, width, height) {
  const maxX = Math.max(0, width - MARK);
  const maxY = Math.max(0, height - MARK);
  const start = { x: Math.min(x, maxX), y: Math.min(y, maxY) };
  const taken = (at) => ops.some((o) => o.op === 'marker' && Math.abs(o.x - at.x) < MARK && Math.abs(o.y - at.y) < MARK);
  let at = start;
  for (let tries = 0; tries < 60 && taken(at); tries += 1) {
    if (at.x + MARK <= maxX) at = { x: at.x + MARK, y: at.y };
    else at = { x: start.x, y: at.y + MARK <= maxY ? at.y + MARK : 0 };
  }
  return at;
}

/** Notes about what was done and why, shared by the picture's plan and the text part. */
export function cellNotes(cell) {
  const notes = [];
  if (cell.hidden) notes.push(cell.hidden === 'self' ? 'hidden' : 'hidden (an ancestor is hidden)');
  if (cell.fallback === 'top-level') notes.push('top-level object: shown alone on the page background');
  else if (cell.fallback === 'no-ancestor') notes.push('no ancestor fits the picture size: shown alone');
  else if (cell.fallback === 'no-unit') notes.push('no unit around it: shown in its surroundings');
  if (cell.asked === 'alone' && cell.hidden && cell.context !== 'alone') notes.push('a hidden object is not exported alone: its surroundings are shown');
  if (cell.clip) notes.push(cell.clip.applied ? `clipped by "${cell.clip.name}" (full box outlined)` : `shown unclipped; on the canvas it is cut by "${cell.clip.name}" (outside area dimmed)`);
  if (cell.context === 'unit' && cell.target) notes.push(`unit "${cell.target.name}"`);
  if (cell.context === 'alone' && cell.type === 'board') notes.push('a board is exported with its children');
  return notes;
}

const lineOps = (g, scale, ox, oy, colour) => {
  const p = (x, y) => ({ x: (x - ox) * scale, y: (y - oy) * scale });
  const [a, b] = g.axis === 'x' ? [p(g.from, g.at), p(g.to, g.at)] : [p(g.at, g.from), p(g.at, g.to)];
  const t = 4;
  const tick = (q) => (g.axis === 'x' ? { op: 'line', x1: q.x, y1: q.y - t, x2: q.x, y2: q.y + t, colour } : { op: 'line', x1: q.x - t, y1: q.y, x2: q.x + t, y2: q.y, colour });
  return [
    { op: 'line', x1: a.x, y1: a.y, x2: b.x, y2: b.y, colour },
    tick(a),
    tick(b),
    { op: 'label', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, text: fmtN(g.value), colour },
  ];
};

export function planCell(cell, { overlays = [], colours = OVERLAY_PALETTE, origin, findings = [], findingKeys = null }) {
  const [first, second] = colours;
  const t = cell.target;
  let crop = cell.view.crop;
  const notes = cellNotes(cell);
  if (cell.context === 'surroundings') {
    const r = clampCrop(crop, t.box);
    crop = r.crop;
    const w = sideWord(r.cut);
    if (w.length) notes.push(`margin cut on the ${w.join(', ')} (edge of "${t.name}")`);
  }
  const scale = cell.view.scale;
  const { width, height } = pictureSize(crop, scale);
  const solid = cell.backdrop ?? null;
  const backdrop = cell.context === 'alone' && !cell.fallback ? { kind: 'checker' } : solid ? { kind: 'solid', colour: solid } : { kind: 'checker' };
  const image = origin ? { dx: (origin.x - crop.x) * scale, dy: (origin.y - crop.y) * scale } : null;
  const map = (box) => toPicture(crop.x, crop.y, scale, box);
  const ox = crop.x;
  const oy = crop.y;
  const ops = [];
  const drawn = [];
  const exact = !!origin && origin.exact;
  const dim = [];
  if (cell.clip && !cell.clip.applied) {
    const c = map(cell.clip.box);
    const full = { x: 0, y: 0, width, height };
    const cx0 = clamp(c.x, 0, width);
    const cy0 = clamp(c.y, 0, height);
    const cx1 = clamp(c.x + c.width, 0, width);
    const cy1 = clamp(c.y + c.height, 0, height);
    if (cx1 <= cx0 || cy1 <= cy0) dim.push(full);
    else {
      if (cy0 > 0) dim.push({ x: 0, y: 0, width, height: cy0 });
      if (cy1 < height) dim.push({ x: 0, y: cy1, width, height: height - cy1 });
      if (cx0 > 0) dim.push({ x: 0, y: cy0, width: cx0, height: cy1 - cy0 });
      if (cx1 < width) dim.push({ x: cx1, y: cy0, width: width - cx1, height: cy1 - cy0 });
    }
  }
  if (!exact) {
    if (origin) notes.push('overlays off: export bounds unknown');
    return { width, height, crop, scale, cut: null, backdrop, image, dim, ops, notes, overlaysDrawn: drawn };
  }
  const l = cell.lint;
  const rect = (box, colour, dash) => ({ op: 'rect', box: map(box), colour, ...(dash ? { dash: true } : {}) });
  const outline = cell.context === 'unit' || !!cell.hidden || !!cell.clip;
  const want = new Set(overlays);
  if (want.has('bounds')) {
    ops.push(rect(cell.box, first));
    if (l?.container) ops.push(rect(l.container.box, second));
    drawn.push('bounds');
  } else if (outline) ops.push(rect(cell.box, first, true));
  if (want.has('centre')) {
    if (l?.container && l.content) {
      const c = l.container.box;
      const k = l.content.box;
      const ln = (axis, v, box, colour) => {
        const a = axis === 'v' ? map({ x: v, y: box.y, width: 0, height: box.height }) : map({ x: box.x, y: v, width: box.width, height: 0 });
        return axis === 'v' ? { op: 'line', x1: a.x, y1: a.y, x2: a.x, y2: a.y + a.height, colour } : { op: 'line', x1: a.x, y1: a.y, x2: a.x + a.width, y2: a.y, colour };
      };
      ops.push(ln('v', c.x + c.width / 2, c, second), ln('h', c.y + c.height / 2, c, second));
      ops.push(ln('v', k.x + k.width / 2, c, first), ln('h', k.y + k.height / 2, c, first));
      drawn.push('centre');
    } else notes.push('no container: centre lines not drawn');
  }
  if (want.has('gaps')) {
    const g = cellGaps(cell);
    for (const gap of [...g.container, ...g.rows]) if (gap.value > 0) ops.push(...lineOps(gap, scale, ox, oy, second));
    if (g.container.length || g.rows.length) drawn.push('gaps');
    else notes.push('no gaps to draw');
  }
  if (want.has('grid')) {
    if (scale >= 4) {
      ops.push({ op: 'grid', step: scale, offsetX: (Math.ceil(ox) - ox) * scale, offsetY: (Math.ceil(oy) - oy) * scale, colour: second });
      drawn.push('grid');
    } else notes.push(`grid needs 4 × or more (now ${zoomLabel(scale)})`);
  }
  if (want.has('findings')) {
    const mine = new Set(l?.findingKeys ?? []);
    for (const f of findings) {
      if (!mine.has(f.key) || (findingKeys && !findingKeys.includes(f.key))) continue;
      for (const s of [...f.shapes, ...(f.container ? [f.container] : [])].slice(0, 3)) {
        if (!s.box || !(s.box.x < crop.x + crop.width && s.box.x + s.box.width > crop.x && s.box.y < crop.y + crop.height && s.box.y + s.box.height > crop.y)) continue;
        const m = map(s.box);
        ops.push({ op: 'marker', ...freeSpot(ops, clamp(m.x, 0, width), clamp(m.y, 0, height), width, height), n: f.n, colour: first });
        break;
      }
    }
    drawn.push('findings');
  }
  return { width, height, crop, scale, backdrop, image, dim, ops, notes, overlaysDrawn: drawn };
}

// ---------------------------------------------------------------- text part (FR-24.7, FR-24.8)

const boxText = (b) => `x ${fmtN(b.x)}, y ${fmtN(b.y)}, ${fmtN(b.width)} × ${fmtN(b.height)} px`;

/** The numbers the overlays draw, as text. `plans[i]` is the cell's plan or null (text only). */
export function textPart({ cells, plans = [], findings = [], overlays = [], textOnly = false, limit = 2000, findingKeys = null }) {
  const has = (o) => textOnly || overlays.includes(o);
  const lines = [];
  cells.forEach((c, i) => {
    const zoom = !textOnly && c.view ? `, at ${zoomLabel(c.view.scale)}` : '';
    if (c.error) {
      lines.push(`"${c.name}" (${c.type}): could not be shown: ${c.error}.`);
      return;
    }
    lines.push(`"${c.name}" (${c.type}) in ${c.path.join(' › ')}${zoom}, ${c.context}.`);
    lines.push(`Box: ${boxText(c.box)}.${c.lint?.container && (has('bounds') || has('centre') || has('gaps')) ? ` Container "${c.lint.container.name}": ${boxText(c.lint.container.box)}.` : ''}`);
    if (has('gaps') && c.lint) {
      const g = cellGaps(c);
      const sides = g.container.map((x) => `${x.side} ${fmtN(x.value)}`);
      if (sides.length) lines.push(`Gaps (px): ${sides.join(', ')}.`);
      if (g.rows.length) lines.push(`Row gaps (px): ${g.rows.map((x) => fmtN(x.value)).join(', ')}.`);
    }
    const notes = plans[i]?.notes ?? cellNotes(c);
    if (notes.length) lines.push(`Notes: ${notes.join('; ')}.`);
    if (has('findings') && c.lint?.findingKeys?.length) {
      const mine = findings.filter((f) => c.lint.findingKeys.includes(f.key) && (!findingKeys || findingKeys.includes(f.key)));
      for (const f of mine) lines.push(`Finding ${f.n} [${f.key}] ${f.rule} (${f.level}): ${f.message}${f.rule === 'B-6' && f.measured ? ` (parts ${f.measured.inside} px apart inside, cards ${f.measured.between} px apart)` : ''}`);
    }
  });
  return cut(lines.join('\n'), limit);
}
