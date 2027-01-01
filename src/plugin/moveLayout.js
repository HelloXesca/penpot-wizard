// SRS-36 FR-4.5: a value of a layout that is already there is written again, so that Penpot lays the board out. No value
// changes.

// not known yet (plan 6.11 section 6, row 0): whether setRow and setColumn count from 0
const TRACK_BASE = 0;

/** False when the board has no layout. */
export function relayout(board) {
  const { flex, grid } = board;
  if (flex) {
    const { dir } = flex;
    flex.dir = dir;
  } else if (grid) {
    Array.from(grid.rows).forEach((t, i) => grid.setRow(i + TRACK_BASE, t.type, t.value));
    Array.from(grid.columns).forEach((t, i) => grid.setColumn(i + TRACK_BASE, t.type, t.value));
  }
  return !!(flex || grid);
}
