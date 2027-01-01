// SRS-25 FR-5.3 to FR-5.7, SRS-36 FR-4: one unit moved to its home on the same page, a kind of checkedWrite. Copy and
// move are one write; in a grid they are two, with a layout between them (FR-4.6). After the layout every place is
// compared with the lock's reading at rest. A failure puts the unit back; the lock says `moving` when that did not work.
import { inside, reflowedBy, shiftedKid } from '../utils/moveLock';
import { findShapeAnywhere, pageById } from './api10/common';
import { withNaturalOrder } from './beautyTree';
import { sameValue } from './checkedWrite';
import { landing } from './dsLanding';
import { copiesOf, unitState } from './dsReads';
import { isCopyIn, mark, off, outerOf, placesOf, readLock, writeRest } from './moveLockFile';
import { dressCopy, layoutLost, layoutOf, writeLayout, sameInside } from './replaceKind';
import { appendToCell, placeInParent, putAt } from './utils';

// FR-5.6: what "still as the plan showed it" compares
const SAME = ['parentId', 'top', 'name', 'path', 'variants', 'w', 'h'];

// reads work on a page that is not open, writes do not
const at = (pp, id, pageId) => (pageId ? pageById(pageId) : pp.currentPage)?.getShapeById(id);
const box = ({ id, x, y, width, height }) => ({ id, x, y, width, height });
const differs = (shape, was, keys = ['x', 'y', 'width', 'height']) => keys.some((k) => Math.abs(shape[k] - was[k]) > 0.5);
const SIZE = ['width', 'height'];
export const errorKeys = (pp) => Array.from(pp.currentFile.validate() ?? [], (e) => `${e.code}|${e.shapeId}|${e.pageId}`);

const points = ({ id, pageId, componentId }) => pageById(pageId)?.getShapeById(id)?.component?.()?.id === componentId;

/** At this parentIndex. Penpot may count the shape itself when it moves one up, so that is tried once more. */
function reindex(shape, index) {
  shape.setParentIndex(index);
  if (shape.parentIndex < index) shape.setParentIndex(index + 1);
}

function seat(parent, shape, index) {
  putAt(parent, shape, index);
  if (shape.parentIndex < index) shape.setParentIndex(index + 1);
}

function writeCell(shape, cell) {
  for (const [key, value] of Object.entries(cell)) if (key !== 'id' && value && shape.layoutCell[key] !== value) shape.layoutCell[key] = value;
}

const sameCell = (shape, cell) => !!shape.layoutCell && ['row', 'column', 'rowSpan', 'columnSpan']
  .every((k) => !cell[k] || shape.layoutCell[k] === cell[k]);

function writeConstraints(shape, [horizontal, vertical]) {
  if (horizontal) shape.constraintsHorizontal = horizontal;
  if (vertical) shape.constraintsVertical = vertical;
}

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

/** FR-5.5: the copy where the main was, at its level and with its layout settings. */
export function placeCopy(pp, component, parent, made) {
  const { unit: was, box: old } = made;
  const copy = component.instance();
  made.copyId = copy.id;
  // before anything that can throw, so that a copy that stays is never unknown
  mark(pp, made.lockId, 'moving', { copy: made.copyId });
  if (parent.grid) {
    if (copy.parent.id !== parent.id) {
      if (was.cell) appendToCell(parent.grid, copy, was.cell.row, was.cell.column);
      else parent.appendChild(copy);
    }
    if (was.cell) writeCell(copy, was.cell);
    if (copy.parentIndex !== was.index) reindex(copy, was.index);
  } else seat(parent, copy, was.index);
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
  if (copy.parent.grid && was.cell && !sameCell(copy, was.cell)) return 'cells';
  return copy.parentIndex !== was.index ? 'order' : null;
}

/** The copy that stands for each moved main of the lock, by the id of the main. */
export const standInsOf = (lock) => new Map(lock.units.filter((u) => u.copy).map((u) => [u.id, u.copy]));

/**
 * True when a variant set has left the parent, or another parent of its screen: the layout then places the layers
 * around it anew. With `moving`, only a set in progress counts: the others are in the places read since.
 */
export const reflowedIn = (lock, parentId, { moving = false } = {}) => reflowedBy(
  lock.units.filter((u) => u.bare && (!moving || u.st === 'moving') && findShapeAnywhere(u.id)?.shape.parent?.id !== u.p),
  lock.units.find((u) => u.p === parentId),
);

/** SRS-36 FR-4.3: the layers of a parent against the lock's reading at rest: 'tracks', 'rest <layer>' or null. */
export function unplaced(parent, rest, standIns, reflowed) {
  if (!rest) return null;
  const { g } = rest;
  if (g && (parent.grid?.rows.length !== g[0] || parent.grid.columns.length !== g[1])) return 'tracks';
  // after a set left, a layout places and sizes its children anew: there is nothing to compare them with
  if (reflowed && (parent.flex || parent.grid)) return null;
  const kids = Array.from(parent.children, (c) => [c.id, ...off(c, parent)]);
  const moved = shiftedKid(kids, rest, standIns, reflowed);
  return moved ? `rest ${moved}` : null;
}

const boxOf = ({ x, y, width, height }) => [x, y, width, height];
export const lies = (shape, board) => !!shape && !!board && inside(boxOf(shape), boxOf(board));

// the root of a page is not found by getShapeById everywhere
const parentOf = (pp, made) => {
  const page = pageById(made.page);
  return made.unit.parentId === page.root.id ? page.root : page.getShapeById(made.unit.parentId);
};

/** The layers around the unit, its main and its copy included, stand as they did before its first write. */
function around(pp, target, made, copyId) {
  const lock = readLock(pp);
  if (!lock || !made.rest) return null;
  const standIns = standInsOf(lock);
  if (copyId) standIns.set(target.id, copyId);
  else standIns.delete(target.id);
  const parent = parentOf(pp, made);
  // places read for this unit hold every earlier change: only its own leaving, as a set, is not in them
  const left = !made.component && at(pp, target.id, made.page)?.parent?.id !== made.unit.parentId;
  return unplaced(parent, made.rest, standIns, made.unverified ? reflowedIn(lock, parent.id, { moving: true }) : left);
}

/**
 * FR-4.3: the places to compare with are read before the first write of each unit and kept in the lock, so that what
 * others moved until now is not taken for ours. While a unit of this parent is in progress the older places stay: what
 * is off now can be that unit's doing.
 */
function placesBefore(pp, parent, made) {
  const lock = readLock(pp);
  const old = lock?.rest?.[parent.id];
  if (!old) return null;
  made.unverified = lock.units.some((u) => u.p === parent.id && u.st === 'moving');
  if (made.unverified) return old;
  const places = { ...placesOf(parent), ...outerOf(lock.units.find((u) => u.p === parent.id)?.s, parent.id) };
  writeRest(pp, lock.run, { ...lock.rest, [parent.id]: places });
  return places;
}

/** After the layout: the main keeps its size and lies in its home, the copy stands as the main did, nothing moved. */
function placed(pp, target, expects, made) {
  const { page, box: old, copyId, home } = made;
  const unit = at(pp, target.id, page);
  if (differs(unit, old, SIZE)) return 'size';
  if (copyId && differs(at(pp, copyId, page), old)) return 'box';
  if (movedIn(pp, home, page)) return 'board';
  if (!lies(unit, at(pp, expects.homeId, page))) return 'outside';
  return around(pp, target, made, copyId);
}

// a child of the grown board that is not where it was; one that is gone says nothing
const movedIn = (pp, home, page) => !!home?.children.some((c) => {
  const shape = at(pp, c.id, page);
  return !!shape && differs(shape, c);
});

// a unit counts as back only when the main is read back as it was
function asBefore(unit, parent, made) {
  const { unit: was, box: old, settings } = made;
  return unit.parentIndex === Math.min(was.index, parent.children.length - 1)
    && !(parent.grid && was.cell && !sameCell(unit, was.cell))
    && !(settings && layoutLost(unit, settings))
    // a layout places its own children later
    && !differs(unit, old, (parent.flex || parent.grid) && !settings.absolute ? SIZE : undefined);
}

/**
 * FR-5.7: the main goes back to its parent, place and cell, and the copy goes once the main is there; in a grid the
 * copy has gone a layout earlier (SRS-36 FR-4.6).
 */
export function returnMain(pp, target, made) {
  const { unit: was, box: old, copyId, settings } = made;
  const unit = at(pp, target.id);
  const { root } = pp.currentPage;
  const parent = was.parentId === root.id ? root : at(pp, was.parentId);
  if (!unit || !parent) return;
  const { grid } = parent;
  if (unit.parent.id !== was.parentId) {
    if (!grid) seat(parent, unit, was.index);
    else if (was.cell) appendToCell(grid, unit, was.cell.row, was.cell.column);
    else parent.appendChild(unit);
  }
  if (unit.parent.id !== was.parentId) return;
  if (grid) {
    if (was.cell) writeCell(unit, was.cell);
  } else if (copyId) at(pp, copyId)?.remove();
  if (unit.parentIndex !== was.index) reindex(unit, was.index);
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
}

/** The first step of a put-back. 'later' on a page that is not open: Penpot ignores a write there. */
function startBack(pp, target, made, outcome) {
  made.outcome = outcome;
  if (pp.currentPage.id !== made.page) return 'later';
  const copy = made.copyId && at(pp, made.copyId);
  // after a wait for the page the user can have edited the copy: then nothing is taken back, and the lock asks
  if (made.later && copy && !sameInside(copy, findShapeAnywhere(target.id)?.shape)) return 'unknown';
  // in a grid the copy goes first and the layout runs, else the arriving main gets a new column
  if (made.component && copy && parentOf(pp, made).grid) {
    copy.remove();
    made.phase = 'back1';
  } else {
    returnMain(pp, target, made);
    made.phase = 'back2';
  }
  return 'again';
}

/** A unit counts as back only when everything is read back as it was; the lock says `todo` only then. */
function isBack(pp, target, made) {
  const { unit: was, copyId, page } = made;
  const unit = at(pp, target.id, page);
  if (unit?.parent?.id !== was.parentId || (copyId && at(pp, copyId, page))) return false;
  if (!asBefore(unit, parentOf(pp, made), made) || movedIn(pp, made.home, page) || around(pp, target, made, null)) return false;
  mark(pp, made.lockId, 'todo', { copy: null });
  return true;
}

/** What `settle` does after each layout, by what was written last (plan 6.11, section 1). */
const PHASES = {
  // grid only: the main has left and the grid is laid out, so the copy pushes nothing
  left(pp, target, args, expects, made, go, waited) {
    if (made.failed || !go || waited === 'timeout') {
      if (waited === 'timeout') made.why ??= 'timeout';
      return startBack(pp, target, made, made.failed || go ? 'failed' : 'skipped');
    }
    if (pp.currentPage.id !== made.page) return 'later';
    made.phase = 'placed';
    try {
      placeCopy(pp, made.component, parentOf(pp, made), made);
      args.copyId = made.copyId;
    } catch {
      made.failed = true;
      made.why = 'write';
    }
    return 'again';
  },
  placed(pp, target, { errors }, expects, made, go, waited) {
    // the user opened another page: nothing can be written, so a unit that is home and whole is counted
    const away = pp.currentPage.id !== made.page;
    if (!go && !away) return startBack(pp, target, made, made.failed ? 'failed' : 'skipped');
    if (!made.failed) {
      const why = (waited === 'timeout' && 'timeout')
        || unmet(pp, target, expects, made) || placed(pp, target, expects, made)
        || (!made.copies.every(points) && 'copies')
        || (errorKeys(pp).some((key) => !errors.has(key)) && 'error');
      if (why) made.why = why;
    }
    if (made.failed || made.why) return away ? 'later' : startBack(pp, target, made, 'failed');
    mark(pp, made.lockId, 'checked');
    return 'fixed';
  },
  back1(pp, target, args, expects, made) {
    if (pp.currentPage.id !== made.page) return 'later';
    returnMain(pp, target, made);
    made.phase = 'back2';
    return 'again';
  },
  back2(pp, target, args, expects, made) {
    if (isBack(pp, target, made)) return made.outcome;
    return pp.currentPage.id !== made.page ? 'later' : 'unknown';
  },
};

// a flow that starts in the unit can have been added after the plan; reading the links again would hold Penpot
const startsFlow = (pp, id) => Array.from(pp.currentPage.flows ?? []).some((flow) => {
  for (let s = flow.startingBoard; s; s = s.parent) if (s.id === id) return true;
  return false;
});

export const moveUnit = {
  // the longest way: main out, copy in, copy out, main back
  rounds: 5,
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
        // the copies counted in the plan that are still there (FR-5.3)
        copies: state.componentIds.flatMap((id) => copiesOf(id).map((c) => ({ ...c, componentId: id }))).filter(points),
        unit: state,
        lockId: args.lock?.id,
        phase: parent.grid && component ? 'left' : 'placed',
      });
      made.rest = placesBefore(pp, parent, made);
      // the lock says so before the first change of the unit (SRS-36 FR-1.2)
      // FR-4.2: its own place is read just before its move; while a unit of the parent is in progress the older one stays
      const place = made.unverified ? {} : { box: off(unit), cell: state.cell };
      mark(pp, made.lockId, 'moving', { h: expects.homeId, copy: null, i: unit.parentIndex, ...place });
      // a main loose on the page and a variant set leave no copy (FR-5.5); in a grid it comes after a layout
      if (component && !parent.grid) placeCopy(pp, component, parent, made);
      arrive(home, unit, expects.mates, made);
      args.copyId = made.copyId;
    });
  },
  wrote(target, pp, args, expects, before, made) {
    made.why = withNaturalOrder(pp, () => unmet(pp, target, expects, made));
    return !made.why;
  },
  settle(target, pp, args, expects, made, go, waited) {
    // the write threw before its first change
    if (!made.unit) return 'failed';
    const out = withNaturalOrder(pp, () => PHASES[made.phase](pp, target, args, expects, made, go, waited));
    if (out === 'later') made.later = true;
    return out;
  },
};
