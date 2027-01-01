// SRS-26 FR-3.6, FR-5.5: the `use-token` fix kind. A token cannot be read back in the step that applies it, and applying
// it again takes it off (U-7): it writes only where there is no token, and settles after the wait.
import { appliedTokenName } from './drawHandlers/tokenHandlers';
import { LIMITS } from '../utils/fixActions';
import { TOKEN_EPS, TOKEN_PROPS } from '../utils/tokenProps';

const shapeOf = (target, pp) => pp.currentPage.getShapeById(target.id);
const PADDING = { paddingTop: ['topPadding', 'verticalPadding'], paddingRight: ['rightPadding', 'horizontalPadding'], paddingBottom: ['bottomPadding', 'verticalPadding'], paddingLeft: ['leftPadding', 'horizontalPadding'] };

/** The numbers of a property as the layer has them now; NaN where it has none. */
function valuesOf(shape, property) {
  if (property === 'radius') return TOKEN_PROPS.radius.attrs.map((k) => Number(shape[k]));
  if (property === 'fontSize') return [Number(shape.fontSize)];
  if (property === 'strokeWidth') return [shape.strokes?.length === 1 ? Number(shape.strokes[0].strokeWidth) : NaN];
  const layout = shape.flex ?? shape.grid;
  if (!layout) return [NaN];
  const keys = PADDING[property] ?? [property];
  const key = keys.find((k) => Number.isFinite(layout[k])) ?? keys[0];
  return [Number(layout[key])];
}

const tokensOn = (shape, attrs) => attrs.map((a) => appliedTokenName(shape, a) ?? appliedTokenName(shape, 'all')
  ?? (a === 'fontSize' ? appliedTokenName(shape, 'typography') : null) ?? null);
const holds = (shape, expects) => expects.every((e) => valuesOf(shape, e.property).every((v) => Math.abs(v - e.value) <= TOKEN_EPS));
const attrsOf = (expects) => expects.flatMap((e) => TOKEN_PROPS[e.property].attrs);

/** Takes this token off the properties that have it: applying it again does that (U-7). */
function takeOff(shape, token, attrs) {
  const mine = attrs.filter((a) => appliedTokenName(shape, a) === token.name);
  if (mine.length) shape.applyToken(token, mine);
}

export const useToken = {
  target: 'layer',
  max: LIMITS['use-token'],
  hold: true,
  check(pp, { asset, args }) {
    const active = Array.from(pp.library.local.tokens?.sets ?? []).filter((s) => s.active);
    const token = active.flatMap((s) => Array.from(s.tokens)).find((t) => t.id === args?.tokenId);
    if (!token) return { reason: 'asset-gone' };
    const value = asset?.value;
    if (!value) return { reason: 'bad' };
    if (token.type !== value.type || !(Math.abs(Number(token.resolvedValue) - value.value) <= TOKEN_EPS)) return { reason: 'asset-changed' };
    return { args: { token } };
  },
  read(target, pp, expects) {
    const shape = shapeOf(target, pp);
    return shape ? { values: expects.map((e) => valuesOf(shape, e.property)), tokens: tokensOn(shape, attrsOf(expects)) } : null;
  },
  // any token on the property is kept: a second apply would take the user's own off
  same: (read, expects) => read.tokens.every((t) => !t)
    && expects.every((e, i) => read.values[i].every((v) => Math.abs(v - e.value) <= TOKEN_EPS)),
  write(target, pp, { token }, expects, made) {
    made.pageId = pp.currentPage.id;
    shapeOf(target, pp).applyToken(token, attrsOf(expects));
  },
  wrote: () => true,
  // a write that threw applied nothing: `failed` while the layer is there
  restore: (target, pp) => !!shapeOf(target, pp),
  settle(target, pp, { token }, expects, made, go, waited) {
    // Penpot ignores a write to a layer of another page, so the token could not be taken off
    if (pp.currentPage.id !== made.pageId) return 'unknown';
    const shape = shapeOf(target, pp);
    if (!shape) return 'skipped';
    const attrs = attrsOf(expects);
    // edited meanwhile: left alone, whether or not Penpot still shows the token
    if (!holds(shape, expects)) {
      takeOff(shape, token, attrs);
      return 'skipped';
    }
    const now = tokensOn(shape, attrs);
    if (now.every((t) => !t)) return waited === 'ok' ? 'failed' : 'unknown';
    const all = now.every((t) => t === token.name);
    if (all && go) return 'fixed';
    takeOff(shape, token, attrs);
    return 'skipped';
  },
};
