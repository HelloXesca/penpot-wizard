// SRS-25 FR-5.3 to FR-5.7: one unit moved to its home on the same page, a kind of checkedWrite. The write is one step
// with no wait: copy, record and move (FR-5.5). In a grid the main leaves first, the copy takes its cell and the other
// cells are written back (T-1). A failure puts the unit back; the record stays only when that did not work (FR-5.16).
import { pageById } from './api10/common';
import { withNaturalOrder } from './beautyTree';
import { sameValue } from './checkedWrite';
import { landing } from './dsLanding';
import { cellOf, copiesOf, unitState } from './dsReads';
import { layoutLost, layoutOf, writeLayout } from './replaceKind';
import { DS_MOVE_KEY, SKILLS_NAMESPACE } from './skillHandlers';
import { appendToCell, placeInParent, putAt } from './utils';

// FR-5.6: what "still as the plan showed it" compares
const SAME = ['parentId', 'top', 'name', 'path', 'mainId', 'variants', 'w', 'h'];

const at = (pp, id) => pp.currentPage.getShapeById(id);
const box = ({ id, x, y, width, height }) => ({ id, x, y, width, height });
const writeRecord = (pp, value) => pp.currentFile.setSharedPluginData(SKILLS_NAMESPACE, DS_MOVE_KEY, value);
export const clearRecord = (pp) => writeRecord(pp, '');
export const errorKeys = (pp) => Array.from(pp.currentFile.validate() ?? [], (e) => `${e.code}|${e.shapeId}|${e.pageId}`);

/** A copy of the component that is a child of this parent. */
export const isCopyIn = (shape, parentId, componentId) => !!shape && shape.parent?.id === parentId
  && !shape.isComponentMainInstance() && shape.component?.()?.id === componentId;

const points = ({ id, pageId, componentId }) => pageById(pageId)?.getShapeById(id)?.component?.()?.id === componentId;

/** At this parentIndex. Penpot may count the shape itself when it moves one up, so that is tried once more. */
function seat(parent, shape, index) {
  putAt(parent, shape, index);
  if (shape.parentIndex < index) shape.setParentIndex(index + 1);
}

function writeCell(shape, cell) {
  for (const [key, value] of Object.entries(cell)) if (key !== 'id' && value && shape.layoutCell[key] !== value) shape.layoutCell[key] = value;
}

const sameCell = (shape, cell) => !!shape?.layoutCell && ['row', 'column', 'rowSpan', 'columnSpan']
  .every((k) => !cell[k] || shape.layoutCell[k] === cell[k]);

function writeConstraints(shape, [horizontal, vertical]) {
  if (horizontal) shape.constraintsHorizontal = horizontal;
  if (vertical) shape.constraintsVertical = vertical;
}

const otherCells = (parent, unit) => Array.from(parent.children ?? [])
  .filter((c) => c.id !== unit.id && c.layoutCell?.row && !c.layoutChild?.absolute)
  .map((c) => ({ id: c.id, ...cellOf(c.layoutCell) }));

/** FR-5.17 */
function arrive(home, unit, mates, made) {
  if (home.flex || home.grid) {
    placeInParent(home, unit);
    return;
  }
  const spot = landing(box(home), Array.from(home.children, box), unit, new Set(mates));
  if (spot.grow) {
    made.home = { id: home.id, width: home.width, height: home.height };
    home.resize(spot.grow.width, spot.grow.height);
  }
  home.appendChild(unit);
  unit.x = spot.x;
  unit.y = spot.y;
}

/** FR-5.5: the copy where the main was, at its level and with its layout settings. One that is there is used (FR-5.8). */
function placeCopy(pp, component, parent, expects, made) {
  const { unit: was, box: old } = made;
  let copy = expects.copyId && at(pp, expects.copyId);
  if (!isCopyIn(copy, parent.id, was.componentId)) {
    copy = component.instance();
    made.own = true;
  }
  made.copyId = copy.id;
  if (parent.grid) {
    if (copy.parent.id !== parent.id) {
      if (was.cell) appendToCell(parent.grid, copy, was.cell.row, was.cell.column);
      else parent.appendChild(copy);
    }
    if (was.cell) writeCell(copy, was.cell);
    for (const cell of made.cells) writeCell(at(pp, cell.id), cell);
    copy.setParentIndex(was.index);
  } else if (made.own) seat(parent, copy, was.index);
  if (parent.flex) writeLayout(copy, made.settings);
  // a layout places its own children; only an absolute one of a flex board keeps a position
  if (!parent.grid && (!parent.flex || made.settings.absolute)) {
    copy.x = old.x;
    copy.y = old.y;
  }
  writeConstraints(copy, made.constraints);
  if (copy.name !== made.layerName) copy.name = made.layerName;
  writeRecord(pp, JSON.stringify({ v: 1, c: was.componentId, s: was.top, copy: made.copyId, at: Date.now(), by: pp.currentUser.sessionId }));
}

/** What is not as FR-5.3 and FR-5.5 say, or null. It reads only what no layout has to be waited for. */
function unmet(pp, target, expects, made) {
  const unit = at(pp, target.id);
  if (unit?.parent?.id !== expects.homeId) return 'home';
  const { unit: was, copyId } = made;
  if (unitState(unit, made.page).all !== was.all) return 'changed';
  if (!copyId) return null;
  const copy = at(pp, copyId);
  if (!isCopyIn(copy, was.parentId, was.componentId)) return 'copy';
  const lost = made.settings && layoutLost(copy, made.settings);
  if (lost) return `flex ${lost}`;
  const [horizontal, vertical] = made.constraints;
  if ((horizontal && copy.constraintsHorizontal !== horizontal) || (vertical && copy.constraintsVertical !== vertical)) return 'constraints';
  if (copy.parent.grid) {
    const cells = (!was.cell || sameCell(copy, was.cell)) && made.cells.every((c) => sameCell(at(pp, c.id), c));
    return cells ? null : 'cells';
  }
  return made.own && copy.parentIndex !== was.index ? 'order' : null;
}

// after the layout: a copy elsewhere or of another size than the main was is a screen that does not look the same
const moved = (pp, made) => {
  if (!made.own) return null;
  const copy = at(pp, made.copyId);
  return ['x', 'y', 'width', 'height'].some((k) => Math.abs(copy[k] - made.box[k]) > 0.5) ? 'box' : null;
};

/**
 * FR-5.7: the main goes back to its parent, place and cell and the copy goes. In a grid the copy goes first, or
 * Penpot gives the arriving main a new column. True when the unit is as it was; the record is cleared only then.
 */
export function putBack(pp, target, made) {
  const { unit: was, box: old, copyId } = made;
  if (!was) return true;
  // Penpot ignores a write to a page that is not open
  if (pp.currentPage.id !== made.page) return false;
  return withNaturalOrder(pp, () => {
    const unit = at(pp, target.id);
    const { root } = pp.currentPage;
    const parent = was.parentId === root.id ? root : at(pp, was.parentId);
    if (!unit || !parent) return false;
    const { grid } = parent;
    const removeCopy = () => copyId && at(pp, copyId)?.remove();
    if (grid) removeCopy();
    if (unit.parent.id !== was.parentId) {
      if (!grid) seat(parent, unit, was.index);
      else if (was.cell) appendToCell(grid, unit, was.cell.row, was.cell.column);
      else parent.appendChild(unit);
    }
    if (unit.parent.id !== was.parentId) return false;
    if (grid) {
      if (was.cell) writeCell(unit, was.cell);
      for (const cell of made.cells) writeCell(at(pp, cell.id), cell);
    } else removeCopy();
    if (unit.parentIndex !== was.index) unit.setParentIndex(was.index);
    if (parent.flex) writeLayout(unit, made.settings);
    if (!grid && (!parent.flex || made.settings.absolute)) {
      unit.x = old.x;
      unit.y = old.y;
    }
    writeConstraints(unit, made.constraints);
    if (made.home) at(pp, made.home.id)?.resize(made.home.width, made.home.height);
    const back = !copyId || !at(pp, copyId);
    if (back && copyId) clearRecord(pp);
    return back;
  });
}

export const moveUnit = {
  read(target, pp, expects) {
    const unit = at(pp, target.id);
    if (!unit?.parent || !at(pp, expects.homeId)) return null;
    return withNaturalOrder(pp, () => unitState(unit, pp.currentPage.id));
  },
  same: (now, expects) => !now.why && SAME.every((k) => sameValue(now[k], expects[k])),
  // `args.copyId` tells the handler which copy to take away if Penpot undoes the move later (FR-5.7)
  write(target, pp, args, expects, made) {
    withNaturalOrder(pp, () => {
      const unit = at(pp, target.id);
      const home = at(pp, expects.homeId);
      const { parent } = unit;
      const state = unitState(unit, pp.currentPage.id);
      const component = state.kind === 'plain' ? unit.component() : null;
      Object.assign(made, {
        page: pp.currentPage.id,
        box: box(unit),
        layerName: unit.name,
        settings: parent.flex ? layoutOf(unit) : null,
        constraints: [unit.constraintsHorizontal, unit.constraintsVertical],
        cells: parent.grid ? otherCells(parent, unit) : [],
        // the copies counted in the plan that are still there (FR-5.3)
        copies: state.componentIds.flatMap((id) => copiesOf(id).map((c) => ({ ...c, componentId: id }))).filter(points),
        unit: state,
      });
      // a main loose on the page and a variant set leave no copy (FR-5.5)
      if (!component) arrive(home, unit, expects.mates, made);
      else if (parent.grid) {
        arrive(home, unit, expects.mates, made);
        placeCopy(pp, component, parent, expects, made);
      } else {
        placeCopy(pp, component, parent, expects, made);
        arrive(home, unit, expects.mates, made);
      }
      args.copyId = made.copyId;
    });
  },
  wrote(target, pp, args, expects, before, made) {
    made.why = withNaturalOrder(pp, () => unmet(pp, target, expects, made));
    return !made.why;
  },
  restore: (target, pp, before, made) => putBack(pp, target, made),
  settle(target, pp, { errors }, expects, made, go) {
    if (pp.currentPage.id !== made.page) return 'unknown';
    const takeBack = (outcome) => (putBack(pp, target, made) ? outcome : 'unknown');
    if (!go) return takeBack('skipped');
    made.why = withNaturalOrder(pp, () => unmet(pp, target, expects, made) || (made.copyId && moved(pp, made)))
      || (!made.copies.every(points) && 'copies')
      || (errorKeys(pp).some((key) => !errors.has(key)) && 'error')
      || null;
    if (made.why) return takeBack('failed');
    if (made.copyId) clearRecord(pp);
    return 'fixed';
  },
};
