// R-3 Copy of a component (SRS-26 FR-1.2 to FR-1.5), strong matches as Warnings and weak ones as Hints. `ctx.options.reuse.mains`: the signatures of the
// mains, in the FR-1.4 order.
import { mainIndex, matchKey, partSignature, shapeIndex, strongMatch, weakMatch } from '../../utils/reuseParts';
import { cleanName } from './shared';
import { actionFor } from '../../utils/fixActions';
import { blockedReason, componentAsset, insideCopy, sizeKey, variantText } from './componentParts';

/** FR-1.3: a main, and a layer inside one, is not compared with its own component nor with a sibling variant. */
function ownComponents(info, mains) {
  const ids = new Set();
  for (let p = info; p; p = p.parent) if (p.node.component === 'main' && p.node.componentId) ids.add(p.node.componentId);
  if (!ids.size) return () => false;
  const sets = new Set(mains.filter((m) => ids.has(m.id) && m.set).map((m) => m.set));
  return (main) => ids.has(main.id) || (!!main.set && sets.has(main.set));
}

const MAX_WEAK = 6; // the asset and five choices

function run(ctx) {
  const mains = ctx.options.reuse?.mains ?? [];
  if (!mains.length) return;
  const byKey = mainIndex(mains);
  const byShape = shapeIndex(mains);
  const detached = new Set(ctx.reported('R-5').map((d) => d.shapes[0].node.id));
  for (const info of ctx.index.order) {
    const n = info.node;
    if (n.isPage || !info.inScope || (n.type !== 'group' && n.type !== 'board') || detached.has(n.id) || insideCopy(info)) continue;
    const signature = partSignature(n);
    const built = signature && byShape.get(signature.shape);
    if (!built) continue;
    const own = ownComponents(info, mains);
    const strong = (byKey.get(matchKey(signature)) ?? []).filter((m) => !own(m) && strongMatch(signature, m.signature));
    const weak = !strong.length;
    // a main is no copy that looks different
    if (weak && n.component === 'main' && n.componentRoot) continue;
    const found = weak ? built.filter((m) => !own(m) && weakMatch(signature, m.signature)).slice(0, MAX_WEAK) : strong;
    if (!found.length) continue;
    const assets = found.map((m) => componentAsset(m));
    const asset = assets[0];
    const variant = variantText(found[0]);
    ctx.report({
      action: actionFor('replace-with-component', {
        targets: [{ type: 'layer', id: n.id }], pageId: ctx.options.reuse.pageId ?? null, expects: [[]], lossless: false,
        asset: assets.length > 1 ? { ...asset, choices: assets.slice(1) } : asset,
        unavailable: blockedReason(info),
      }),
      rule: 'R-3', variant: `${weak ? 'weak' : 'strong'}:${signature.shape}`, level: weak ? 'hint' : 'warning', shapes: [info], unitLevel: false,
      measured: { kind: 'component', componentId: asset.id },
      limit: 0,
      excess: 0,
      fix: { action: 'replace-with-component', shapeId: n.id, text: `Replace it with ${asset.name} (${asset.libraryName})` },
      keyNumbers: { lengths: sizeKey(n) },
      message: `${cleanName(n)} ${weak ? 'is built like' : 'looks like the component'} ${asset.name}${
        variant ? `, variant ${variant}` : ''} (${asset.libraryName})${weak ? ', but looks different' : ''}`,
      asset: assets.length > 1 ? { ...asset, choices: assets.slice(1) } : asset,
    });
  }
}

export const r3 = {
  id: 'R-3',
  name: 'Copy of a component',
  levels: ['warning', 'hint'],
  need: ['reuse', 'parts', 'strokes', 'radius', 'component', 'componentIds'],
  reuse: true,
  run,
};
