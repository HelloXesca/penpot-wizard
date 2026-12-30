/**
 * Converts an array of PathCommand objects to an SVG path string.
 * This is necessary because Penpot's plugin API only accepts SVG strings for path content,
 * not the PathCommand[] array format.
 * 
 * @param commands - Array of PathCommand objects
 * @returns SVG path string (e.g., "M50,50 L150,50 L100,150 Z")
 * 
 * @example
 * ```js
 * const commands = [
 *   { command: 'move-to', params: { x: 50, y: 50 } },
 *   { command: 'line-to', params: { x: 150, y: 50 } },
 *   { command: 'close-path' }
 * ];
 * const svgPath = pathCommandsToSvgString(commands);
 * // Returns: "M50,50 L150,50 Z"
 * ```
 */
import { ShapeBase, Path, Text, Board, INPUT_ONLY_SHAPE_KEYS } from '../types/shapeTypes';

export function pathCommandsToSvgString(commands) {
  return commands.map(cmd => {
    const params = cmd.params;
    
    // Normalize command to short form
    const command = cmd.command;
    
    switch (command) {
      case 'M':
      case 'move-to':
        return `M${params?.x},${params?.y}`;
      
      case 'L':
      case 'line-to':
        return `L${params?.x},${params?.y}`;
      
      case 'H':
      case 'line-to-horizontal':
        return `H${params?.x}`;
      
      case 'V':
      case 'line-to-vertical':
        return `V${params?.y}`;
      
      case 'C':
      case 'curve-to':
        return `C${params?.c1x},${params?.c1y} ${params?.c2x},${params?.c2y} ${params?.x},${params?.y}`;
      
      case 'S':
      case 'smooth-curve-to':
        return `S${params?.c2x},${params?.c2y} ${params?.x},${params?.y}`;
      
      case 'Q':
      case 'quadratic-bezier-curve-to':
        return `Q${params?.c1x},${params?.c1y} ${params?.x},${params?.y}`;
      
      case 'T':
      case 'smooth-quadratic-bezier-curve-to':
        return `T${params?.x},${params?.y}`;
      
      case 'A':
      case 'elliptical-arc':
        return `A${params?.rx},${params?.ry} ${params?.xAxisRotation || 0} ${params?.largeArcFlag ? 1 : 0},${params?.sweepFlag ? 1 : 0} ${params?.x},${params?.y}`;
      
      case 'Z':
      case 'close-path':
        return 'Z';
      
      default:
        console.warn(`Unknown path command: ${command}`);
        return '';
    }
  }).join(' ');
}

/**
 * Properties that can be copied from a shape to a board
 */
const COPYABLE_BOARD_PROPERTIES = [
  'name',
  'x',
  'y',
  'rotation',
  'flipX',
  'flipY',
  'borderRadius',
  'opacity',
  'blendMode',
  'fills',
  'strokes',
  'shadows',
  'blur',
];

/**
 * Converts any shape to a board while preserving its properties and children.
 * This is useful when you need to apply flex or grid layouts to shapes that
 * don't support addFlexLayout/addGridLayout methods (like groups).
 * 
 * @param shape - The shape to convert to a board
 * @returns The new board with the same properties and children
 * 
 * @example
 * ```js
 * const group = penpot.currentPage?.getShapeById(groupId);
 * const board = convertToBoard(group);
 * // Now you can add flex/grid layout to the board
 * board.addFlexLayout();
 * ```
 */
export function convertToBoard(shape) {
  if (!shape) {
    throw new Error('Shape is required for conversion to board');
  }

  // If it's already a board, return it as-is
  if (shape.type === 'board') {
    return shape;
  }

  // Store original properties
  const originalProps = {};
  for (const key of COPYABLE_BOARD_PROPERTIES) {
    if (shape[key]) {
      originalProps[key] = shape[key];
    }
  }

  // Store original dimensions
  const _width = shape.width;
  const _height = shape.height;

  // Get the parent before we modify anything
  const parent = shape.parent;

  // Get children if the shape has any (groups have children)
  const children = shape.children ? [...shape.children] : [];

  // Create new board
  const board = penpot.createBoard();
  if (!board) {
    throw new Error('Failed to create board');
  }

  // Copy properties to board
  for (const [key, value] of Object.entries(originalProps)) {
    if (value !== undefined) {
      board[key] = value;
    }
  }

  // Move children to the new board (if any)
  for (const child of children) {
    board.appendChild(child);
  }

  // If the original shape had a parent, the board takes its place there
  if (parent && parent.appendChild) {
    putAt(parent, board, shape.parentIndex);
  }

  board.horizontalSizing = 'auto';
  board.verticalSizing = 'auto';
  
  // Remove the original shape
  shape.remove();

  return board;
}

// ---------- SRS-10 FR-1.9: where a shape lands in its parent ----------
// parentIndex and setParentIndex count from the back. Without penpot.flags.naturalChildOrdering (the
// default outside scripts, and what api.* calls use) appendChild adds at the back and insertChild
// counts from the front, so neither is used for a place in the stack. Flex boards always count that way.

const inLayout = (parent) => !!(parent?.flex || parent?.grid);

/** Puts shape in parent at this parentIndex, whatever the ordering flag says. */
export function putAt(parent, shape, index) {
  parent.appendChild(shape);
  shape.setParentIndex(index);
}

/**
 * In a board without layout, a group or the page: at parentIndex `index`, on top without one (a shape
 * already there stays). In a flex or grid board: `index` is the place in the flow, last without one.
 */
export function placeInParent(parent, shape, index) {
  const wanted = typeof index === 'number';
  if (inLayout(parent)) {
    const count = parent.children?.length ?? 0;
    parent.insertChild(wanted ? Math.min(index, count) : count, shape);
    return;
  }
  if (!wanted && shape.parent && shape.parent.id === parent.id) return;
  parent.appendChild(shape);
  shape.setParentIndex(wanted ? index : parent.children.length - 1);
}

/**
 * A parentIndex past the end is kept on the shape and set again as siblings arrive, lowest first.
 */
export function applyPendingIndexes(parent) {
  const pending = Array.from(parent.children ?? [])
    .map((child) => ({ child, index: child.getPluginData('zIndex') }))
    .filter(({ index }) => index !== '' && index !== null);
  if (!inLayout(parent)) pending.sort((a, b) => Number(a.index) - Number(b.index));
  for (const { child, index } of pending) child.setParentIndex(Number(index));
}

/**
 * SRS-10 FR-1.8: removes a shape a failed create left behind (only one that call created). Returns
 * what to add to the failure: nothing, or the id of the shape that stayed. Penpot can ignore a
 * remove() without an error (spike S-2), so it reads back.
 */
export function removeCreated(shape) {
  if (!shape) return {};
  // read now: after remove() the old object's id is "", and getShapeById("") throws
  const { id } = shape;
  try {
    shape.remove();
    if (!penpot.currentPage?.getShapeById(id)) return {};
  } catch {
    // reported below
  }
  return { shapeId: id, note: ` The shape it created could not be removed: ${id}.` };
}

const idOf = (s) => (s && typeof s === 'object' && s.id != null ? s.id : undefined);

/** SRS-10 FR-7.1: an interaction's action as plain data (ids instead of shape proxies). */
export function serializeAction(action) {
  if (!action || typeof action !== 'object') return action ?? null;
  const out = { type: action.type };
  const dest = idOf(action.destination);
  if (dest) out.destinationBoardId = dest;
  const rel = idOf(action.relativeTo);
  if (rel) out.relativeToShapeId = rel;
  for (const k of ['position', 'manualPositionLocation', 'closeWhenClickOutside', 'addBackgroundOverlay', 'preserveScrollPosition', 'url']) {
    if (action[k] !== undefined && action[k] !== null) out[k] = action[k];
  }
  if (action.animation) out.animation = { ...action.animation };
  return out;
}

/** SRS-10 FR-7.1: interactions with the index that remove-interaction and modify-interaction use. */
export function serializeInteractions(shape) {
  let list;
  try {
    list = Array.from(shape?.interactions ?? []);
  } catch {
    return [];
  }
  return list.map((i, index) => ({
    index,
    trigger: i.trigger,
    ...(i.delay !== undefined && i.delay !== null ? { delay: i.delay } : {}),
    action: serializeAction(i.action),
  }));
}

/** SRS-10 FR-2.8: ruler guides of a board. */
export function serializeRulerGuides(list) {
  return Array.from(list ?? []).map((g) => ({ orientation: g.orientation, position: g.position }));
}

/**
 * Curates a shape object by keeping only configurable properties
 * based on the shape type schemas from shapeTypes.js.
 */
export function curateShapeOutput(shape) {
  if (!shape || typeof shape !== 'object') {
    return shape;
  }

  const shapeRecord = shape;
  const shapeType = shapeRecord.type;
  const shapeId = shapeRecord.id;

  // Fallback for component instances or shapes without type (e.g. frame/board from component.instance())
  const minimalOutput = () => {
    const out = {};
    if (shapeId != null) out.id = shapeId;
    if (shapeType != null) out.type = shapeType;
    const safeKeys = ['name', 'x', 'y', 'width', 'height', 'parentId', 'parentIndex'];
    for (const key of safeKeys) {
      if (key in shapeRecord && shapeRecord[key] !== undefined) {
        out[key] = shapeRecord[key];
      }
    }
    const parent = shapeRecord.parent;
    if (parent != null) {
      const pid = parent?.id ?? parent;
      if (pid != null) out.parentId = typeof pid === 'object' ? String(pid) : pid;
    }
    return Object.keys(out).length ? out : { id: shapeId ?? 'unknown' };
  };

  if (!shapeType) {
    return minimalOutput();
  }

  let validSchema;
  
  switch (shapeType) {
    case 'path':
      validSchema = Path;
      break;
    case 'text':
      validSchema = Text;
      break;
    case 'rectangle':
    case 'ellipse':
    default:
      validSchema = ShapeBase;
      break;
    case 'board':
    case 'frame': // Penpot uses 'frame' for boards and component instances
      validSchema = Board;
      break;
  }

  const schemaShape = validSchema.shape;
  const validKeys = new Set(Object.keys(schemaShape));
  
  validKeys.add('id');
  validKeys.add('type');
  for (const k of INPUT_ONLY_SHAPE_KEYS) validKeys.delete(k);

  let parentId;
  const parent = shapeRecord.parent;
  if (parent) {
    if (typeof parent === 'object' && parent !== null && 'id' in parent) {
      parentId = parent.id;
    } else if (typeof parent === 'string') {
      parentId = parent;
    }
  } else if ('parentId' in shapeRecord && typeof shapeRecord.parentId === 'string') {
    parentId = shapeRecord.parentId;
  }

  const curated = {
    id: shapeId,
    type: shapeType,
  };

  if (parentId) {
    curated.parentId = parentId;
  }

  for (const key of validKeys) {
    if (key === 'id' || key === 'type' || key === 'parentId') {
      continue;
    }

    if (key in shapeRecord && shapeRecord[key] !== undefined) {
      curated[key] = shapeRecord[key];
    }
  }

  const interactions = serializeInteractions(shapeRecord);
  if (interactions.length) curated.interactions = interactions;
  if (shapeType === 'board' || shapeType === 'frame') {
    const guides = serializeRulerGuides(shapeRecord.rulerGuides);
    if (guides.length) curated.rulerGuides = guides;
  }

  return curated;
}

