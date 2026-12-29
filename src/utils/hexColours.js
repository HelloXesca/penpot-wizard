// SRS-31 FR-31.1: which hex codes get a swatch. Same rules as specs/lean/srs31 (ASCII only).
const CODE = /#([0-9a-fA-F]*)/g
const BLOCKS_BEFORE = /[0-9A-Za-z_#&/]/
const BLOCKS_AFTER = /[0-9A-Za-z_-]/
const LENGTHS = [3, 4, 6, 8]

/**
 * `code` is true in inline code. `prev` and `next` are the characters around `text` when it is part
 * of a longer run. Returns [{ index, hex }], with `hex` without the '#'.
 */
export function findHexColours(text, { code = false, prev = '', next = '' } = {}) {
  const found = []
  for (const match of text.matchAll(CODE)) {
    const { index } = match
    const hex = match[1]
    if (!LENGTHS.includes(hex.length)) continue
    // FR-31.1.2: the code stands on its own.
    if (BLOCKS_BEFORE.test(text[index - 1] ?? prev)) continue
    if (BLOCKS_AFTER.test(text[index + match[0].length] ?? next)) continue
    // FR-31.1.3: in normal text `#123` is an issue number.
    if (!code && hex.length !== 6 && /^\d+$/.test(hex)) continue
    found.push({ index, hex })
  }
  return found
}
