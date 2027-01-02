// What R-3, R-4 and R-5 share (SRS-26 FR-1, FR-5.3). Pure; runs in the panel.
import { UNAVAILABLE } from '../../utils/fixActions';
import { safeName } from '../../utils/selectionContext';

export const THIS = 'this file';

/** True when the layer or a parent of it is a copy of a component: its values come from the main. */
export const insideCopy = (info) => {
  for (let p = info; p; p = p.parent) if (p.node.component === 'copy') return true;
  return false;
};

/** The two paint lists of a layer, as R-1 and the B-9 button read them; `tokens`: the token names that bind them. */
export const PAINTS = [
  { property: 'fill', tokens: ['fill', 'all'], list: (n) => (n.fills ?? []).map((p, i) => ({ ...p, i })) },
  { property: 'stroke', tokens: ['strokeColor', 'all'], list: (n) => (n.strokes ?? []).map((s) => ({ ...s, kind: s.kind ?? 'solid' })) },
];

export const boundTo = (node, names) => !!node.tokens && node.tokens.some((t) => names.includes(t));

const holdsMain = (node) => (node.children ?? []).some((c) => c.component === 'main' || holdsMain(c));

/** FR-5.3: why a part has no replace button, as the check already knows. */
export function blockedReason(info) {
  // replacing a main would take the component from its copies
  if (info.node.component === 'main') return UNAVAILABLE.main;
  if (holdsMain(info.node)) return UNAVAILABLE.holdsMain;
  if (info.node.locked) return UNAVAILABLE.locked;
  if (info.node.flipped || (info.node.rotation ?? 0) % 360 !== 0) return UNAVAILABLE.rotated;
  return info.parent?.node.layout === 'grid' ? UNAVAILABLE.grid : null;
}

export const componentName = (main) => safeName([main.path, main.name].map((s) => String(s ?? '').trim()).filter(Boolean).join(' / '));

export const variantText = (main) => (main.set ? safeName(Object.entries(main.props ?? {}).map(([k, v]) => `${k}=${v}`).join(', ')) : '');

export const componentAsset = (main) => ({
  type: 'component', id: main.id, libraryId: main.libraryId, libraryName: safeName(main.libraryName ?? THIS), name: componentName(main),
});

/** FR-2.2: the rounded size is part of the finding's key. */
export const sizeKey = (node) => [node.width, node.height];
