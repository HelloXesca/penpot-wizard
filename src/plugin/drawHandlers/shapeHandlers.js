import { pathCommandsToSvgString, curateShapeOutput, removeCreated, checkLayoutCell } from '../utils';
import { PenpotShapeType } from '../../types/types';
import { asInside } from '../api10/ownShapes';
import { setParamsToShape, setParamsToBoard, applyModifyParamsToShape, writeReport, sameFont } from './helpers';
import { findFont } from '../api10/library';

const NOT_AUTO_WIDTH = 'The box keeps the width given and grows in height, so its growType is auto-height, not auto-width.';
const HEIGHT_NOT_USED = 'The height was not used: this text box grows with its words. To set a height, give growType "fixed".';

export function handleDrawShape(payload) {
  const { shapeType, params } = payload;

  let newShape;
  try {
    switch (shapeType) {
      case PenpotShapeType.RECTANGLE:
        newShape = penpot.createRectangle();
        break;
      case PenpotShapeType.ELLIPSE:
        newShape = penpot.createEllipse();
        break;
      case PenpotShapeType.PATH:
        params.content = pathCommandsToSvgString(params.content);
        newShape = penpot.createPath();
        break;
      case PenpotShapeType.TEXT:
        newShape = penpot.createText(params.characters);
        delete params.characters;
        // a new text has line height 1; a text style keeps its own (SRS-10 FR-3.6)
        if (!params.typographyId) params.lineHeight ??= 1;
        break;
      case PenpotShapeType.BOARD:
        newShape = penpot.createBoard();
        break;
      default:
        throw new Error('Invalid shape type');
    }

    if (!newShape) {
      throw new Error('Failed to create shape');
    }

    if (params && Object.keys(params).length > 0) {
      if (shapeType === PenpotShapeType.BOARD) {
        setParamsToBoard(newShape, params);
      } else {
        setParamsToShape(newShape, params);
      }
    }

    const report = writeReport('Shape drawn', newShape, params);
    return {
      success: true,
      message: report.message,
      payload: {
        shape: curateShapeOutput(newShape),
        ...report.extra,
      },
    };
  } catch (error) {
    console.error('error drawing shape:', error);
    const { shapeId, note = '' } = removeCreated(newShape);
    return {
      success: false,
      message: `error drawing shape ${shapeType}: ${error}${note}`,
      payload: {
        error: error instanceof Error ? error.message : String(error),
        ...(shapeId && { shapeId }),
      },
    };
  }
}

export function handleModifyShape(payload) {
  const { shapeId, propertiesToModify, propertiesToRemove } = payload;

  try {
    let shape = penpot.currentPage?.getShapeById(shapeId);
    if (!shape) {
      throw new Error(`Shape with ID ${shapeId} not found`);
    }

    const notes = {};
    shape = applyModifyParamsToShape(shape, propertiesToModify || {}, propertiesToRemove || [], notes);

    const report = writeReport('Shape modified', shape, propertiesToModify);
    return {
      success: true,
      message: [report.message, notes.heightNotUsed && HEIGHT_NOT_USED, notes.notAutoWidth && NOT_AUTO_WIDTH].filter(Boolean).join('. '),
      payload: {
        shape: curateShapeOutput(shape),
        ...report.extra,
        ...notes,
      },
    };
  } catch (error) {
    console.error('error modifying shape:', error);
    return {
      success: false,
      message: `error modifying shape ${shapeId}: ${error}`,
      payload: {
        error: error instanceof Error ? error.message : String(error),
      },
    };
  }
}

export function handleModifyTextRange(payload) {
  const { shapeId, start, end, props } = payload;

  try {
    const shape = penpot.currentPage?.getShapeById(shapeId);
    if (!shape) {
      throw new Error(`Shape with ID ${shapeId} not found`);
    }
    if (shape.type !== PenpotShapeType.TEXT) {
      throw new Error(`Shape with ID ${shapeId} is not a text shape`);
    }

    const characters = typeof shape.characters === 'string' ? shape.characters : '';
    const textLength = characters.length;

    if (start > end) {
      throw new Error('Invalid range: start must be less than or equal to end');
    }
    if (start < 0 || end < 0 || end > textLength) {
      throw new Error(`Invalid range: must be within 0 and ${textLength}`);
    }

    const range = shape.getRange(start, end);
    if (!range) {
      throw new Error('Failed to get text range');
    }

    const rangeProps = { ...props };
    // SRS-10 FR-6.3: a font by its own name, which the read-back below then expects
    const font = findFont(rangeProps.fontFamily);
    if (font) rangeProps.fontFamily = font.name;
    const appliedKeys = [];
    Object.keys(rangeProps).forEach((key) => {
      const value = rangeProps[key];
      if (value === null) {
        delete range[key];
        appliedKeys.push(key);
      } else if (value !== undefined) {
        range[key] = value;
        appliedKeys.push(key);
      }
    });

    const valueMatches = (a, b) => {
      if (a === b) return true;
      if (a == null || b == null) return false;
      return String(a).trim() === String(b).trim();
    };

    const rejectedProps = [];
    for (const key of appliedKeys) {
      if (key === 'characters') continue;
      const proposedValue = rangeProps[key];
      if (proposedValue == null) continue;
      const currentValue = shape[key];
      // Penpot reads "Source Sans Pro" back as "sourcesanspro"
      const ok = currentValue === 'mixed' || valueMatches(currentValue, proposedValue)
        || (key === 'fontFamily' && sameFont(shape, rangeProps));
      if (!ok) {
        rejectedProps.push({
          key,
          proposed: proposedValue,
          actual: currentValue,
        });
      }
    }

    if (rejectedProps.length > 0) {
      const msgs = rejectedProps.map(
        (r) => `${r.key} '${r.proposed}' rejected (actual: ${r.actual})`
      );
      return {
        success: false,
        message: `Text range modification failed: ${msgs.join('; ')}`,
        payload: {
          error: msgs.join('. '),
          rejectedProps,
          shape: curateShapeOutput(shape),
        },
      };
    }

    const curated = curateShapeOutput(shape);
    for (const key of appliedKeys) {
      if (key === 'characters') continue;
      const proposedValue = rangeProps[key];
      const currentValue = shape[key];
      curated[key] =
        currentValue === 'mixed'
          ? 'mixed'
          : proposedValue != null && valueMatches(currentValue, proposedValue)
            ? proposedValue
            : currentValue;
    }

    return {
      success: true,
      message: 'Text range modified successfully',
      payload: {
        shape: curated,
      },
    };
  } catch (error) {
    console.error('error modifying text range:', error);
    return {
      success: false,
      message: `error modifying text range ${shapeId}: ${error}`,
      payload: {
        error: error instanceof Error ? error.message : String(error),
      },
    };
  }
}

export function handleRotateShape(payload) {
  const { shapeId, angle, center } = payload;

  try {
    const shape = penpot.currentPage?.getShapeById(shapeId);
    if (!shape) {
      throw new Error(`Shape with ID ${shapeId} not found`);
    }

    if (center === undefined) {
      shape.rotate(angle);
    } else {
      shape.rotate(angle, center);
    }

    return {
      success: true,
      message: 'Shape rotated successfully',
      payload: {
        shape: curateShapeOutput(shape),
      },
    };
  } catch (error) {
    console.error('error rotating shape:', error);
    return {
      success: false,
      message: `error rotating shape ${shapeId}: ${error}`,
      payload: {
        error: error instanceof Error ? error.message : String(error),
      },
    };
  }
}

export function handleCloneShape(payload) {
  const { shapeId, ...params } = payload;

  let clonedShape;
  try {
    const shape = penpot.currentPage?.getShapeById(shapeId);
    if (!shape) {
      throw new Error(`Shape with ID ${shapeId} not found`);
    }

    // before the clone exists: in a grid it would push its neighbours on
    checkLayoutCell(params.layoutCell, params.parentId, shape);

    const libraryComponent = shape.component();
    if (libraryComponent) {
      clonedShape = libraryComponent.instance();
    } else {
      clonedShape = shape.clone();
    }

    if (!clonedShape) {
      throw new Error(`Failed to clone shape ${shapeId}`);
    }

    if (params && Object.keys(params).length > 0) {
      setParamsToShape(clonedShape, params);
    }

    const report = writeReport('Shape cloned', clonedShape, params);
    return {
      success: true,
      message: report.message,
      payload: {
        ...asInside(clonedShape),
        shape: curateShapeOutput(clonedShape),
        ...report.extra,
      },
    };
  } catch (error) {
    const left = removeCreated(clonedShape);
    return {
      success: false,
      message: `error cloning shape ${shapeId}: ${error}${left.note ?? ''}`,
      payload: {
        error: error instanceof Error ? error.message : String(error),
        ...(left.shapeId && { shapeId: left.shapeId }),
      },
    };
  }
}

export function handleDeleteShape(payload) {
  const { shapeId } = payload;

  try {
    const shape = penpot.currentPage?.getShapeById(shapeId);
    if (!shape) {
      throw new Error(`Shape with ID ${shapeId} not found`);
    }

    shape.remove();

    return {
      success: true,
      message: 'Shape deleted successfully',
      payload: {
        shapeId: shapeId,
        deleted: true,
      },
    };
  } catch (error) {
    console.error('error deleting shape:', error);
    return {
      success: false,
      message: `error deleting shape ${shapeId}: ${error}`,
      payload: {
        error: error instanceof Error ? error.message : String(error),
      },
    };
  }
}
