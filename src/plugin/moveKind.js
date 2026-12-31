// SRS-25 FR-5.3 to FR-5.7: one unit moved to its home on the same page, a kind of checkedWrite. The write is one step
// with no wait: copy, record and move (FR-5.5). In a grid the main leaves first, the copy takes its cell and the other
// cells are written back (T-1). A failure puts the unit back; the record stays only when that did not work (FR-5.16).
import { pageById } from './api10/common';
import { withNaturalOrder } from './beautyTree';
import { sameValue } from './checkedWrite';
import { landing } from './dsLanding';
import { cellOf, copiesOf, unitState } from './dsReads';
import { dressCopy, layoutLost, layoutOf, writeLayout } from './replaceKind';
import { DS_MOVE_KEY, SKILLS_NAMESPACE } from './skillHandlers';
import { appendToCell, placeInParent, putAt } from './utils';

// FR-5.6: what "still as the plan showed it" compares
const SAME = ['parentId', 'top', 'name', 'path', 'variants', 'w', 'h'];

// reads work on a page that is not open, writes do not
const at = (pp, id, pageId) => (pageId ? pageById(pageId) : pp.currentPage)?.getShapeById(id);
const box = ({ id, x, y, width, height }) => ({ id, x, y, width, height });
const differs = (shape, was, keys = ['x', 'y', 'width', 'height']) => keys.some((k) => Math.abs(shape[k] - was[k]) > 0.5);
const SIZE = ['width', 'height'];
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

// a neighbour that is gone meanwhile is left out
const writeCells = (pp, cells) => cells.forEach((cell) => {
  const shape = at(pp, cell.id);
  if (shape) writeCell(shape, cell);
});

const sameCell = (shape, cell) => !!shape.layoutCell && ['row', 'column', 'rowSpan', 'columnSpan']
  .every((k) => !cell[k] || shape.layoutCell[k] === cell[k]);

function writeConstraints(shape, [horizontal, vertical]) {
  if (horizontal) shape.constraintsHorizontal = horizontal;
  if (vertical) shape.constraintsVertical = vertical;
}

const otherCells = (parent, ...skip) => Array.from(parent.children ?? [])
  .filter((c) => !skip.includes(c.id) && c.layoutCell?.row && !c.layoutChild?.absolute)
  .map((c) => ({ id: c.id, ...cellOf(c.layoutCell) }));

// what a main brings from its screen would stretch it, or lay it over the others, in a home with a layout
function unstretch(unit) {
  const child = unit.layoutChild;
  if (!child) return;
  if (child.absolute) child.absolute = false;
  // 'auto' is the main's own hugging of its content and stays
  if (child.horizontalSizing === 'fill') child.horizontalSizing = 'fix';
  if (child.verticalSizing === 'fill') child.verticalSizing = 'fix';
  if (child.alignSelf === 'stretch') child.alignSelf = 'auto';
}

const bound = (value, near) => !!value && value !== near;

/** FR-5.17: a home without layout that has to grow would move or stretch a layer bound to the side that grows. */
export function growsBound(pp, target, expects) {
  const home = at(pp, expects.homeId);
  const unit = at(pp, target.id);
  if (!unit || !home || home.flex || home.grid) return false;
  const children = Array.from(home.children);
  const { grow } = landing(box(home), children.map(box), unit, new Set(expects.mates));
  return !!grow && children.some((c) => (grow.width > home.width && bound(c.constraintsHorizontal, 'left'))
    || (grow.height > home.height && bound(c.constraintsVertical, 'top')));
}

/** FR-5.17 */
function arrive(home, unit, mates, made) {
  if (home.flex || home.grid) {
    placeInParent(home, unit);
    unstretch(unit);
    return;
  }
  const children = Array.from(home.children, box);
  const spot = landing(box(home), children, unit, new Set(mates));
  if (spot.grow) {
    // a resize can move or scale the children by their constraints: they are compared after the wait
    made.home = { id: home.id, width: home.width, height: home.height, children };
    home.resize(spot.grow.width, spot.grow.height);
  }
  home.appendChild(unit);
  unit.x = spot.x;
  unit.y = spot.y;
  // with its screen's constraints it would move when the board grows for the next unit
  writeConstraints(unit, ['left', 'top']);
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
  // before anything that can throw, so that a copy that stays is never unknown (FR-5.16)
  writeRecord(pp, JSON.stringify({ v: 1, c: was.componentId, s: was.top, copy: made.copyId, at: Date.now(), by: pp.currentUser.sessionId }));
  if (parent.grid) {
    if (copy.parent.id !== parent.id) {
      if (was.cell) appendToCell(parent.grid, copy, was.cell.row, was.cell.column);
      else parent.appendChild(copy);
    }
    if (was.cell) writeCell(copy, was.cell);
    writeCells(pp, made.cells);
    copy.setParentIndex(was.index);
  } else if (made.own) seat(parent, copy, was.index);
  dressCopy(copy, parent, { settings: made.settings, x: old.x, y: old.y, name: made.layerName });
  writeConstraints(copy, made.constraints);
}

/** What is not as FR-5.3 and FR-5.5 say, or null. It reads only what no layout has to be waited for. */
function unmet(pp, target, expects, made) {
  const { unit: was, copyId, page } = made;
  const unit = at(pp, target.id, page);
  if (unit?.parent?.id !== expects.homeId) return 'home';
  if (unitState(unit, page).all !== was.all) return 'changed';
  if (!copyId) return null;
  const copy = at(pp, copyId, page);
  if (!isCopyIn(copy, was.parentId, was.componentId)) return 'copy';
  const lost = made.settings && layoutLost(copy, made.settings);
  if (lost) return `layout ${lost}`;
  const [horizontal, vertical] = made.constraints;
  if ((horizontal && copy.constraintsHorizontal !== horizontal) || (vertical && copy.constraintsVertical !== vertical)) return 'constraints';
  if (copy.parent.grid) {
    const cells = (!was.cell || sameCell(copy, was.cell))
      && made.cells.every((c) => {
        const shape = at(pp, c.id, page);
        return !shape || sameCell(shape, c);
      });
    if (!cells) return 'cells';
  }
  return made.own && copy.parentIndex !== was.index ? 'order' : null;
}

/** After the layout: the main keeps its size, the copy stands as the main did, a grown board moved nothing. */
function shifted(pp, target, made) {
  const { page, box: old, copyId, home } = made;
  if (differs(at(pp, target.id, page), old, SIZE)) return 'size';
  if (copyId && made.own && differs(at(pp, copyId, page), old)) return 'box';
  return movedIn(pp, home, page) ? 'board' : null;
}

// a child of the grown board that is not where it was; one that is gone says nothing
const movedIn = (pp, home, page) => !!home?.children.some((c) => {
  const shape = at(pp, c.id, page);
  return !!shape && differs(shape, c);
});

// the record is cleared only when the main is read back as it was
function asBefore(unit, parent, made) {
  const { unit: was, box: old, settings } = made;
  return unit.parentIndex === Math.min(was.index, parent.children.length - 1)
    && !(parent.grid && was.cell && !sameCell(unit, was.cell))
    && !(settings && layoutLost(unit, settings))
    // a layout places its own children later
    && !differs(unit, old, (parent.flex || parent.grid) && !settings.absolute ? SIZE : undefined);
}

/**
 * FR-5.7: the main goes back to its parent, place and cell and the copy goes. In a grid the copy goes first, or
 * Penpot gives the arriving main a new column; a main that does not come then gets a new copy in its cell. True when
 * the unit is as it was; the record is cleared only then.
 */
export function putBack(pp, target, made) {
  const { unit: was, box: old, copyId, settings } = made;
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
    if (unit.parent.id !== was.parentId) {
      // the screen must not keep a hole
      if (grid && copyId) placeCopy(pp, made.component, parent, {}, made);
      return false;
    }
    if (grid) {
      if (was.cell) writeCell(unit, was.cell);
      writeCells(pp, made.cells);
    } else removeCopy();
    if (unit.parentIndex !== was.index) unit.setParentIndex(was.index);
    // before the settings: a resize can turn a sizing into 'fix'
    if (differs(unit, old, SIZE)) unit.resize(old.width, old.height);
    if (settings) writeLayout(unit, settings);
    if (!(parent.flex || grid) || settings.absolute) {
      unit.x = old.x;
      unit.y = old.y;
    }
    writeConstraints(unit, made.constraints);
    const home = made.home && at(pp, made.home.id);
    if (home) home.resize(made.home.width, made.home.height);
    const back = !(copyId && at(pp, copyId)) && asBefore(unit, parent, made) && !movedIn(pp, made.home, made.page);
    if (back && copyId) clearRecord(pp);
    return back;
  });
}

// a flow that starts in the unit can have been added after the plan; reading the links again would hold Penpot
const startsFlow = (pp, id) => Array.from(pp.currentPage.flows ?? []).some((flow) => {
  for (let s = flow.startingBoard; s; s = s.parent) if (s.id === id) return true;
  return false;
});

export const moveUnit = {
  read(target, pp, expects) {
    const unit = at(pp, target.id);
    if (!unit?.parent || !at(pp, expects.homeId)) return null;
    return withNaturalOrder(pp, () => ({ ...unitState(unit, pp.currentPage.id), flow: startsFlow(pp, unit.id) }));
  },
  same: (now, expects) => !now.why && !now.flow && SAME.every((k) => sameValue(now[k], expects[k])),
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
        component,
        settings: parent.flex || parent.grid ? layoutOf(unit) : null,
        constraints: [unit.constraintsHorizontal, unit.constraintsVertical],
        cells: parent.grid ? otherCells(parent, unit.id, expects.copyId) : [],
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
    // the user opened another page: nothing can be put back, so a unit that is home and whole is counted
    const away = pp.currentPage.id !== made.page;
    const takeBack = (outcome) => (putBack(pp, target, made) ? outcome : 'unknown');
    if (!go && !away) return takeBack('skipped');
    made.why = withNaturalOrder(pp, () => unmet(pp, target, expects, made) || shifted(pp, target, made))
      || (!made.copies.every(points) && 'copies')
      || (errorKeys(pp).some((key) => !errors.has(key)) && 'error')
      || null;
    if (made.why) return away ? 'unknown' : takeBack('failed');
    if (made.copyId) clearRecord(pp);
    return 'fixed';
  },
};
