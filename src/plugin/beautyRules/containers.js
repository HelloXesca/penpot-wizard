// Containers and text content boxes (SRS-15 FR-2.1, FR-2.2). Pure.
import { boxOf, containsBox, union } from './shared';

/** FR-2.2: the interval the glyphs of a text cover, per axis. */
export function textContentBox(node) {
  const tb = node.textBounds;
  if (tb && [tb.x, tb.y, tb.width, tb.height].every(Number.isFinite) && tb.width > 0 && tb.height > 0) {
    return { x: [tb.x, tb.x + tb.width], y: [tb.y, tb.y + tb.height], source: 'line-box' };
  }
  const own = boxOf(node);
  const x = [own.x0, own.x1];
  const y = [own.y0, own.y1];
  if (node.growType === 'auto-width') return { x, y, source: 'box' };
  return {
    x: node.align === 'center' ? x : null,
    y: node.growType === 'auto-height' || node.verticalAlign === 'center' ? y : null,
    source: 'box',
  };
}

const BUTTON_NAME = /button|btn|chip|tag|badge|pill/i;

export const isButtonLike = (node) => !!node.component || BUTTON_NAME.test(String(node.name ?? ''));

/** Penpot gives null for a top alignment. */
export const isTopAligned = (node) => node.type === 'text' && (node.verticalAlign ?? 'top') === 'top';

/**
 * FR-2.2: the rows of a top-aligned text whose lines were not measured, when it is clearly one line
 * (no break, and a width that holds its characters). null otherwise.
 */
export function topLine(node) {
  const chars = String(node.characters ?? '');
  const count = node.charCount ?? chars.length;
  if (!isTopAligned(node) || !Number.isFinite(node.fontSize) || chars.includes('\n') || count > chars.length) return null;
  if (count * node.fontSize * 0.6 > node.width) return null;
  const own = boxOf(node);
  return [own.y0, own.y0 + Math.min(own.h, node.fontSize * (node.lineHeight ?? 1.2))];
}

export const hasCentringSignal = (boxNode, textNode) =>
  textNode.align === 'center' || !!boxNode.component || BUTTON_NAME.test(String(boxNode.name ?? ''));

const isText = (i) => i.node.type === 'text';

/** FR-2.1 case 2: the text is in the shape; or its box is no larger, only shifted, and its glyphs are all inside. */
function sitsIn(S, T, eps) {
  if (containsBox(S.box, T.box, eps)) return true;
  if (T.box.w > S.box.w + eps || T.box.h > S.box.h + eps) return false;
  const c = textContentBox(T.node);
  const glyphs = { x0: c.x ? c.x[0] : T.box.x0, x1: c.x ? c.x[1] : T.box.x1, y0: c.y ? c.y[0] : T.box.y0, y1: c.y ? c.y[1] : T.box.y1 };
  return containsBox(S.box, glyphs, eps);
}

/**
 * FR-2.1 cases 1 and 3, for one node.
 * Returns null, { kind: 'flex', axes, content } or { kind: 'box', text, icon, backgrounds, signal }.
 */
export function classifyBox(info, tol) {
  const n = info.node;
  const eps = tol.eps;
  if (n.layout === 'flex') {
    const row = n.dir === 'row' || n.dir === 'row-reverse' || n.dir == null;
    const main = n.justifyContent === 'center';
    const cross = n.alignItems === 'center';
    const axes = row ? { x: main, y: cross } : { x: cross, y: main };
    const content = info.children.filter((c) => c.managed);
    return (axes.x || axes.y) && content.length ? { kind: 'flex', axes, content } : null;
  }
  const t = tol.b1;
  const boxy = n.type === 'board' || n.type === 'group' || !!n.component;
  if (!boxy || n.layout || info.box.h > t.maxHeight || info.box.w > t.maxWidth || info.rotated) return null;
  const texts = info.children.filter(isText);
  if (texts.length !== 1 || texts[0].rotated) return null;
  const text = texts[0];
  const others = info.children.filter((c) => c !== text);
  const below = (c) => c.index < text.index;
  const holds = (c, content) => below(c) && containsBox(c.box, content, eps);
  const signal = hasCentringSignal(n, text.node);
  if (others.every((c) => holds(c, text.box))) return { kind: 'box', text, icon: null, backgrounds: others, signal };
  for (const icon of others) {
    if (isText(icon) || icon.box.w > t.iconMax || icon.box.h > t.iconMax) continue;
    const content = union([text.box, icon.box]);
    const rest = others.filter((c) => c !== icon);
    if (rest.every((c) => holds(c, content))) return { kind: 'box', text, icon, backgrounds: rest, signal };
  }
  return null;
}

/** FR-2.1 case 2: texts of `parentInfo` laid over a rectangle or board that holds only them. */
export function siblingButtons(parentInfo, tol) {
  const kids = parentInfo.children;
  if (kids.length > tol.b2.maxChildren) return [];
  const eps = tol.eps;
  const own = parentInfo.container?.kind === 'box' ? parentInfo.container.text : null;
  const out = [];
  for (const T of kids) {
    if (!isText(T) || T.managed || T.rotated || T === own) continue;
    const cands = kids.filter(
      (S) =>
        S.index < T.index &&
        (S.node.type === 'rectangle' || S.node.type === 'board') &&
        S.box.h <= tol.b1.maxHeight &&
        !S.rotated &&
        sitsIn(S, T, eps),
    );
    let best = null;
    for (const S of cands) {
      const ok = !kids.some((o) => o !== T && isText(o) && o.index > S.index && containsBox(S.box, o.box, eps));
      if (!ok) continue;
      const area = S.box.w * S.box.h;
      if (!best || area < best.area || (area === best.area && S.index > best.S.index)) best = { S, area };
    }
    if (best) {
      const S = best.S;
      out.push({ text: T, box: S, signal: T.node.align === 'center' || !!S.node.component || BUTTON_NAME.test(String(S.node.name ?? '')) });
    }
  }
  return out;
}

/** siblingButtons per parent, shared by B-1 and B-2 through the run's cache. */
export function buttonsOf(ctx, parent) {
  const key = 'buttons:' + parent.node.id;
  let pairs = ctx.cache.get(key);
  if (!pairs) {
    pairs = siblingButtons(parent, ctx.tol);
    ctx.cache.set(key, pairs);
  }
  return pairs;
}
