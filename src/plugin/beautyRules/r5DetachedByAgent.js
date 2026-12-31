// R-5 Detached by the agent (SRS-26 FR-1.2, FR-1.9). `ctx.options.reuse.detached`: the plugin's notes of this session.
import { partSignature } from '../../utils/reuseParts';
import { actionFor } from '../../utils/fixActions';
import { safeName } from '../../utils/selectionContext';
import { blockedReason, componentAsset, insideCopy, sizeKey } from './componentParts';

function run(ctx) {
  for (const note of ctx.options.reuse?.detached ?? []) {
    const info = ctx.index.byId.get(note.id);
    if (!info || info.node.isPage || !info.inScope || info.node.component || insideCopy(info)) continue;
    const asset = componentAsset({ id: note.componentId, libraryId: note.libraryId, libraryName: note.libraryName, name: note.name });
    const signature = partSignature(info.node);
    ctx.report({
      action: actionFor('replace-with-component', {
        targets: [{ type: 'layer', id: info.node.id }], pageId: ctx.options.reuse.pageId ?? null, expects: [[]], lossless: false,
        asset, unavailable: blockedReason(info), wording: 'link-back',
      }),
      rule: 'R-5', variant: `detached:${signature?.shape ?? ''}`, level: 'hint', shapes: [info], unitLevel: false,
      measured: { kind: 'detached', componentId: safeName(note.componentId) },
      limit: 0,
      excess: 0,
      fix: { action: 'replace-with-component', shapeId: info.node.id, text: `Link it back to ${asset.name}` },
      keyNumbers: { lengths: sizeKey(info.node) },
      message: `The agent detached this from ${asset.name}. It no longer follows the component`,
      asset,
    });
  }
}

export const r5 = {
  id: 'R-5',
  name: 'Detached by the agent',
  levels: ['hint'],
  need: ['reuse', 'parts', 'strokes', 'radius', 'component', 'componentIds'],
  reuse: true,
  run,
};
