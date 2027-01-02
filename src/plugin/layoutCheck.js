// Layout check: finds what a person would see wrong that the shape JSON hides.
// Pure: no `penpot`, safe in the plugin bundle and in tests.
//
// PUBLIC API
//   analyzeLayout(root, options?) -> { checked, issues[], counts, truncated }
//   clippedMarks(root, labelIds?, options?) -> mark-clipped warnings (SRS-41), for check-layout only
//     root     plain node tree (see Node below), children ordered bottom -> top (paint order)
//     options  { maxIssues = 40 }
//
// Node: { id, name, type, x, y, width, height, hidden?, opacity?, opaque?, content?, clip?, children? }
//   x/y are absolute (page) coordinates. `opaque`: the shape paints a solid area that hides what is
//   under it. `content`: something the user must see (text, image fill). `clip`: a board that clips
//   its children. `painted`: a fill or a stroke can be seen. `path`: a path or boolean shape.
//
// Issues (severity 'error' | 'warning'):
//   covered        content painted under an opaque shape (wrong layer order)
//   clipped        content cut off, or fully hidden, by a clipping board
//   outside-parent content sticking out of its (non-clipping) parent board
//   text-overlap   two texts on top of each other
//
// Limits: axis-aligned bounding boxes (rotation and ellipse/path outlines are not modelled), and
// coverage is sampled on a 12 x 12 grid, so values are approximate.

const SAMPLES = 12;
const MIN_COVERAGE = 0.25; // report covered content from 25% hidden
const FULL = 0.9; // >= 90% hidden is an error
const EPS = 1; // px tolerance for edges that only touch
const OPAQUE_OPACITY = 0.9;

const rectOf = (n) => ({ x: n.x, y: n.y, w: Math.max(0, n.width), h: Math.max(0, n.height) });
const area = (r) => (r ? r.w * r.h : 0);

function intersect(a, b) {
  if (!a || !b) return null;
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > EPS && h > EPS ? { x, y, w, h } : null;
}

/** `b` fully contains `a` (Lean Srs5.Layout.contains). */
const containsRect = (b, a) => b.x <= a.x && a.x + a.w <= b.x + b.w && b.y <= a.y && a.y + a.h <= b.y + b.h;

/** Share of `a` inside `b`, with no edge tolerance (thin shapes count). */
function insideFraction(a, b) {
  if (area(a) === 0) return 1;
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / area(a) : 0;
}

const finite = (n) => [n.x, n.y, n.width, n.height].every((v) => Number.isFinite(v));
const label = (n) => ({ id: n.id, name: n.name || n.type || 'shape' });

/** Paint-order list: each entry knows its clip rect, cumulative opacity and ancestors. */
function flatten(root, limit) {
  const out = [];
  let truncated = false;
  const walk = (node, clipRect, opacity, ancestors, board, parent) => {
    if (out.length >= limit) { truncated = true; return; }
    if (!node || node.hidden || !finite(node)) return;
    const op = opacity * (Number.isFinite(node.opacity) ? node.opacity : 1);
    if (op <= 0.01) return;
    const rect = rectOf(node);
    const entry = { node, rect, clipRect, opacity: op, ancestors, board, parent, index: out.length };
    out.push(entry);
    const childClip = node.type === 'board' && node.clip ? (clipRect ? intersect(clipRect, rect) : rect) : clipRect;
    const childBoard = node.type === 'board' ? entry : board;
    const nextAncestors = new Set(ancestors).add(node.id);
    for (const child of node.children || []) walk(child, childClip, op, nextAncestors, childBoard, entry);
    entry.end = out.length;
  };
  walk(root, null, 1, new Set(), null);
  return { entries: out, truncated };
}

const visibleRect = (e) => (e.clipRect ? intersect(e.rect, e.clipRect) : e.rect);

function coverage(target, occluders) {
  const r = visibleRect(target);
  if (!r || area(r) === 0 || occluders.length === 0) return 0;
  let hit = 0;
  for (let i = 0; i < SAMPLES; i += 1) {
    for (let j = 0; j < SAMPLES; j += 1) {
      const px = r.x + ((i + 0.5) * r.w) / SAMPLES;
      const py = r.y + ((j + 0.5) * r.h) / SAMPLES;
      if (occluders.some((o) => px >= o.x && px <= o.x + o.w && py >= o.y && py <= o.y + o.h)) hit += 1;
    }
  }
  return hit / (SAMPLES * SAMPLES);
}

const round2 = (v) => Math.round(v * 100) / 100;

export function analyzeLayout(root, { maxIssues = 40, maxNodes = 4000 } = {}) {
  const { entries, truncated } = flatten(root, maxNodes);
  const issues = [];

  const occluders = entries.filter((e) => e.node.opaque && e.opacity >= OPAQUE_OPACITY && e.node.type !== 'text');
  const contents = entries.filter((e) => e.node.content);

  for (const c of contents) {
    // covered: opaque shapes painted later that are not inside c (its own children belong on top)
    const above = [];
    for (const o of occluders) {
      if (o.index <= c.index || o.ancestors.has(c.node.id)) continue;
      const orect = visibleRect(o);
      const inter = intersect(visibleRect(c) || c.rect, orect);
      if (inter) above.push({ o, rect: orect, overlap: area(inter) });
    }
    const cov = coverage(c, above.map((a) => a.rect));
    if (cov >= MIN_COVERAGE) {
      const by = above.sort((a, b) => b.overlap - a.overlap).slice(0, 3).map((a) => label(a.o.node));
      issues.push({
        type: 'covered',
        severity: cov >= FULL ? 'error' : 'warning',
        shape: label(c.node),
        coveredBy: by,
        coverage: round2(cov),
        fix: `Move "${c.node.name}" above ${by.map((b) => `"${b.name}"`).join(', ')} (bring-to-front-shape / bring-forward-shape), or send the covering shape back.`,
      });
    }

    // clipped by a clipping board
    // clipped: not contained in the clip rect (Lean `clipped`); report from 2% cut off
    if (c.clipRect && !containsRect(c.clipRect, c.rect)) {
      const frac = insideFraction(c.rect, c.clipRect);
      if (frac < 0.98) {
        issues.push({
          type: 'clipped',
          severity: frac < 0.5 ? 'error' : 'warning',
          shape: label(c.node),
          visible: round2(frac),
          fix: `"${c.node.name}" is cut off by its clipping board: move or resize it inside the board, or resize the board.`,
        });
        continue;
      }
    }

    // sticking out of a non-clipping parent board
    const b = c.board;
    if (b && !b.node.clip && b.node.id !== root.id && !containsRect(b.rect, c.rect)) {
      const frac = insideFraction(c.rect, b.rect);
      if (frac < 0.98) {
        issues.push({
          type: 'outside-parent',
          severity: 'warning',
          shape: label(c.node),
          parent: label(b.node),
          inside: round2(frac),
          fix: `"${c.node.name}" sticks out of "${b.node.name}": move it inside or resize the board.`,
        });
      }
    }
  }

  // text on text
  const texts = contents.filter((e) => e.node.type === 'text');
  for (let i = 0; i < texts.length; i += 1) {
    for (let j = i + 1; j < texts.length; j += 1) {
      const a = texts[i];
      const b = texts[j];
      if (a.ancestors.has(b.node.id) || b.ancestors.has(a.node.id)) continue;
      const inter = intersect(visibleRect(a), visibleRect(b));
      const smaller = Math.min(area(a.rect), area(b.rect));
      if (inter && smaller > 0 && area(inter) / smaller > 0.15) {
        issues.push({
          type: 'text-overlap',
          severity: area(inter) / smaller > 0.5 ? 'error' : 'warning',
          shape: label(a.node),
          other: label(b.node),
          overlap: round2(area(inter) / smaller),
          fix: `Texts "${a.node.name}" and "${b.node.name}" overlap: move one, or put them in a flex layout.`,
        });
      }
    }
  }

  const rank = (s) => (s === 'error' ? 0 : 1);
  issues.sort((a, b) => rank(a.severity) - rank(b.severity));
  const counts = {
    errors: issues.filter((i) => i.severity === 'error').length,
    warnings: issues.filter((i) => i.severity === 'warning').length,
  };
  return {
    checked: entries.length,
    counts,
    issues: issues.slice(0, maxIssues),
    truncated: truncated || issues.length > maxIssues,
  };
}

// ---------- SRS-41: an icon or a button that a board cuts off ----------

const ICON = 64; // largest side of an icon, and the largest height of a button

// A box as four lower bounds, one per side: an overlap is the max of each, a hull the min, and `a` is past side k of
// `b` when a[k] < b[k]. The opposite side of k is k ^ 2.
const edges = (r) => [r.x, r.y, -r.x - r.w, -r.y - r.h];
const meet = (a, b) => a.map((v, k) => Math.max(v, b[k]));
const size = (a) => Math.max(0, -a[2] - a[0]) * Math.max(0, -a[3] - a[1]);
const within = (a, b) => a.every((v, k) => v >= b[k] - EPS);
const near = (a, b) => Math.abs(a - b) <= 2; // px by which equal marks of a row may differ
const isText = (e) => e.node.type === 'text';

/** The mark that `e` is, or null. `inner` are the shapes inside it. */
function markOf(e, inner) {
  const { type } = e.node;
  const { w, h } = e.rect;
  if ((type !== 'board' && type !== 'group') || w < 16 || h < 16 || h > ICON || w > 240 || e.opacity < 0.5) return null;
  const all = [e, ...inner];
  if (all.some((s) => s.node.content && !isText(s))) return null; // an image
  const texts = inner.filter(isText);
  const shown = all.filter((s) => s.node.painted && s.node.type !== 'group');
  const is = texts.length
    // a button: one text, and a painted shape behind most of it
    ? texts.length === 1 && shown.some((s) => !isText(s) && size(meet(edges(s.rect), edges(e.rect))) > area(e.rect) / 2)
    // an icon: a path, or two painted shapes
    : w <= ICON && (inner.some((s) => s.node.path) || shown.filter((s) => s !== e).length > 1);
  return is ? { e, inner, shown, text: texts[0], box: edges(e.rect) } : null;
}

/** FR-2.6: at least three whole marks of the same size stand before it, on its line, with the same gap. */
function endsRow({ box }, marks, k) {
  const s = k ^ 2;
  const row = marks.filter((m) => m.whole && m.box[s] < box[s] && near(m.box[s] + m.box[k], box[s] + box[k])
    && near(m.box[k ^ 1], box[k ^ 1]) && near(m.box[k ^ 3], box[k ^ 3])).sort((a, b) => b.box[s] - a.box[s]);
  return row.length > 2 && [box, row[0].box, row[1].box]
    .every((next, i) => near(next[s] + row[i].box[k], box[s] + row[0].box[k]));
}

export function clippedMarks(root, labelIds = new Set()) {
  const { entries } = flatten(root, 4000);
  const inside = (e) => entries.slice(e.index + 1, e.end);

  const marks = [];
  for (let i = 0; i < entries.length; i += 1) {
    const e = entries[i];
    const mark = e.rect.w <= 240 && e.rect.h <= ICON && markOf(e, inside(e));
    if (!mark) continue;
    mark.clips = []; // the clipping boards around it, the nearest first
    for (let a = e.parent; a; a = a.parent) if (a.node.clip && a.node.type === 'board') mark.clips.push(a);
    mark.whole = mark.clips.every((c) => within(mark.box, edges(c.rect)));
    marks.push(mark);
    i = e.end - 1; // only the outermost mark
  }

  return marks.flatMap((mark) => {
    const { e, clips, inner, text } = mark;
    let whole = 0;
    let seen = 0;
    let hull = [Infinity, Infinity, Infinity, Infinity];
    for (const s of mark.shown) {
      // only what lies in the mark's own box: a mask or a board inside it hides the rest
      const own = meet(edges(s.rect), mark.box);
      if (!size(own)) continue;
      hull = hull.map((v, k) => Math.min(v, own[k]));
      whole += size(own);
      seen += size(clips.reduce((r, c) => meet(r, edges(c.rect)), own));
    }
    // FR-1.3: something is seen (rounding leaves a sliver of a flush mark), and less than 90%
    const by = seen > 1 && seen * 10 < whole * 9 && clips.find((c) => !within(hull, edges(c.rect)));
    if (!by) return [];
    const board = edges(by.rect);
    const out = board.map((v, k) => v - hull[k]);
    const k = out.indexOf(Math.max(...out));
    // FR-2.5: a drawing in a clipped board
    by.texts ??= inside(by).filter(isText);
    if ((by.rect.w <= ICON && by.rect.h <= ICON) || by.texts.every((s) => inner.includes(s))) return [];
    // FR-2.6: a card or group that is cut itself, or the end of a row. FR-3.2: a label that is reported already
    for (let a = e.parent; a !== by; a = a.parent) if (area(a.rect) > area(e.rect) && !within(edges(a.rect), board)) return [];
    if (endsRow(mark, marks, k) || labelIds.has(text?.node.id)) return [];
    return [{
      type: 'mark-clipped',
      severity: 'warning',
      shape: label(e.node),
      by: label(by.node),
      side: ['left', 'top', 'right', 'bottom'][k],
      missing: Math.round(out[k]),
      visible: round2(seen / whole),
      fix: `Move "${e.node.name}" and what lies behind it inside "${by.node.name}" or enlarge that board, unless meant.`,
    }];
  });
}

/** True when a fill or a stroke can be seen. Exported for the tests. */
export const painted = (...lists) => lists.some((list) => Array.isArray(list)
  && list.some((p) => p.strokeStyle !== 'none' && (p.fillOpacity ?? p.strokeOpacity ?? 1) > 0.01));

/** Plain node for one Penpot shape (no children). Exported for tests with fake shapes. */
export function toLayoutNode(shape) {
  const fills = Array.isArray(shape.fills) ? shape.fills : [];
  const solid = (f) => (Number.isFinite(f?.fillOpacity) ? f.fillOpacity : 1) >= OPAQUE_OPACITY
    && !!(f?.fillColor || f?.fillImage || f?.fillColorGradient);
  const hasImage = shape.type === 'image' || fills.some((f) => f?.fillImage);
  const type = shape.type;
  // strokes are one more read from Penpot: only for a small shape that no fill shows (SRS-41 NFR-1)
  const shown = type === 'text' || hasImage || painted(fills)
    || (type !== 'group' && shape.width <= ICON && shape.height <= ICON && painted(shape.strokes));
  return {
    id: shape.id,
    name: shape.name,
    type,
    x: shape.x,
    y: shape.y,
    width: shape.width,
    height: shape.height,
    hidden: shape.hidden === true || shape.visible === false,
    opacity: Number.isFinite(shape.opacity) ? shape.opacity : 1,
    opaque: type !== 'text' && type !== 'group' && (hasImage || fills.some(solid)),
    content: type === 'text' || hasImage,
    clip: type === 'board' ? shape.clipContent !== false : false,
    painted: shown,
    path: /^(path|bool)/.test(type),
  };
}
