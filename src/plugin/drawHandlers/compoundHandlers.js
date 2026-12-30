import { curateShapeOutput, checkLayoutCell } from '../utils';
import { PenpotShapeType } from '../../types/types';
import { setParamsToShape } from './helpers';

const BOOLEAN_TYPES = ['union', 'difference', 'exclude', 'intersection'];

/** Ungroups and reads back (Penpot can ignore a call without an error, spike S-2). */
function undone(group) {
  // read now: after ungroup the old object's id is "", and getShapeById("") throws
  const { id } = group;
  try {
    penpot.ungroup(group);
    return { done: !penpot.currentPage?.getShapeById(id), id };
  } catch {
    return { done: false, id };
  }
}

export function handleCreateGroup(payload) {
  const { shapeIds, ...properties } = payload || {};

  let group;
  try {
    if (!Array.isArray(shapeIds) || shapeIds.length === 0) throw new Error('At least one shape ID is required');
    const shapes = shapeIds.map((shapeId) => {
      const shape = penpot.currentPage?.getShapeById(shapeId);
      if (!shape) throw new Error(`Shape with ID ${shapeId} not found`);
      return shape;
    });
    checkLayoutCell(properties.layoutCell, properties.parentId, shapes[0]);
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
    // SRS-10 FR-1.8: ungroup, never remove: the group holds the user's shapes. They are not put
    // back where they were (it did not work reliably in Penpot), so the answer says so.
    let note = '';
    let extra = {};
    if (group) {
      const { done, id } = undone(group);
      if (done) {
        note = ` The group was undone: the shapes are no longer grouped, and may have moved, been turned or changed order: ${shapeIds.join(', ')}. Undo the change or check them.`;
        extra = { mayHaveChanged: shapeIds };
      } else {
        note = ` The group could not be undone: ${id}.`;
        extra = { shapeId: id };
      }
    }
    return {
      success: false,
      message: `error creating group: ${String(error).replace(/\.$/, '')}.${note}`,
      payload: {
        error: error instanceof Error ? error.message : String(error),
        ...extra,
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

    checkLayoutCell(params.layoutCell, params.parentId, shapes[0]);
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
