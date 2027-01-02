import { asMade } from '../api10/ownShapes';
import { holdsUsers } from '../script/protected';
import { curateShapeOutput, placeInParent, putAt } from '../utils';
import { PenpotShapeType } from '../../types/types';

export function handleConvertShapesToBoard(payload) {
  const { shapeIds, name } = payload || {};

  try {
    const shapes = shapeIds.map((id) => {
      const shape = penpot.currentPage?.getShapeById(id);
      if (!shape) {
        throw new Error(`Shape with ID ${id} not found`);
      }
      return shape;
    });

    const targetShape = shapes.length === 1 ? shapes[0] : penpot.group(shapes);

    if (!targetShape) {
      throw new Error('Failed to prepare shapes for conversion');
    }

    if (targetShape.type === PenpotShapeType.BOARD) {
      return {
        success: true,
        message: 'Shape is already a board',
        payload: {
          board: curateShapeOutput(targetShape),
        },
      };
    }

    const parent = targetShape.parent;
    const insertIndex = targetShape.parentIndex ?? 0;

    // read before the shape leaves the layout; an absolute child has no cell and no place in the flow
    const absolute = !!targetShape.layoutChild?.absolute;
    const { row, column, rowSpan, columnSpan } = (!absolute && parent.grid && targetShape.layoutCell) || {};
    const { x, y } = targetShape;

    const board = penpot.createBoard();

    board.name = name || targetShape.name || 'Board';
    board.x = targetShape.x;
    board.y = targetShape.y;
    board.horizontalSizing = 'auto';
    board.verticalSizing = 'auto';

    board.resize(targetShape.width, targetShape.height);

    board.appendChild(targetShape);
    // the board takes the shape's place (SRS-10 FR-1.9)
    if (absolute) {
      if (parent.grid) {
        // appendChild would take the last cell and push its child on; insertChild at 0 takes none
        parent.insertChild(0, board);
        board.setParentIndex(insertIndex);
      } else {
        putAt(parent, board, insertIndex);
      }
      board.layoutChild.absolute = true;
      board.x = x;
      board.y = y;
    } else if (parent.grid) {
      if (row && column) {
        // the old cell still holds the id of the shape that left, so an append there would push the
        // neighbours on: an append at 0, 0 clears it first
        parent.grid.appendChild(board, 0, 0);
        parent.grid.appendChild(board, row, column);
      } else {
        placeInParent(parent, board);
      }
      if (rowSpan > 1) board.layoutCell.rowSpan = rowSpan;
      if (columnSpan > 1) board.layoutCell.columnSpan = columnSpan;
    } else {
      putAt(parent, board, insertIndex);
    }

    if (targetShape.type === PenpotShapeType.GROUP) {
      penpot.ungroup(targetShape);
    }

    return {
      success: true,
      message: 'Shapes converted to board successfully',
      payload: {
        board: curateShapeOutput(board),
      },
    };
  } catch (error) {
    return {
      success: false,
      message: `Error converting shapes to board: ${error instanceof Error ? error.message : String(error)}`,
      payload: {
        error: error instanceof Error ? error.message : String(error),
      },
    };
  }
}

export function handleConvertShapesToComponent(payload) {
  const { shapeIds, name } = payload || {};

  try {
    const shapes = shapeIds.map((id) => {
      const shape = penpot.currentPage?.getShapeById(id);
      if (!shape) {
        throw new Error(`Shape with ID ${id} not found`);
      }
      return shape;
    });
    if (shapes.length === 1 && shapes[0].component()) {
      console.log('shape is already a component', shapes[0].name, shapes[0].component(), shapes[0].isComponentInstance(), shapes[0].isComponentHead(), shapes[0].isComponentMainInstance(), shapes[0].isComponentRoot(), shapes[0].componentRoot());
      return {
        success: true,
        message: 'Shape is already a component',
        payload: {
          component: curateShapeOutput(shapes[0]),
        },
      };
    }

    const theirs = holdsUsers(shapes);
    const component = penpot.library.local.createComponent(shapes);

    component.name = name;

    return {
      success: true,
      message: 'Shapes converted to component successfully',
      payload: {
        component: curateShapeOutput(component),
        ...asMade(theirs ? [] : [component.id]),
      },
    };
  } catch (error) {
    return {
      success: false,
      message: `Error converting shapes to component: ${error instanceof Error ? error.message : String(error)}`,
      payload: {
        error: error instanceof Error ? error.message : String(error),
      },
    };
  }
}
