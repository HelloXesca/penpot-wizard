// SRS-26 FR-3.6, FR-5.2: the `use-text-style` fix kind.
import { findLibraryTypography } from './drawHandlers/helpers';
import { appliedTokenName } from './drawHandlers/tokenHandlers';
import { LIMITS } from '../utils/fixActions';
import { STYLE_KEYS, STYLE_TOKENS, differing } from '../utils/textStyle';

const shapeOf = (target, pp) => pp.currentPage.getShapeById(target.id);
const valuesOf = (shape) => Object.fromEntries(STYLE_KEYS.map((k) => [k, shape[k] === 'mixed' ? null : shape[k]]));

export const useTextStyle = {
  target: 'layer',
  max: LIMITS['use-text-style'],
  hold: true,
  check(pp, { asset, args }) {
    let typography;
    try {
      typography = findLibraryTypography(args.typographyId, args.libraryId);
    } catch {
      return { reason: 'asset-gone' };
    }
    if (!asset?.value) return { reason: 'bad' };
    if (differing(typography, asset.value).length) return { reason: 'asset-changed' };
    return { args: { typography } };
  },
  read(target, pp) {
    const shape = shapeOf(target, pp);
    return shape ? { ...valuesOf(shape), token: STYLE_TOKENS.some((a) => !!appliedTokenName(shape, a)) } : null;
  },
  // a token the user put on meanwhile is kept (FR-3.6)
  same: (read, expects) => !read.token && Object.values(read).every((v) => v != null) && !differing(read, expects[0]).length,
  write(target, pp, { typography }) {
    const shape = shapeOf(target, pp);
    if (typeof shape.applyTypography === 'function') shape.applyTypography(typography);
    else typography.applyToText(shape);
  },
  wrote: (target, pp, { typography }) => !differing(valuesOf(shapeOf(target, pp)), typography).length,
  restore(target, pp, before) {
    const shape = shapeOf(target, pp);
    for (const k of STYLE_KEYS) shape[k] = before[k];
  },
};
