/**
 * SRS-34 FR-4.1, NFR-2: cuts a streaming Markdown answer into finished blocks and a tail, so that only the
 * tail is formatted again on each draw.
 *
 * A cut is made after blank lines, where the next line starts a block of its own at column 0. It is not made
 * inside a code fence, nor before a list item, a quote, a table row, a link definition or an indented line,
 * which may belong to the block before. When in doubt no cut is made: after an indented or nested fence, or
 * an HTML block, the rest of the text stays in the tail.
 *
 * The cuts of a text are also cuts of every longer text that starts with it, so a block keeps its index.
 */

const FENCE = /^(`{3,}|~{3,})(.*)$/
const CLOSING_FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/ // a closing fence may be indented
// a fence that is indented or inside a list item or a quote: where it ends is not followed here
const NESTED_FENCE = /^(?:[ \t]+|(?:[-+*]|\d{1,9}[.)])[ \t]+|>[ \t]*)+(?:`{3,}|~{3,})/
// HTML blocks may hold blank lines
const HTML_BLOCK = /^ {0,3}<(?:!|\?|pre|script|style|textarea)/i
const BLANK = /^[ \t\r]*$/

/**
 * Does `line`, the first after blank lines, start a block of its own? While the line is still arriving
 * (`complete` false) the answer is yes only when more text cannot change it.
 */
function startsBlock(line, complete) {
  const text = line.replace(/\r$/, '')
  const first = text[0]
  if (!first || /[\s>|]/.test(first)) return false
  if (/[-+*]/.test(first)) return text.length > 1 && !/\s/.test(text[1])
  if (/\d/.test(first)) {
    const rest = text.replace(/^\d{1,9}/, '')
    if (!rest) return complete
    if (!/^[.)]/.test(rest)) return true
    return rest.length > 1 && !/\s/.test(rest[1])
  }
  if (first === '[') {
    const end = text.indexOf(']')
    if (end < 0 || end === text.length - 1) return complete
    return text[end + 1] !== ':'
  }
  return true
}

/**
 * @param {string} text
 * @returns {{ settled: string[], tail: string }} `settled.join('') + tail` is `text`
 */
export function splitSettled(text) {
  const settled = []
  let cut = 0 // where the block now being read starts
  let fence = null // the marker of the open code fence
  let content = false // the block being read has something in it
  let blank = false // the last line was blank
  let at = 0
  while (at < text.length) {
    const newline = text.indexOf('\n', at)
    const complete = newline >= 0
    const line = text.slice(at, complete ? newline : text.length)
    if (!fence && blank && content && startsBlock(line, complete)) {
      settled.push(text.slice(cut, at))
      cut = at
      content = false
    }
    if (!complete) break
    const bare = line.replace(/\r$/, '')
    const marker = fence ? CLOSING_FENCE.exec(bare) : FENCE.exec(bare)
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null
    } else if (marker && !(marker[1][0] === '`' && marker[2].includes('`'))) {
      fence = marker[1]
    } else if (NESTED_FENCE.test(bare) || HTML_BLOCK.test(bare)) {
      break
    }
    blank = !fence && BLANK.test(line)
    if (!BLANK.test(line)) content = true
    at = newline + 1
  }
  return { settled, tail: text.slice(cut) }
}
