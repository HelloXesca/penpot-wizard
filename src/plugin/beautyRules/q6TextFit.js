// Q-6 Text that does not fit (SRS-17 FR-7). Pure.
import { linesBox, textContentBox } from './containers';
import { cleanName, fmt, GUARD, labelOf, r1, r2 } from './shared';
import { framed, underIcon } from './quality';

/** Overlap.ov: the overlap of two intervals (negative when they are apart). */
export const ov = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);

/** Overlap.collide: two boxes overlap by more than eps on both axes. */
export const collide = (eps, a, b) => ov(a.x0, a.x1, b.x0, b.x1) > eps + GUARD && ov(a.y0, a.y1, b.y0, b.y1) > eps + GUARD;

/** Overlap.overflows: the content `c` sticks out of `frame` by more than eps on some side. */
export const overflows = (eps, frame, c) =>
  frame.x0 - c.x0 > eps + GUARD || c.x1 - frame.x1 > eps + GUARD || frame.y0 - c.y0 > eps + GUARD || c.y1 - frame.y1 > eps + GUARD;

const out = (eps, v) => (v > eps + GUARD ? v : 0);

/** FR-7.3: the content box of a text, and whether it is known (measured lines). */
function contentOf(info) {
  const cb = textContentBox(info.node);
  if (cb.source === 'line-box') return { x0: cb.x[0], y0: cb.y[0], x1: cb.x[1], y1: cb.y[1], known: true };
  const b = info.box;
  return { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, known: false };
}

/** FR-7.1: what can stick out is the lines of the text, not the tallest of its letters. */
function linesOf(n) {
  // with sizes or line heights mixed, that of the first letter says nothing of the other lines
  const b = linesBox(n.textBounds, n.mixedLines ? null : n.fontSize, n.lineHeight);
  return { x0: b.x, y0: b.y, x1: b.x + b.width, y1: b.y + b.height };
}

/** FR-7.1: the nearest framed ancestor of a text, not above the text's unit. */
function frameOf(ctx, info) {
  const top = info.unit.info;
  for (let p = info.parent; p; p = p.parent) {
    if (!p.rotated && framed(ctx, p)) return p;
    if (p === top) break;
  }
  return null;
}

/** FR-7.2: the unit whose texts are compared with this one: the control it is in, else its own unit. */
function bucketOf(info) {
  let control = null;
  for (let u = info.unit; u; u = u.parent) if (u.role === 'control') control = u;
  return (control ?? info.unit).id;
}

const words = (dx, dy, a, b) => [dx ? `${fmt(dx)} px ${a}` : null, dy ? `${fmt(dy)} px ${b}` : null].filter(Boolean).join(' and ');

function overflow(ctx, info, c) {
  const eps = ctx.tol.eps;
  const n = info.node;
  const label = labelOf(n);
  // the text's own box: a fixed text whose lines do not fit
  const b = info.box;
  const ownX = n.growType !== 'auto-width' ? out(eps, b.x0 - c.x0) + out(eps, c.x1 - b.x1) : 0;
  // by height alone: where the bounds start depends on the letters
  const ownY = n.growType === 'fixed' ? out(eps, c.y1 - c.y0 - b.h) : 0;
  if (ownX || ownY) {
    const fix = { action: 'resize', shapeId: n.id, text: `Make its box ${words(ownX, ownY, 'wider', 'taller')}, or shorten the text` };
    if (ownX) fix.width = r1(b.w + ownX);
    if (ownY) fix.height = r1(b.h + ownY);
    ctx.report({
      rule: 'Q-6',
      variant: 'box',
      level: 'warning',
      unitLevel: false,
      shapes: [info],
      measured: { kind: 'overflow', of: 'box', wider: r1(ownX), taller: r1(ownY) },
      limit: eps,
      excess: r2(Math.max(b.w > 0 ? ownX / b.w : 0, b.h > 0 ? ownY / b.h : 0)),
      keyNumbers: { lengths: [ownX, ownY] },
      message: `"${label}" is ${words(ownX, ownY, 'wider', 'taller')} than its box`,
      fix,
    });
  }
  const frame = frameOf(ctx, info);
  if (!frame) return;
  const f = frame.box;
  // content that lies wholly outside the frame is not overflow (N-53, SRS-5 §3.2)
  if (!collide(eps, f, c) || !overflows(eps, f, c)) return;
  const l = f.x0 - c.x0;
  const r = c.x1 - f.x1;
  const t = f.y0 - c.y0;
  const bt = c.y1 - f.y1;
  const dx = out(eps, l) + out(eps, r);
  const dy = out(eps, t) + out(eps, bt);
  // FR-7.4 per axis: out on both sides, the frame grows by d + 2 x padding (its layout padding, else 0) and the
  // text goes to the padding; out on one side, by d + padding, the padding being the inset the text keeps on
  // the side that fits when it is anchored there (Q-1's 25%)
  const anchor = ctx.tol.q1.anchor;
  const axis = (lo, hi, size, a, z) => {
    const oLo = out(eps, lo);
    const oHi = out(eps, hi);
    if (!oLo && !oHi) return { pad: 0, grow: 0, shift: 0 };
    if (oLo && oHi) {
      const pad = frame.node.layout ? Math.max(0, Math.min(frame.node[a] ?? 0, frame.node[z] ?? 0)) : 0;
      return { pad, grow: oLo + oHi + 2 * pad, shift: oLo + pad };
    }
    const inset = oLo ? -hi : -lo;
    const pad = inset > 0 && inset <= anchor * size + GUARD ? inset : 0;
    return { pad, grow: oLo + oHi + pad, shift: oLo ? oLo + pad : 0 };
  };
  const ax = axis(l, r, f.w, 'paddingLeft', 'paddingRight');
  const ay = axis(t, bt, f.h, 'paddingTop', 'paddingBottom');
  const gw = ax.grow;
  const gh = ay.grow;
  const name = cleanName(frame.node);
  const mvFrame = { shapeId: frame.node.id, dx: 0, dy: 0 };
  if (dx) mvFrame.width = r1(f.w + gw);
  if (dy) mvFrame.height = r1(f.h + gh);
  const sx = r1(ax.shift);
  const sy = r1(ay.shift);
  const moves = [mvFrame];
  if (!info.managed && (sx || sy)) moves.push({ shapeId: n.id, dx: sx, dy: sy });
  ctx.report({
    rule: 'Q-6',
    variant: 'overflow',
    level: 'warning',
    unitLevel: false,
    shapes: [info],
    container: frame,
    measured: { kind: 'overflow', of: 'frame', wider: r1(dx), taller: r1(dy), padding: r1(Math.max(ax.pad, ay.pad)), growWidth: r1(gw), growHeight: r1(gh) },
    limit: eps,
    excess: r2(Math.max(f.w > 0 ? dx / f.w : 0, f.h > 0 ? dy / f.h : 0)),
    keyNumbers: { lengths: [dx, dy] },
    message: `"${label}" is ${words(dx, dy, 'wider', 'taller')} than "${name}"`,
    fix: {
      action: 'resize',
      shapeId: frame.node.id,
      ...(dx ? { width: mvFrame.width } : {}),
      ...(dy ? { height: mvFrame.height } : {}),
      moves,
      text: `Make "${name}" ${words(gw, gh, 'wider', 'taller')}, or shorten the text`,
    },
  });
}

function run(ctx) {
  const t = ctx.tol.q6;
  const eps = ctx.tol.eps;
  const buckets = new Map();
  let seen = 0;
  for (const info of ctx.index.order) {
    const n = info.node;
    if (n.type !== 'text' || !info.inScope || info.rotated || underIcon(info)) continue;
    seen += 1;
    if (seen > t.maxTexts) break;
    const c = contentOf(info);
    if (c.known) overflow(ctx, info, linesOf(n));
    const key = bucketOf(info);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push({ info, c });
  }
  const byRead = (a, b) => (Math.abs(a.c.y0 - b.c.y0) > eps ? a.c.y0 - b.c.y0 : Math.abs(a.c.x0 - b.c.x0) > eps ? a.c.x0 - b.c.x0 : a.info.node.id < b.info.node.id ? -1 : 1);
  for (const list of buckets.values()) {
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        if (!collide(eps, list[i].c, list[j].c)) continue;
        const [a, b] = [list[i], list[j]].sort(byRead);
        const ox = ov(a.c.x0, a.c.x1, b.c.x0, b.c.x1);
        const oy = ov(a.c.y0, a.c.y1, b.c.y0, b.c.y1);
        const small = Math.min((a.c.x1 - a.c.x0) * (a.c.y1 - a.c.y0), (b.c.x1 - b.c.x0) * (b.c.y1 - b.c.y0));
        const an = labelOf(a.info.node);
        const bn = labelOf(b.info.node);
        const beside = Math.abs(b.c.x0 - a.c.x0) >= Math.abs(b.c.y0 - a.c.y0);
        const space = Number.isFinite(b.info.node.fontSize) ? b.info.node.fontSize / 4 : 4;
        const mv = beside ? { shapeId: b.info.node.id, dx: r1(a.c.x1 - b.c.x0 + space), dy: 0 } : { shapeId: b.info.node.id, dx: 0, dy: r1(a.c.y1 - b.c.y0) };
        ctx.report({
          rule: 'Q-6',
          variant: 'collision',
          level: 'warning',
          unitLevel: false,
          shapes: [a.info, b.info],
          measured: { kind: 'collision', overlapX: r1(ox), overlapY: r1(oy) },
          limit: eps,
          excess: r2(small > 0 ? (ox * oy) / small : 1),
          keyNumbers: { lengths: [ox, oy] },
          message: `"${an}" and "${bn}" are drawn over each other`,
          fix: {
            action: 'separate',
            shapeId: b.info.node.id,
            ...(b.info.managed ? {} : { dx: mv.dx, dy: mv.dy, moves: [mv] }),
            text: `Move "${bn}" below or beside "${an}", or merge them into one text`,
          },
        });
      }
    }
  }
}

export const q6 = {
  id: 'Q-6',
  name: 'Text that does not fit',
  levels: ['warning'],
  need: ['text', 'textBounds', 'layout', 'strokes'],
  siblings: false,
  run,
};
