import { curateShapeOutput } from '../utils';
import { PenpotShapeType } from '../../types/types';
import { applyModifyParamsToShape, writeReport } from './helpers';

export function handleModifyBoard(payload) {
  const { shapeId, propertiesToModify, propertiesToRemove } = payload;

  try {
    let board = penpot.currentPage?.getShapeById(shapeId);
    if (!board) {
      throw new Error(`Board with ID ${shapeId} not found`);
    }
    if (board.type !== PenpotShapeType.BOARD) {
      throw new Error(`Shape with ID ${shapeId} is not a board`);
    }

    board = applyModifyParamsToShape(board, propertiesToModify || {}, propertiesToRemove || []);

    const report = writeReport('Board modified', board, propertiesToModify);
    return {
      success: true,
      message: report.message,
      payload: {
        board: curateShapeOutput(board),
        ...report.extra,
      },
    };
  } catch (error) {
    console.error('error modifying board:', error);
    return {
      success: false,
      message: `error modifying board ${shapeId}: ${error}`,
      payload: {
        error: error instanceof Error ? error.message : String(error),
      },
    };
  }
}
