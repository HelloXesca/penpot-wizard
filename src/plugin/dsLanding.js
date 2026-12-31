// SRS-25 FR-5.17: where a unit lands in a home board without a layout. Pure: boxes in, a spot out.

const near = (a, b, gap) => a.x < b.x + b.width + gap && b.x < a.x + a.width + gap
  && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap;

/**
 * Beside the last unit of its family when nothing is in the way, else a new row below the lowest child.
 * `mates` are the ids of the children of the unit's family.
 * @returns {{ x: number, y: number, grow: ?{ width: number, height: number } }}
 */
export function landing(board, children, unit, mates, gap = 40) {
  const { width, height } = unit;
  const family = children.filter((c) => mates.has(c.id));
  let spot;
  if (family.length) {
    const last = family.reduce((a, b) => (b.y > a.y || (b.y === a.y && b.x > a.x) ? b : a));
    const beside = { x: last.x + last.width + gap, y: last.y, width, height };
    if (!children.some((c) => near(c, beside, gap))) spot = beside;
  }
  spot ??= children.length
    ? { x: Math.min(...children.map((c) => c.x)), y: Math.max(...children.map((c) => c.y + c.height)) + gap }
    : { x: board.x + gap, y: board.y + gap };
  const grown = {
    width: Math.max(board.width, spot.x + width + gap - board.x),
    height: Math.max(board.height, spot.y + height + gap - board.y),
  };
  return { x: spot.x, y: spot.y, grow: grown.width > board.width || grown.height > board.height ? grown : null };
}
