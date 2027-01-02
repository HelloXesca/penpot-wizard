// SRS-43 FR-1.2, FR-1.3: what the agent is told about parts that it left where nobody sees them. Panel only.
import { safeName } from './selectionContext.js';

const LIMIT = 900; // NFR-1
const END = 'Move each back unless it is meant.';

function hintText({ type, name, x, y, askX, askY, useX, useY }) {
  return `parentX and parentY count from the direct parent, here the ${safeName(type)} "${safeName(name)}" at ${x}, ${y}: `
    + `for ${askX}, ${askY} on the screen use parentX ${useX}, parentY ${useY}. `;
}

/** { off: [{ id, name, x, y, board: { name, width, height } }], offMore, hint? } as the plugin gives it. */
export function placeNote({ off = [], offMore = 0, hint } = {}) {
  const tail = `${hint ? hintText(hint) : ''}${END}`;
  const boards = new Map();
  for (const part of off) {
    const { name, width, height } = part.board;
    const key = `Now wholly outside the board "${safeName(name)}" (${width} x ${height}), which hides what is outside it: `;
    boards.set(key, [...(boards.get(key) ?? []), part]);
  }
  let text = '';
  let left = off.length + offMore;
  let full = false;
  for (const [head, parts] of boards) {
    const listed = [];
    for (const p of parts) {
      const line = `"${safeName(p.name)}" (${p.id}) at ${p.x}, ${p.y}`;
      // 12: room for the count of the rest
      full ||= text.length + head.length + [...listed, line].join('; ').length + 2 + tail.length + 12 > LIMIT;
      if (full) break;
      listed.push(line);
    }
    if (listed.length) text += `${head}${listed.join('; ')}. `;
    left -= listed.length;
  }
  return `${text}${left ? `${left} more. ` : ''}${tail}`;
}
