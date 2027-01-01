import { pathCommandsToSvgString, appendToCell, checkLayoutCell, placeInParent } from '../utils';
import { PenpotShapeType } from '../../types/types';
import { applyTokensToShape } from './tokenHandlers';
import { connectedLibraries } from '../api10/common';
import { findFont } from '../api10/library';

// ---------- SRS-10 FR-3.4, FR-3.6, FR-6.3: library links and font variants ----------

function librariesFor(libraryId) {
  const lib = penpot.library;
  const all = [lib?.local, ...connectedLibraries()].filter(Boolean);
  if (!libraryId) return all;
  const found = all.filter((l) => l.id === libraryId);
  if (!found.length) throw new Error(`Library ${libraryId} is not connected to this file. Use get-available-libraries and connect-library.`);
  return found;
}

/** A library colour by id, in the local library or the given connected one. */
export function findLibraryColor(colorId, libraryId) {
  for (const l of librariesFor(libraryId)) {
    const c = Array.from(l.colors ?? []).find((x) => x.id === colorId);
    if (c) return c;
  }
  throw new Error(`Library colour ${colorId} not found${libraryId ? ` in library ${libraryId}` : ''}. Use get-library to list colours.`);
}

/** A library typography by id, in the local library or the given connected one. */
export function findLibraryTypography(typographyId, libraryId) {
  for (const l of librariesFor(libraryId)) {
    const t = Array.from(l.typographies ?? []).find((x) => x.id === typographyId);
    if (t) return t;
  }
  throw new Error(`Typography ${typographyId} not found${libraryId ? ` in library ${libraryId}` : ''}. Use get-library to list typographies.`);
}

/**
 * Links a text to a library style. Penpot's `shape.applyTypography` saves a connected library's style under the open
 * file's id, where there is no such style; `applyToText` of the style saves the library's id.
 */
export function applyTextStyle(shape, typography) {
  if (typeof typography.applyToText === 'function') typography.applyToText(shape);
  else shape.applyTypography(typography);
}

const stripLink = ({ libraryColorId: _c, libraryId: _l, ...rest }) => rest;

/**
 * Replaces { libraryColorId, libraryId } in fills, strokes and shadow colours with the linked
 * values from asFill() / asStroke(), so the shape stays linked to the library colour (FR-3.4).
 * Other given properties (opacity, stroke width...) are kept on top.
 */
export function resolveLibraryColors(params) {
  const out = { ...params };
  const links = [];
  if (Array.isArray(out.fills)) {
    out.fills = out.fills.map((f) => {
      if (!f?.libraryColorId) return f;
      const c = findLibraryColor(f.libraryColorId, f.libraryId);
      links.push({ kind: 'fill', id: c.id });
      const linked = c.asFill();
      const extra = stripLink(f);
      delete extra.fillColor;
      return { ...linked, ...extra };
    });
  }
  if (Array.isArray(out.strokes)) {
    out.strokes = out.strokes.map((st) => {
      if (!st?.libraryColorId) return st;
      const c = findLibraryColor(st.libraryColorId, st.libraryId);
      links.push({ kind: 'stroke', id: c.id });
      const linked = c.asStroke();
      const extra = stripLink(st);
      delete extra.strokeColor;
      return { ...linked, ...extra };
    });
  }
  if (Array.isArray(out.shadows)) {
    out.shadows = out.shadows.map((sh) => {
      if (!sh?.color?.libraryColorId) return sh;
      const c = findLibraryColor(sh.color.libraryColorId, sh.color.libraryId);
      return {
        ...sh,
        color: { ...stripLink(sh.color), id: c.id, fileId: c.libraryId, color: c.color, opacity: sh.color.opacity ?? c.opacity ?? 1, name: c.name, path: c.path },
      };
    });
  }
  return { params: out, links };
}

/** FR-1.8: the fills and strokes that should be linked must carry the library colour id. */
function checkColorLinks(shape, links) {
  for (const { kind, id } of links) {
    const list = kind === 'fill' ? shape.fills : shape.strokes;
    const key = kind === 'fill' ? 'fillColorRefId' : 'strokeColorRefId';
    if (!Array.isArray(list) || !Array.from(list).some((x) => x?.[key] === id)) {
      throw new Error(`Penpot did not apply the link to library colour ${id} (${kind}).`);
    }
  }
}

/** FR-6.3: with fontWeight/fontStyle and no fontVariantId, pick the matching font variant. */
export function pickFontVariant(shape, params) {
  if (params.fontVariantId || (params.fontWeight === undefined && params.fontStyle === undefined)) return null;
  const fonts = penpot.fonts;
  if (!fonts) return null;
  const family = params.fontFamily ?? shape.fontFamily;
  // SRS-10 FR-6.3: the whole name, as findByName also takes a part ("Inter" finds "Inter Tight")
  // fontId first: it names one font, also of two with one name
  const font = (params.fontId ? fonts.findById?.(params.fontId) : null)
    ?? findFont(params.fontFamily)
    ?? (typeof shape.fontId === 'string' && shape.fontId !== 'mixed' ? fonts.findById?.(shape.fontId) : null)
    ?? (typeof family === 'string' && family !== 'mixed' ? findFont(family) : null);
  if (!font) return null;
  const weight = String(params.fontWeight ?? (shape.fontWeight !== 'mixed' ? shape.fontWeight : '400') ?? '400');
  const style = params.fontStyle ?? (shape.fontStyle === 'italic' ? 'italic' : 'normal');
  const variant = Array.from(font.variants ?? []).find((v) => String(v.fontWeight) === weight && (v.fontStyle ?? 'normal') === style);
  if (!variant) {
    const have = Array.from(font.variants ?? []).map((v) => `${v.fontWeight} ${v.fontStyle}`).join(', ');
    throw new Error(`Font "${font.name}" has no ${weight} ${style} variant. Available: ${have}.`);
  }
  return variant.fontVariantId;
}

const INPUT_ONLY_KEYS = ['pageId', 'typographyId', 'libraryId'];

// The tools call them offset-x and offset-y; Penpot reads offsetX and offsetY, and takes 4 for what
// it does not find.
const toPenpotShadow = (shadow) => {
  if (!shadow || typeof shadow !== 'object') return shadow;
  const { 'offset-x': x, 'offset-y': y, ...out } = shadow;
  if (x !== undefined) out.offsetX = x;
  if (y !== undefined) out.offsetY = y;
  return out;
};

// ---------- SRS-10 FR-1.8: what Penpot did not take ----------
// Outside a script Penpot does not throw for an unknown font or a fill it refuses: it keeps the old value.

const fontKey = (name) => String(name ?? '').split(',')[0].replace(/["'\s_-]/g, '').toLowerCase();

export function sameFont(shape, params) {
  const got = shape.fontFamily;
  if (typeof got !== 'string' || got === 'mixed') return true; // cannot tell
  if (fontKey(got) === fontKey(params.fontFamily)) return true;
  if (params.fontId && shape.fontId === params.fontId) return true;
  return !!findFont(params.fontFamily) && shape.fontId === findFont(params.fontFamily).fontId;
}

const hexKey = (colour) => String(colour ?? '').toLowerCase().replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3');

/** Compares only what was asked for: Penpot adds defaults of its own. */
function sameFill(asked, got) {
  if (asked?.libraryColorId) return true; // checkColorLinks covers it
  if (asked?.fillColor !== undefined && hexKey(got?.fillColor) !== hexKey(asked.fillColor)) return false;
  if (asked?.fillOpacity !== undefined && !(Math.abs((got?.fillOpacity ?? 1) - asked.fillOpacity) <= 0.01)) return false;
  return ['fillColorGradient', 'fillImage'].every((key) => !asked?.[key] || !!got?.[key]);
}

function sameFills(shape, asked) {
  const got = shape.fills;
  if (got === undefined || got === 'mixed') return true; // cannot tell
  if (!Array.isArray(asked)) return false;
  const list = Array.from(got);
  return list.length === asked.length && asked.every((fill, i) => sameFill(fill, list[i]));
}

/**
 * The message and payload part of a successful write: "<done> successfully", or what was not
 * applied. The shape is kept either way. Only the font and the fills are read back.
 */
export function writeReport(done, shape, params) {
  const missed = [];
  if (params?.fontFamily && !sameFont(shape, params)) missed.push(['fontFamily', `the font "${params.fontFamily}"`]);
  else if (params?.fontId && !params.fontFamily && typeof shape.fontId === 'string' && shape.fontId !== 'mixed'
    && shape.fontId !== params.fontId) missed.push(['fontId', `the font "${params.fontId}"`]);
  if (params?.fills != null && !sameFills(shape, params.fills)) missed.push(['fills', 'the fills']);
  if (!missed.length) return { message: `${done} successfully`, extra: {} };
  const what = missed.map(([, text]) => text).join(' and ');
  const verb = missed.length > 1 || missed[0][0] === 'fills' ? 'were' : 'was';
  return { message: `${done}, but ${what} ${verb} not applied.`, extra: { notApplied: missed.map(([key]) => key) } };
}

export function setParamsToShape(shape, params, grows = false) {
  checkLayoutCell(params.layoutCell, params.parentId, shape);
  const resolved = resolveLibraryColors(params);
  const { parentX, parentY, parentId, parentIndex, width, height, layoutChild, layoutCell, tokens, typographyId, libraryId, ...withInputOnly } = resolved.params;
  const rest = Object.fromEntries(Object.entries(withInputOnly).filter(([k]) => !INPUT_ONLY_KEYS.includes(k)));

  // FR-3.6: the typography first, so explicit text properties override it
  if (typographyId) {
    if (shape.type !== PenpotShapeType.TEXT) throw new Error('typographyId only applies to text shapes.');
    applyTextStyle(shape, findLibraryTypography(typographyId, libraryId));
  }

  if (shape.type === PenpotShapeType.TEXT) {
    // Penpot takes a font by its own name only, so "inter" is written as "Inter"
    const font = findFont(rest.fontFamily);
    if (font) rest.fontFamily = font.name;
    const variantId = pickFontVariant(shape, rest);
    if (variantId) rest.fontVariantId = variantId;
  }

  if (Array.isArray(rest.shadows)) rest.shadows = rest.shadows.map(toPenpotShadow);

  Object.keys(rest).forEach((key) => {
    shape[key] = rest[key];
  });

  if (resolved.links.length) checkColorLinks(shape, resolved.links);

  if (width || height) {
    shape.resize(width ?? shape.width, height ?? shape.height);
    // SRS-40 FR-1.2: before the layout fields, as `resize` takes a "fill" off them
    if (grows) shape.growType = 'auto-height';
  }

  let arrivedInGrid = false; // a new child of a grid: placeInParent gave it its cell
  if (parentId) {
    const parentShape = penpot.currentPage?.getShapeById(parentId) || penpot.currentPage?.root;

    arrivedInGrid = !!parentShape.grid && shape.parent?.id !== parentShape.id;
    placeInParent(parentShape, shape, typeof parentIndex === 'number' ? parentIndex : undefined, layoutCell);
  } else if (parentIndex !== undefined) {
    if (shape.parent) placeInParent(shape.parent, shape, parentIndex);
    else shape.setParentIndex(parentIndex);
  }

  const parent = shape.parent;

  if (layoutCell) {
    if (parent && parent.grid) {
      if (!arrivedInGrid && layoutCell.row !== undefined && layoutCell.column !== undefined) {
        appendToCell(parent.grid, shape, layoutCell.row, layoutCell.column);
      }
      Object.keys(layoutCell).forEach((key) => {
        // a new child has its cell; a row or a column alone would move it onto another child
        if (arrivedInGrid && (key === 'row' || key === 'column')) return;
        if (layoutCell[key] !== undefined) {
          shape.layoutCell[key] = layoutCell[key];
        }
      });
    }
  }

  if (layoutChild) {
    if (parent && shape.layoutChild) {
      if (layoutChild.zIndex !== undefined) {
        const last = (parent.children?.length ?? 1) - 1;
        shape.setParentIndex(Math.max(0, Math.min(layoutChild.zIndex, last)));
      }
      Object.keys(layoutChild).forEach((key) => {
        if (layoutChild[key] === 'auto') {
          shape.layoutChild[key] = null;
        } else if (layoutChild[key] && key !== 'zIndex') {
          shape.layoutChild[key] = layoutChild[key];
        }
      });
    }
  }

  if (parentX !== undefined) {
    shape.parentX = parentX;
  }
  if (parentY !== undefined) {
    shape.parentY = parentY;
  }

  if (tokens) {
    applyTokensToShape(shape, tokens);
  }
}

// Penpot plugin-types >=1.5 replaced 'fit-content' with 'auto'; keep accepting the old value.
function normalizeLayoutSizing(value) {
  return value === 'fit-content' ? 'auto' : value;
}

export function setParamsToBoard(board, params) {
  const { flex, grid, boardHorizontalSizing, boardVerticalSizing, ...rest } = params;
  const shape = board;

  if (flex) {
    const flexLayout = shape.addFlexLayout();
    const { layoutHorizontalSizing, layoutVerticalSizing, ...flexProps } = flex;
    Object.keys(flexProps).forEach((key) => {
      flexLayout[key] = flexProps[key];
    });
    if (layoutHorizontalSizing !== undefined) flexLayout.horizontalSizing = normalizeLayoutSizing(layoutHorizontalSizing);
    if (layoutVerticalSizing !== undefined) flexLayout.verticalSizing = normalizeLayoutSizing(layoutVerticalSizing);
  }

  if (grid) {
    const { rows, columns, layoutHorizontalSizing, layoutVerticalSizing, ...gridProps } = grid;
    const gridLayout = shape.addGridLayout();
    Object.keys(gridProps).forEach((key) => {
      if (gridProps[key] !== undefined) {
        gridLayout[key] = gridProps[key];
      }
    });
    if (layoutHorizontalSizing !== undefined) gridLayout.horizontalSizing = normalizeLayoutSizing(layoutHorizontalSizing);
    if (layoutVerticalSizing !== undefined) gridLayout.verticalSizing = normalizeLayoutSizing(layoutVerticalSizing);
    if (Array.isArray(rows)) {
      rows.forEach((row) => {
        gridLayout.addRow(row.type, row.value);
      });
    }
    if (Array.isArray(columns)) {
      columns.forEach((column) => {
        gridLayout.addColumn(column.type, column.value);
      });
    }
  }

  if (boardHorizontalSizing !== undefined) shape.horizontalSizing = boardHorizontalSizing;
  if (boardVerticalSizing !== undefined) shape.verticalSizing = boardVerticalSizing;

  setParamsToShape(shape, rest);
}

const GROWING = ['auto-width', 'auto-height'];

// SRS-40 FR-1: `resize` stops a text box from growing (a new height fixes it, a new width alone makes an auto-width
// box grow in height only), so a growing box is not resized with the other properties
function splitBox(shape, params) {
  if (shape.type !== PenpotShapeType.TEXT || !GROWING.includes(params.growType ?? shape.growType)) return { params };
  const { height, ...rest } = params;
  return { params: rest, grows: !!rest.width, height };
}

/** `notes.heightNotUsed` and `notes.notAutoWidth` say what of a growing box was not done as asked. */
export function applyModifyParamsToShape(shape, params = {}, paramsToRemove = [], notes = {}) {
  if (!params || typeof params !== 'object') {
    return shape;
  }

  const filteredParams = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v != null)
  );

  checkLayoutCell(filteredParams.layoutCell, filteredParams.parentId, shape);

  (paramsToRemove || []).forEach((key) => {
    switch (key) {
      case 'fills':
        shape.fills = [];
        break;
      case 'strokes':
        shape.strokes = [];
        break;
      case 'shadows':
        shape.shadows = [];
        break;
      case 'blur':
        delete shape.blur;
        break;
      case 'backgroundBlur':
        delete shape.backgroundBlur;
        break;
      case 'exports':
        shape.exports = [];
        break;
      case 'guides':
        if (shape.type === PenpotShapeType.BOARD) shape.guides = [];
        break;
      case 'grid':
        if (shape.grid?.remove) {
          shape.grid.remove();
        }
        break;
      case 'flex':
        if (shape.flex?.remove) {
          shape.flex.remove();
        }
        break;
      case 'interactions':
        while (shape.interactions?.length > 0) {
          shape.removeInteraction(shape.interactions[0]);
        }
        break;
      default:
        break;
    }
  });

  if (filteredParams.content && shape.type === PenpotShapeType.PATH) {
    filteredParams.content = pathCommandsToSvgString(filteredParams.content);
  }

  Object.keys(filteredParams).forEach((key) => {
    if (key === 'grid' && shape.grid) {
      const { rows, columns, ...gridProps } = filteredParams.grid;
      Object.keys(gridProps).forEach((gridKey) => {
        if (gridProps[gridKey] !== undefined) {
          shape.grid[gridKey] = gridProps[gridKey];
        }
      });
      if (Array.isArray(rows)) {
        rows.forEach((row, index) => {
          shape.grid.setRow(index, row.type, row.value);
        });
      }
      if (Array.isArray(columns)) {
        columns.forEach((column, index) => {
          shape.grid.setColumn(index, column.type, column.value);
        });
      }
      delete filteredParams.grid;
    } else if (key === 'flex' && shape.flex) {
      Object.keys(filteredParams.flex).forEach((flexKey) => {
        if (filteredParams.flex[flexKey] !== undefined) {
          shape.flex[flexKey] = filteredParams.flex[flexKey];
        }
      });
      delete filteredParams.flex;
    }
  });

  if (shape.type === PenpotShapeType.BOARD) {
    setParamsToBoard(shape, filteredParams);
    return shape;
  }
  const box = splitBox(shape, filteredParams);
  setParamsToShape(shape, box.params, box.grows);
  if (box.grows && filteredParams.growType === 'auto-width') notes.notAutoWidth = true;
  if (box.height) notes.heightNotUsed = true;
  return shape;
}
