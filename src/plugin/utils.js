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

// ---------- SRS-10 FR-1.9: where a shape lands in its parent ----------
// parentIndex and setParentIndex count from the back. Without penpot.flags.naturalChildOrdering (the
// default outside scripts, and what api.* calls use) appendChild adds at the back and insertChild
// counts from the front (flex boards always do), so the place is set with setParentIndex (a grid is
// different, see placeInParent).

/** The shape and every layer inside it. */
export const layers = (s) => [s, ...Array.from(s.children ?? []).flatMap(layers)];

/** Puts shape in parent at this parentIndex, whatever the ordering flag says. */
export function putAt(parent, shape, index) {
  parent.appendChild(shape);
  shape.setParentIndex(index);
}

/**
 * The first free cell of a grid in reading order (column by column for dir 'column'). A full grid
 * gets one more row (or column), and a grid without tracks gets one.
 */
function freeCell(parent) {
  const { grid } = parent;
  const taken = new Set();
  for (const child of Array.from(parent.children ?? [])) {
    const cell = child.layoutCell;
    if (child.layoutChild?.absolute || !cell?.row || !cell.column) continue;
    for (let r = 0; r < (cell.rowSpan || 1); r++) {
      for (let c = 0; c < (cell.columnSpan || 1); c++) taken.add(`${cell.row + r},${cell.column + c}`);
    }
  }
  let rows = grid.rows?.length ?? 0;
  let columns = grid.columns?.length ?? 0;
  if (!rows) { grid.addRow('flex', 1); rows = 1; }
  if (!columns) { grid.addColumn('flex', 1); columns = 1; }
  const down = grid.dir === 'column';
  for (let i = 0; i < rows * columns; i++) {
    const row = 1 + (down ? i % rows : Math.floor(i / columns));
    const column = 1 + (down ? Math.floor(i / rows) : i % columns);
    if (!taken.has(`${row},${column}`)) return { row, column };
  }
  if (down) {
    grid.addColumn('flex', 1);
    return { row: 1, column: columns + 1 };
  }
  grid.addRow('flex', 1);
  return { row: rows + 1, column: 1 };
}

const MAX_NEW_TRACKS = 50;

/**
 * Refuses a layoutCell before anything is written: every given value is a whole number from 1, and the
 * rows and columns it needs, spans included, are at most MAX_NEW_TRACKS more than the grid has. The
 * grid is that of `parentId`, else the one `shape` is in; a value not given is the child's own.
 */
export function checkLayoutCell(layoutCell, parentId, shape) {
  if (!layoutCell) return;
  const given = ['row', 'column', 'rowSpan', 'columnSpan'].filter((key) => layoutCell[key] != null);
  if (!given.every((key) => Number.isInteger(layoutCell[key]) && layoutCell[key] >= 1)) {
    throw new Error('layoutCell row, column, rowSpan and columnSpan are whole numbers, counted from 1.');
  }
  const parent = parentId ? penpot.currentPage?.getShapeById(parentId) : shape?.parent;
  if (!parent?.grid) return;
  const own = (shape?.parent?.id === parent.id && shape.layoutCell) || {};
  const rows = parent.grid.rows?.length ?? 0;
  const columns = parent.grid.columns?.length ?? 0;
  const end = (at, span) => (layoutCell[at] ?? own[at] ?? 1) + (layoutCell[span] ?? own[span] ?? 1) - 1;
  if (Math.max(0, end('row', 'rowSpan') - rows) + Math.max(0, end('column', 'columnSpan') - columns) > MAX_NEW_TRACKS) {
    throw new Error(`This layoutCell needs more than ${MAX_NEW_TRACKS} new rows and columns (the grid is ${rows} x ${columns}).`);
  }
}

/** Puts shape in the cell, adding the rows and columns it needs (checkLayoutCell limits them). */
export function appendToCell(grid, shape, row, column) {
  for (let i = grid.rows?.length ?? 0; i < row; i++) grid.addRow('flex', 1);
  for (let i = grid.columns?.length ?? 0; i < column; i++) grid.addColumn('flex', 1);
  grid.appendChild(shape, row, column);
}

/**
 * In a board without layout, a group or the page: at parentIndex `index`, on top without one. In a
 * flex board: `index` is the place in the flow, last without one. A shape already there stays without
 * an index. An index past the end is the end; nothing is kept for later.
 * A grid draws each child in its cell, whatever the order. A new child goes in with only
 * grid.appendChild, at `cell` (row and column, both) or the first free one: insertChild gives no cell
 * in an empty grid and pushes the other children on.
 */
export function placeInParent(parent, shape, index, cell) {
  const wanted = typeof index === 'number';
  const here = !!shape.parent && shape.parent.id === parent.id;
  if (here && !wanted) return;
  if (parent.grid) {
    if (here) {
      shape.setParentIndex(index); // the layer order only, the cell stays
      return;
    }
    const at = cell?.row !== undefined && cell.column !== undefined ? cell : freeCell(parent);
    appendToCell(parent.grid, shape, at.row, at.column);
    return;
  }
  const last = (parent.children?.length ?? 0) - (here ? 1 : 0); // the last place, with the shape in
  const place = wanted ? Math.max(0, Math.min(index, last)) : last;
  if (!here) parent.appendChild(shape);
  // in a flex board the flow runs from the front, the highest parentIndex
  shape.setParentIndex(parent.flex ? last - place : place);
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

  // Penpot's keys and also those of the tools' schema, so that what is read can be written back
  if (Array.isArray(curated.shadows)) {
    curated.shadows = Array.from(curated.shadows, (shadow) => (
      { ...shadow, 'offset-x': shadow.offsetX, 'offset-y': shadow.offsetY }
    ));
  }

  const interactions = serializeInteractions(shapeRecord);
  if (interactions.length) curated.interactions = interactions;
  if (shapeType === 'board' || shapeType === 'frame') {
    const guides = serializeRulerGuides(shapeRecord.rulerGuides);
    if (guides.length) curated.rulerGuides = guides;
  }

  return curated;
}

