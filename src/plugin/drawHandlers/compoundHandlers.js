import { curateShapeOutput } from '../utils';
import { PenpotShapeType } from '../../types/types';
import { setParamsToShape } from './helpers';

const BOOLEAN_TYPES = ['union', 'difference', 'exclude', 'intersection'];

/** Where and how each shape is before it is grouped, so a failed create-group can put it back. */
const placesOf = (shapes) => shapes.filter(Boolean).map((shape) => ({
  shape,
  parent: shape.parent,
  index: shape.parentIndex,
  x: shape.x,
  y: shape.y,
  width: shape.width,
  height: shape.height,
  rotation: shape.rotation,
  flipX: shape.flipX,
  flipY: shape.flipY,
}));

/** Numbers within 0.5 px (or degrees) count as equal. */
const near = (a, b) => a === b || Math.abs(a - b) <= 0.5;

/** A flex or grid parent places its children itself. */
const inLayout = (parent) => !!(parent?.flex || parent?.grid);

/** Runs one restore step; what did not work shows in the read-back. */
function attempt(step) {
  try {
    step();
  } catch {
    // reported by the read-back
  }
}

function isBack({ shape, parent, index, x, y, width, height, rotation, flipX, flipY }) {
  if (parent && (shape.parent?.id !== parent.id || shape.parentIndex !== index)) return false;
  if (!near(shape.width, width) || !near(shape.height, height) || !near(shape.rotation, rotation)) return false;
  if (shape.flipX !== flipX || shape.flipY !== flipY) return false;
  return inLayout(parent) || (near(shape.x, x) && near(shape.y, y));
}

/** Puts the shapes back after an ungroup; returns the ids of those that did not go back. */
function putBack(places) {
  // All to the end of their old parent first, then lowest index first: each insert then finds the
  // shapes below it in place, however insertChild counts.
  for (const { shape, parent } of places) {
    if (parent) attempt(() => parent.insertChild(parent.children.length, shape));
  }
  for (const { shape, parent, index } of [...places].sort((a, b) => a.index - b.index)) {
    if (parent) attempt(() => parent.insertChild(index, shape));
  }
  for (const { shape, parent, x, y, width, height, rotation, flipX, flipY } of places) {
    attempt(() => { if (!near(shape.rotation, rotation)) shape.rotation = rotation; });
    attempt(() => { if (shape.flipX !== flipX) shape.flipX = flipX; });
    attempt(() => { if (shape.flipY !== flipY) shape.flipY = flipY; });
    attempt(() => { if (!near(shape.width, width) || !near(shape.height, height)) shape.resize(width, height); });
    // position last: the steps above can move the shape
    if (!inLayout(parent)) {
      attempt(() => { if (!near(shape.x, x)) shape.x = x; });
      attempt(() => { if (!near(shape.y, y)) shape.y = y; });
    }
  }
  return places.filter((place) => {
    try {
      return !isBack(place);
    } catch {
      return true;
    }
  }).map((place) => place.shape.id);
}

/** Ungroups and reads back (Penpot can ignore a call without an error, spike S-2). */
function undone(group) {
  try {
    penpot.ungroup(group);
    return !penpot.currentPage?.getShapeById(group.id);
  } catch {
    return false;
  }
}

export function handleCreateGroup(payload) {
  const { shapeIds, ...properties } = payload || {};

  let group;
  let places = [];
  try {
    const shapes = (shapeIds || []).map((shapeId) => penpot.currentPage?.getShapeById(shapeId));
    places = placesOf(shapes);
    group = penpot.group(shapes);

    if (!group) {
      throw new Error('Failed to create group');
    }

    setParamsToShape(group, properties);

    return {
      success: true,
      message: 'Group created successfully',
      payload: {
        group: curateShapeOutput(group),
        shapes: Array.isArray(shapeIds)
          ? shapeIds.map((shapeRef) => {
              const shapeId = typeof shapeRef === 'string' ? shapeRef : shapeRef.shapeId;
              const shape = penpot.currentPage?.getShapeById(shapeId);
              return shape ? curateShapeOutput(shape) : { id: shapeId };
            })
          : undefined,
      },
    };
  } catch (error) {
    // SRS-10 FR-1.8: ungroup, never remove (the group holds the user's shapes), then put them back.
    let left;
    let notRestored = [];
    if (group) {
      if (undone(group)) notRestored = putBack(places);
      else left = group.id;
    }
    let note = left ? ` The group could not be undone: ${left}.` : '';
    if (notRestored.length) note += ` These shapes could not be put back: ${notRestored.join(', ')}.`;
    return {
      success: false,
      message: `error creating group: ${error}${note}`,
      payload: {
        error: error instanceof Error ? error.message : String(error),
        ...(left && { shapeId: left }),
        ...(notRestored.length && { notRestored }),
      },
    };
  }
}

export function handleCreateBoolean(payload) {
  const { boolType, shapeIds, ...params } = payload || {};

  let booleanShape;
  try {
    if (!BOOLEAN_TYPES.includes(boolType)) {
      throw new Error(`Invalid boolType. Must be one of: ${BOOLEAN_TYPES.join(', ')}`);
    }
    if (!shapeIds || !Array.isArray(shapeIds) || shapeIds.length < 2) {
      throw new Error('At least 2 shape IDs are required for boolean operation');
    }

    const shapes = shapeIds.map((id) => {
      const shape = penpot.currentPage?.getShapeById(id);
      if (!shape) {
        throw new Error(`Shape with ID ${id} not found`);
      }
      return shape;
    });

    booleanShape = penpot.createBoolean(boolType, shapes);
    if (!booleanShape) {
      throw new Error(`Failed to create boolean shape (${boolType})`);
    }

    if (params && Object.keys(params).length > 0) {
      setParamsToShape(booleanShape, params);
    }

    return {
      success: true,
      message: `Boolean shape (${boolType}) created successfully`,
      payload: {
        shape: curateShapeOutput(booleanShape),
      },
    };
  } catch (error) {
    console.error('error creating boolean shape:', error);
    // SRS-10 FR-1.8: the boolean holds the source shapes, so it stays; its id is reported.
    const left = booleanShape?.id;
    return {
      success: false,
      message: `error creating boolean shape: ${error}${left ? ` The boolean shape was created and stays: ${left}.` : ''}`,
      payload: {
        error: error instanceof Error ? error.message : String(error),
        ...(left && { shapeId: left }),
      },
    };
  }
}

export function handleUngroupShape(payload) {
  const { groupId } = payload || {};

  try {
    const group = penpot.currentPage?.getShapeById(groupId);
    if (!group) {
      throw new Error(`Shape with ID ${groupId} not found`);
    }
    if (group.type !== PenpotShapeType.GROUP) {
      throw new Error(
        `Shape with ID ${groupId} is not a group. Use this tool only for groups.`
      );
    }

    penpot.ungroup(group);

    return {
      success: true,
      message: 'Group ungrouped successfully',
      payload: {
        groupId,
        ungrouped: true,
      },
    };
  } catch (error) {
    console.error('error ungrouping shape:', error);
    return {
      success: false,
      message: `error ungrouping group ${groupId}: ${error}`,
      payload: {
        error: error instanceof Error ? error.message : String(error),
      },
    };
  }
}
