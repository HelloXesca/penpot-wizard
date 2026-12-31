import { curateShapeOutput, removeCreated, placeInParent } from './utils';
import { MAX_NOTE } from '../projectSearch/notes';
import { findShapeAnywhere } from './api10/common';
import { shapeKind } from './selection';

export function handleGetUserData() {
  if (penpot.currentUser) {
    return {
      success: true,
      message: 'User data successfully retrieved',
      payload: {
        name: penpot.currentUser.name || '',
        id: penpot.currentUser.id,
      },
    };
  } else {
    return {
      success: false,
      message: 'Error retrieving user data',
      payload: {
        error: 'User data not available',
      },
    }
  }
}

function getAllShapesFromComponent(component) {
  const shapes = [];
  
  try {
    const mainInstance = component.mainInstance();
    if (!mainInstance) {
      return shapes;
    }

    // Recursively collect every shape
    function traverseShape(shape) {
      shapes.push(shape);
      
      // If the shape has children, walk them recursively
      if ('children' in shape && shape.children) {
        shape.children.forEach(traverseShape);
      }
    }

    traverseShape(mainInstance);
  } catch (error) {
    // If reading the mainInstance fails, return an empty array
    console.warn(`Error getting shapes from component ${component.id}:`, error);
  }

  return shapes;
}

function extractComponentData(component) {
  // Get every shape in the component
  const componentShapes = getAllShapesFromComponent(component);
  const serializedShapes = componentShapes.map(curateShapeOutput);

  return {
    id: component.id,
    libraryId: component.libraryId,
    name: component.name,
    path: component.path,
    annotation: component.annotation?.slice(0, MAX_NOTE) ?? null,
    shapes: serializedShapes,
  };
}

export function getCurrentPage() {
  const shapes = penpot.currentPage?.findShapes({}) || [];
  const serializedShapes = shapes.map(curateShapeOutput);

  // Only components from the local library
  const localComponents = penpot.library?.local?.components || [];
  const localComponentsData = localComponents.map(extractComponentData);

  // Remove duplicates by ID
  const uniqueComponents = localComponentsData.filter((component, index, self) =>
    index === self.findIndex((c) => c.id === component.id)
  );

  const colors = penpot.library?.local?.colors || [];
  const flows = penpot.currentPage?.flows || [];
  const flowsData = flows.map((f) => ({
    name: f.name,
    startingBoardId: f.startingBoard?.id,
  }));

  return {
    success: true,
    message: 'Current page successfully retrieved',
    payload: {
      name: penpot.currentPage?.name || '',
      id: penpot.currentPage?.id || '',
      shapes: serializedShapes,
      components: uniqueComponents,
      colors: colors.slice(0, 200).map(({ id, name, path, color, opacity }) => ({ id, name, path, color, opacity })),
      ...(colors.length > 200 && { colorsTotal: colors.length }),
      flows: flowsData,
    },
  };
}

export function getSelectedShapes() {
  const selection = penpot.selection || penpot.currentPage?.selection || [];
  const selectedShapes = Array.isArray(selection) ? selection : [];
  const selectedShapeIds = selectedShapes
    .map((shape) => shape?.id)
    .filter(Boolean);

  return {
    success: true,
    message: selectedShapeIds.length
      ? 'Selected shapes successfully retrieved'
      : 'No selected shapes found',
    payload: {
      selectedShapeIds,
      // SRS-12 FR-1.5: names and types too
      shapes: selectedShapes.filter((s) => s?.id).map((s) => ({ id: s.id, name: String(s.name ?? ''), type: shapeKind(s) })),
    },
  };
}

/**
 * get-shape. SRS-10 FR-2.7: finds the shape on any page (current page first); reads of other
 * pages work (Spike S-2). FR-3.8: instance data for component copies and mains.
 */
export function handleGetShape(payload) {
  const { shapeId } = payload;

  try {
    if (!shapeId || typeof shapeId !== 'string') {
      throw new Error('shapeId is required');
    }

    const found = findShapeAnywhere(shapeId);
    if (!found) {
      throw new Error(`Shape with ID ${shapeId} not found`);
    }
    const { shape, page } = found;

    return {
      success: true,
      message: 'Shape retrieved successfully',
      payload: {
        shape: { ...curateShapeOutput(shape), ...instanceData(shape) },
        pageId: page.id,
        ...(page.id !== penpot.currentPage?.id ? { pageName: page.name, onOpenPage: false } : {}),
      },
    };
  } catch (error) {
    return {
      success: false,
      message: `Error getting shape: ${error instanceof Error ? error.message : String(error)}`,
      payload: {
        error: error instanceof Error ? error.message : String(error),
      },
    };
  }
}

/** SRS-10 FR-3.8: componentId, libraryId, isMainInstance, isCopy, variantValues ({} for plain shapes). */
function instanceData(shape) {
  try {
    if (typeof shape.isComponentInstance !== 'function' || !shape.isComponentInstance()) return {};
    const component = shape.component?.() ?? null;
    let variantValues;
    try {
      if (component && typeof component.isVariant === 'function' && component.isVariant()) variantValues = { ...component.variantProps };
    } catch {
      variantValues = undefined;
    }
    return {
      componentId: component?.id ?? null,
      libraryId: component?.libraryId ?? null,
      isMainInstance: !!shape.isComponentMainInstance?.(),
      isCopy: !!shape.isComponentCopyInstance?.(),
      ...(variantValues ? { variantValues } : {}),
    };
  } catch {
    return {};
  }
}

function applyBasicShapeParams(shape, params = {}) {
  const { name, x, y, parentX, parentY, width, height, parentId, zIndex } = params;

  let parent = null;
  if (parentId) {
    parent = penpot.currentPage?.getShapeById(parentId);
  }
  if (!parent) {
    parent = penpot.currentPage?.root || null;
  }
  if (parent) placeInParent(parent, shape, typeof zIndex === 'number' ? zIndex : undefined);

  if (name) {
    shape.name = name;
  }

  if (width && height) {
    shape.resize(width, height);
  }

  if (x !== undefined) {
    shape.x = x;
  }
  if (y !== undefined) {
    shape.y = y;
  }
  if (parentX !== undefined) {
    shape.parentX = parentX;
  }
  if (parentY !== undefined) {
    shape.parentY = parentY;
  }
}

export function handleCreateShapeFromSvg(payload) {
  const { svgString, params } = payload || {};

  let group;
  try {
    if (!svgString || typeof svgString !== 'string') {
      throw new Error('svgString is required');
    }

    group = penpot.createShapeFromSvg(svgString);
    if (!group) {
      throw new Error('Failed to create shape from SVG');
    }

    applyBasicShapeParams(group, params);

    return {
      success: true,
      message: 'SVG shape created successfully',
      payload: {
        shape: curateShapeOutput(group),
      },
    };
  } catch (error) {
    const left = removeCreated(group);
    return {
      success: false,
      message: `error creating svg shape: ${error}${left.note ?? ''}`,
      payload: {
        error: error instanceof Error ? error.message : String(error),
        ...(left.shapeId && { shapeId: left.shapeId }),
      },
    };
  }
}

export function handleGetFonts(payload) {
  const { query, limit = 20 } = payload || {};

  try {
    if (!query || typeof query !== 'string') {
      return {
        success: false,
        message: 'query (string) is required',
        payload: { error: 'Missing or invalid query' },
      };
    }

    const fontsContext = penpot.fonts;
    if (!fontsContext || typeof fontsContext.findAllByName !== 'function') {
      return {
        success: false,
        message: 'Fonts API not available in this Penpot version',
        payload: { error: 'penpot.fonts.findAllByName is not available' },
      };
    }

    const matches = fontsContext.findAllByName(query.trim()) || [];
    const capped = Array.isArray(matches)
      ? matches.slice(0, Math.min(limit, 20))
      : [];

    const fonts = capped.map((f) => ({
      name: f?.name ?? f?.fontFamily ?? '',
      fontId: f?.fontId ?? '',
      fontFamily: f?.fontFamily ?? f?.name ?? '',
    }));

    return {
      success: true,
      message: `Found ${fonts.length} font(s) matching "${query}"`,
      payload: {
        query: query.trim(),
        fonts,
        totalMatches: Array.isArray(matches) ? matches.length : 0,
      },
    };
  } catch (error) {
    return {
      success: false,
      message: `Error searching fonts: ${error?.message || String(error)}`,
      payload: {
        error: error instanceof Error ? error.message : String(error),
        query: query || '',
      },
    };
  }
}

export async function handleAddImage(payload) {
  const { name, data, mimeType, url } = payload;

  try {
    let imageCreatedData;
    if (url) {
      imageCreatedData = await penpot.uploadMediaUrl(name || `image-${Date.now()}`, url);
    } else if (data && mimeType) {
      imageCreatedData = await penpot.uploadMediaData(name, data, mimeType);
    } else {
      throw new Error('Provide either url or (data and mimeType)');
    }

    if (imageCreatedData) {
      return {
        success: true,
        message: 'Image added successfully',
        payload: {
          newImageData: imageCreatedData,
        },
      };
    } else {
      throw new Error('error creating image in Penpot');
    }
  } catch (error) {
    return {
      success: false,
      message: `error adding image ${name || 'unknown'}: ${error}`,
      payload: {
        error: error instanceof Error ? error.message : String(error),
      },
    };
  }
}

