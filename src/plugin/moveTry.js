// E2E-only (SRS-36 section 5, T-9): writes that leave a grid as it was, for the tries on a damaged board (ds-move-kick).
// A user build drops it, so it has no top-level side effects.
import { cellOf } from './dsReads';
import { relayout } from './moveLayout';

const SPANS = ['row', 'column', 'rowSpan', 'columnSpan'];

const celled = (parent) => Array.from(parent.children ?? []).filter((c) => c.layoutCell?.row && !c.layoutChild?.absolute);

function setIndex(shape, index) {
  if (shape.parentIndex === index) return;
  shape.setParentIndex(index);
  if (shape.parentIndex < index) shape.setParentIndex(index + 1);
}

/** From the most harmless. `skip` is a child that is not seated again. */
export const KICKS = {
  cells(parent) {
    // without the "skip if equal" test of the move
    for (const child of celled(parent)) {
      for (const key of SPANS) {
        const value = child.layoutCell[key];
        if (value != null) child.layoutCell[key] = value;
      }
    }
  },
  track: relayout,
  seat(parent, skip) {
    const order = Array.from(parent.children).sort((a, b) => a.parentIndex - b.parentIndex);
    const cells = celled(parent).map((child) => [child, cellOf(child.layoutCell)]);
    const write = (child, cell) => SPANS.forEach((key) => {
      if (cell[key] && child.layoutCell[key] !== cell[key]) child.layoutCell[key] = cell[key];
    });
    for (const [child, cell] of cells) {
      if (child.id === skip) continue;
      parent.grid.appendChild(child, cell.row, cell.column);
      write(child, cell);
    }
    // a seat can have pushed another one on
    cells.forEach(([child, cell]) => write(child, cell));
    order.forEach(setIndex);
  },
  gap(parent) {
    const { grid } = parent;
    const gap = grid.rowGap ?? 0;
    grid.rowGap = gap + 1;
    grid.rowGap = gap;
  },
};
