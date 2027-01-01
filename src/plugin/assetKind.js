// SRS-25 FR-6.3: `rename-asset` (only a change of case) and `move-asset-folder`, for an asset of this file. As tried
// in Penpot (U-9, T-4a): the id and the links stay, no wait is needed, and one variant moves its whole set.
import { allComponents } from './api10/components';
import { LIMITS } from '../utils/fixActions';

const LISTS = { component: 'components', colour: 'colors', typography: 'typographies' };
const find = (pp, { id }, { assetType }) => {
  const lib = pp.library.local;
  return Array.from(assetType === 'component' ? allComponents(lib) : lib[LISTS[assetType]]).find((a) => a.id === id);
};

const assetKind = (kind, allowed) => ({
  target: 'asset',
  max: LIMITS[kind],
  hold: false,
  check: (pp, { expects }) => (expects.every(([e] = []) => e && Object.hasOwn(LISTS, e.assetType) && typeof e.to === 'string' && e.to && allowed(e))
    ? { args: {} } : { reason: 'bad' }),
  read(target, pp, [e]) {
    const a = find(pp, target, e);
    return a ? { assetType: e.assetType, name: a.name, path: a.path } : null;
  },
  same: (read, [e]) => read.name === e.name && read.path === e.path,
  write(target, pp, args, [e]) {
    find(pp, target, e)[e.field] = e.to;
  },
  // Penpot splits a "/" of a name into folders: both are read back
  wrote(target, pp, args, [e], before) {
    const a = find(pp, target, e);
    const now = { ...before, [e.field]: e.to };
    return !!a && a.name === now.name && a.path === now.path;
  },
  restore(target, pp, before) {
    const a = find(pp, target, { assetType: before.assetType });
    for (const key of ['path', 'name']) if (a[key] !== before[key]) a[key] = before[key];
  },
});

export const renameAsset = assetKind('rename-asset', (e) => (e.field === 'name' || e.field === 'path')
  && !(e.field === 'name' && e.to.includes('/')) && e.to.toLowerCase() === String(e[e.field]).toLowerCase());
export const moveAssetFolder = assetKind('move-asset-folder', (e) => e.field === 'path');
