// SRS-26 FR-3, FR-5.1: what each fix kind reads, compares and writes. A kind is one checkedWrite kind plus
// `target` ('layer' or 'asset') and `check(pp, payload)` -> { args } or { reason }.
import { moveAssetFolder, renameAsset } from './assetKind';
import { sameValue } from './checkedWrite';
import { findLibraryColor } from './drawHandlers/helpers';
import { replaceWithComponent } from './replaceKind';
import { useTextStyle } from './textStyleKind';
import { useToken } from './tokenKind';

const OPACITY_EPS = 0.01 + 1e-9;
const LISTS = {
  fill: { key: 'fills', color: 'fillColor', opacity: 'fillOpacity', ref: 'fillColorRefId', token: 'fill', make: (c, old) => ({ ...c.asFill(), fillOpacity: old.fillOpacity ?? 1 }) },
  stroke: {
    key: 'strokes', color: 'strokeColor', opacity: 'strokeOpacity', ref: 'strokeColorRefId', token: 'strokeColor',
    // the link gives the colour; width, alignment and style stay
    make: (c, old) => {
      const { strokeWidth, strokeStyle, strokeAlignment } = old;
      return { ...old, ...c.asStroke(), strokeOpacity: old.strokeOpacity ?? 1, strokeWidth, strokeStyle, strokeAlignment };
    },
  },
};

const hex = (v) => {
  const h = String(v ?? '').replace('#', '').toLowerCase();
  return h.length === 3 ? [...h].map((c) => c + c).join('') : h;
};
const shapeOf = (target, pp) => pp.currentPage.getShapeById(target.id);

function paintAt(shape, { property, index }) {
  const l = LISTS[property];
  const paint = shape[l.key]?.[index];
  if (!paint) return null;
  return { color: hex(paint[l.color]), opacity: paint[l.opacity] ?? 1, ref: paint[l.ref] ?? null, token: !!(shape.tokens?.[l.token] || shape.tokens?.all) };
}

const linkColour = {
  target: 'layer',
  check(pp, { asset, args }) {
    let colour;
    try {
      colour = findLibraryColor(args.colorId, args.libraryId);
    } catch {
      return { reason: 'asset-gone' };
    }
    const value = asset?.value;
    if (!value) return { reason: 'bad' }; // without it a changed asset cannot be told (FR-3.6)
    if (hex(colour.color) !== hex(value.color) || Math.abs((colour.opacity ?? 1) - value.opacity) > OPACITY_EPS) return { reason: 'asset-changed' };
    return { args: { colour } };
  },
  read(target, pp, expects) {
    const shape = shapeOf(target, pp);
    if (!shape) return null;
    const paints = expects.map((e) => paintAt(shape, e));
    if (paints.some((p) => !p)) return null;
    return { paints, lists: Object.fromEntries(expects.map((e) => [e.property, Array.from(shape[LISTS[e.property].key])])) };
  },
  // a link or a token the user made meanwhile is kept (FR-3.6)
  same: (read, expects) => expects.every((e, i) => {
    const p = read.paints[i];
    return p.color === hex(e.color) && Math.abs(p.opacity - e.opacity) <= OPACITY_EPS && !p.ref && !p.token;
  }),
  write(target, pp, { colour }, expects) {
    const shape = shapeOf(target, pp);
    for (const property of new Set(expects.map((e) => e.property))) {
      const l = LISTS[property];
      const list = Array.from(shape[l.key]);
      for (const e of expects) if (e.property === property) list[e.index] = l.make(colour, list[e.index]);
      shape[l.key] = list;
    }
  },
  wrote(target, pp, { colour }, expects, before) {
    const shape = shapeOf(target, pp);
    const linked = expects.every((e) => {
      const p = paintAt(shape, e);
      return p?.ref === colour.id && p.color === hex(colour.color) && Math.abs(p.opacity - e.opacity) <= OPACITY_EPS;
    });
    // the other paints are as they were
    return linked && Object.entries(before.lists).every(([property, list]) => {
      const now = Array.from(shape[LISTS[property].key]);
      const named = new Set(expects.filter((e) => e.property === property).map((e) => e.index));
      return now.length === list.length && list.every((paint, i) => named.has(i) || sameValue(now[i], paint));
    });
  },
  restore(target, pp, read) {
    const shape = shapeOf(target, pp);
    for (const [property, list] of Object.entries(read.lists)) shape[LISTS[property].key] = list;
  },
  hold: false,
};

export const FIX_KINDS = {
  'link-colour': linkColour, 'use-token': useToken, 'use-text-style': useTextStyle, 'replace-with-component': replaceWithComponent,
  'rename-asset': renameAsset, 'move-asset-folder': moveAssetFolder,
};

/** For tests and SRS-25. */
export const registerFixKind = (name, kind) => {
  FIX_KINDS[name] = kind;
};
