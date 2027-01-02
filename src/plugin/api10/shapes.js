// SRS-10 FR-6.4 to FR-6.6: masks, flatten, SVG import. Writes go through the gate with
// { pageWrite, undo }: the target shapes are on the open page (FR-2.6, FR-2.7).
import { API10_QUERY_TYPES as Q } from './queryTypes';
import { brief, errorText, fail, notApplied, ok, pp } from './common';
import { placeInParent, removeCreated } from '../utils';
import { findSvgProblems } from './svgFilter';
import { asInside } from './ownShapes';

const SVG_MAX_CHARS = 256 * 1024;

/** Shapes on the open page, in the order given, or the list of ids not found. */
function shapesHere(ids) {
  const page = pp().currentPage;
  const shapes = [];
  const missing = [];
  for (const id of ids ?? []) {
    const s = page.getShapeById(id);
    if (s) shapes.push(s);
    else missing.push(id);
  }
  return { shapes, missing };
}

const missingMessage = (missing) => `Shape(s) not found on the open page: ${missing.join(', ')}.`;

/** FR-6.4: group the shapes and make the bottom one the mask (Penpot's own rule for masks). */
export function handleCreateMask(payload) {
  const { shapeIds, name } = payload ?? {};
  const { shapes, missing } = shapesHere(shapeIds);
  if (missing.length) return fail(missingMessage(missing));
  if (shapes.length < 2) return fail('A mask needs at least 2 shapes: the bottom one masks the others.');
  const group = pp().group(shapes);
  if (!group) return notApplied('grouping the shapes for the mask');
  if (name) group.name = name;
  group.makeMask();
  const after = pp().currentPage.getShapeById(group.id);
  if (!after || typeof after.isMask !== 'function' || !after.isMask()) return notApplied('the mask', { groupId: group.id });
  const children = Array.from(after.children ?? []);
  return ok(`Mask group "${after.name}" created.`, {
    groupId: after.id,
    name: after.name,
    maskShape: brief(children[0] ?? null),
    shapeIds: children.map((c) => c.id),
  });
}

export function handleRemoveMask(payload) {
  const { groupId } = payload ?? {};
  const group = pp().currentPage.getShapeById(groupId);
  if (!group) return fail(missingMessage([groupId]));
  if (group.type !== 'group' || typeof group.isMask !== 'function') return fail(`Shape "${group.name}" is not a group.`);
  if (!group.isMask()) return fail(`Group "${group.name}" is not a mask.`);
  group.removeMask();
  if (pp().currentPage.getShapeById(groupId)?.isMask()) return notApplied(`removing the mask of "${group.name}"`);
  return ok(`Group "${group.name}" is no longer a mask.`, { groupId });
}

/** FR-6.5 */
export function handleFlattenShapes(payload) {
  const { shapeIds } = payload ?? {};
  const { shapes, missing } = shapesHere(shapeIds);
  if (missing.length) return fail(missingMessage(missing));
  const paths = Array.from(pp().flatten(shapes) ?? []);
  const page = pp().currentPage;
  const pathIds = paths.map((p) => p?.id).filter((id) => id && page.getShapeById(id));
  if (!pathIds.length || pathIds.length < paths.length) return notApplied('flattening the shapes', { pathIds });
  return ok(`Flattened ${shapes.length} shape(s) into ${pathIds.length} path(s).`, { pathIds });
}

/** FR-6.6: createShapeFromSvg after the filter; never createShapeFromSvgWithImages (NFR-4). */
export function handleImportSvg(payload) {
  const { svg, name, parentId, x, y, width } = payload ?? {};
  if (typeof svg !== 'string' || !svg.trim()) return fail('svg is required.');
  if (svg.length > SVG_MAX_CHARS) return fail(`The SVG is ${Math.ceil(svg.length / 1024)} KB; the limit is 256 KB.`);
  const problems = findSvgProblems(svg);
  if (problems.length) {
    return fail(`The SVG was not imported. Remove ${problems.join('; ')}.`, { problems });
  }
  const page = pp().currentPage;
  let parent = null;
  if (parentId) {
    parent = page.getShapeById(parentId);
    if (!parent || typeof parent.appendChild !== 'function') return fail(`Board or group ${parentId} not found on the open page.`);
  }
  const shape = pp().createShapeFromSvg(svg);
  if (!shape) return fail('Penpot could not read the SVG.');
  try {
    shape.name = name;
    if (parent) placeInParent(parent, shape);
    if (typeof width === 'number' && width > 0 && shape.width > 0) {
      shape.resize(width, (shape.height * width) / shape.width);
    }
    if (x !== undefined) shape.x = x;
    if (y !== undefined) shape.y = y;
  } catch (err) {
    // SRS-10 FR-1.8: leave no half-made import behind
    const left = removeCreated(shape);
    return fail(`The SVG was not imported: ${errorText(err)}.${left.note ?? ''}`, left.shapeId ? { shapeId: left.shapeId } : {});
  }

  const after = page.getShapeById(shape.id);
  if (!after) return notApplied('the imported SVG');
  if (after.name !== name) return notApplied(`the name "${name}"`, { shapeId: after.id });
  if (parent && after.parent?.id !== parent.id) return notApplied(`placing the SVG in "${parent.name}"`, { shapeId: after.id });
  return ok(`SVG imported as "${after.name}".`, {
    ...asInside(after),
    shape: { id: after.id, name: after.name, type: after.type, x: after.x, y: after.y, width: after.width, height: after.height, parentId: after.parent?.id ?? null },
  });
}

const write = { pageWrite: true, undo: true };

export const shapeHandlers10 = {
  [Q.CREATE_MASK]: { run: handleCreateMask, gate: write },
  [Q.REMOVE_MASK]: { run: handleRemoveMask, gate: write },
  [Q.FLATTEN_SHAPES]: { run: handleFlattenShapes, gate: write },
  [Q.IMPORT_SVG]: { run: handleImportSvg, gate: write },
};
