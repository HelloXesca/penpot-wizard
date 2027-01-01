// SRS-26 FR-3.6, FR-5.5: the `use-token` fix kind. Penpot writes a token some ms after the call, after its layout wait
// too (TR-1), and applying it again takes it off (U-7): it writes only where there is no token, and the undo block stays
// open until the layers show what was written.
import { appliedTokenName } from './drawHandlers/tokenHandlers';
import { waitForLayout, waitUntil } from './layoutWait';
import { LIMITS } from '../utils/fixActions';
import { TOKEN_EPS, TOKEN_PROPS } from '../utils/tokenProps';

// TR-1: 100 layers took 856 ms at most
const WAIT_MS = 3000;
const ALSO = Object.fromEntries(Object.values(TOKEN_PROPS).filter((p) => p.also).map((p) => [p.attrs[0], p.also]));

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

const tokensOn = (shape, attrs) => attrs.map((a) => [a, 'all', ...(ALSO[a] ?? [])]
  .map((k) => appliedTokenName(shape, k)).find(Boolean) ?? null);
const holds = (shape, expects) => expects.every((e) => valuesOf(shape, e.property).every((v) => Math.abs(v - e.value) <= TOKEN_EPS));
const attrsOf = (expects) => expects.flatMap((e) => TOKEN_PROPS[e.property].attrs);

// a layer that cannot be read has nothing to wait for and shows nothing
const ask = (fn, or) => {
  try {
    return fn?.() ?? or;
  } catch {
    return or;
  }
};

/** Takes this token off the properties that have it: applying it again does that (U-7), also some ms later. */
function takeOff(shape, token, attrs, made) {
  const mine = attrs.filter((a) => appliedTokenName(shape, a) === token.name);
  if (!mine.length) return;
  shape.applyToken(token, mine);
  made.done = () => mine.every((a) => appliedTokenName(shape, a) !== token.name);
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
    // kept: it can be read when another page is open
    const shape = shapeOf(target, pp);
    const attrs = attrsOf(expects);
    shape.applyToken(token, attrs);
    made.done = () => tokensOn(shape, attrs).every(Boolean);
    made.shows = () => tokensOn(shape, attrs).some(Boolean);
  },
  async wait(mades) {
    const all = await waitUntil(() => mades.every((made) => ask(made.done, true)), WAIT_MS);
    await waitForLayout(2000);
    // TR-1: with no token on any layer, they may only be late
    return all ? 'ok' : mades.some((made) => ask(made.shows, false)) ? 'timeout' : 'none';
  },
  wrote: () => true,
  // a write that threw applied nothing: `failed` while the layer is there
  restore: (target, pp) => !!shapeOf(target, pp),
  settle(target, pp, { token }, expects, made, go, waited) {
    // from here a wait is only for what is taken off
    made.done = null;
    // Penpot ignores a write to a layer of another page, so the token could not be taken off
    if (pp.currentPage.id !== made.pageId) return 'unknown';
    const shape = shapeOf(target, pp);
    if (!shape) return 'skipped';
    const attrs = attrsOf(expects);
    // edited meanwhile: left alone, whether or not Penpot still shows the token
    const ours = holds(shape, expects);
    const now = tokensOn(shape, attrs);
    if (waited === 'none' && !now.some(Boolean)) return 'unknown';
    if (ours && go && now.every((t) => t === token.name)) return 'fixed';
    takeOff(shape, token, attrs, made);
    // a layer that cannot take the property gets no token and no error
    return !ours || !go || now.some((t) => t && t !== token.name) ? 'skipped' : 'failed';
  },
};
