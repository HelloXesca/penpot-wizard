// SRS-43 FR-1.2, FR-1.3: what the agent is told about parts that it left where nobody sees them. Panel only.
import { safeName } from './selectionContext.js';

const LIMIT = 900; // NFR-1
const END = 'Move each back unless it is meant.';

const round = (v) => Math.round(v * 10) / 10;
const within = (a, b) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.width <= b.x + b.width + 1 && a.y + a.height <= b.y + b.height + 1;

/**
 * FR-1.3: the call gave numbers counted from the screen, and the tool takes them from the direct parent.
 * `from`: the boxes of the direct parent, the part and the screen. `given`: what the call gave.
 */
function hintText(from, { parentX, parentY } = {}) {
  const isX = typeof parentX === 'number';
  const isY = typeof parentY === 'number';
  if (!from || (!isX && !isY)) return '';
  const { type, name, parent, part, screen } = from;
  const askX = isX ? parentX : part.x - screen.x;
  const askY = isY ? parentY : part.y - screen.y;
  if (!within({ x: screen.x + askX, y: screen.y + askY, width: part.width, height: part.height }, screen)) return '';
  const x = parent.x - screen.x;
  const y = parent.y - screen.y;
  return `parentX and parentY count from the direct parent, here the ${safeName(type)} "${safeName(name)}" at ${round(x)}, ${round(y)}: `
    + `for ${round(askX)}, ${round(askY)} on the screen use parentX ${round(askX - x)}, parentY ${round(askY - y)}. `;
}

/**
 * The plugin's { off, offMore, from? }, each off { id, name, x, y, board: { name, width, height } }.
 * `given`: the parentX and parentY of the call.
 */
export function placeNote(place = {}, given) {
  const { off = [], offMore = 0, from } = place;
  const tail = `${hintText(from, given)}${END}`;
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
