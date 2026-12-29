import { findHexColours } from './hexColours'

// SRS-31: rehype plugin that puts a swatch before each hex code. Runs on the HTML tree of react-markdown.

const SKIP = new Set(['pre', 'a']) // FR-31.1.4
const TRANSPARENT = new Set(['strong', 'em', 'del']) // a code's neighbours can lie across these

/** The first (step 1) or last (step -1) character of a node: '' at a boundary, null if it has no text. */
function edge(node, step) {
  if (node.type === 'text') return node.value ? node.value.at(step === 1 ? 0 : -1) : null
  if (node.type !== 'element' || !TRANSPARENT.has(node.tagName)) return ''
  return neighbour(node.children, step === 1 ? 0 : node.children.length - 1, step, null)
}

function neighbour(nodes, start, step, fallback) {
  for (let i = start; i >= 0 && i < nodes.length; i += step) {
    const char = edge(nodes[i], step)
    if (char !== null) return char
  }
  return fallback
}

/** Returns new nodes and leaves `node` as it was, so that neighbours are always read from the original text. */
function walk(node, context, options) {
  if (node.type === 'text') return split(node, context, options)
  if (node.type !== 'element' && node.type !== 'root') return [node]
  if (SKIP.has(node.tagName)) return [node]
  const { children } = node
  const isCode = node.tagName === 'code'
  const open = node.type === 'root' || TRANSPARENT.has(node.tagName)
  const outer = open ? context : { prev: '', next: '' }
  return [{
    ...node,
    children: children.flatMap((child, i) => walk(child, {
      code: context.code || isCode,
      prev: neighbour(children, i - 1, -1, outer.prev),
      next: neighbour(children, i + 1, 1, outer.next),
    }, options)),
  }]
}

function split(node, context, { className, swatchClassName }) {
  const { value } = node
  const found = findHexColours(value, context)
  if (!found.length) return [node]
  const out = []
  let done = 0
  const text = (end) => {
    if (end > done) out.push({ type: 'text', value: value.slice(done, end) })
  }
  for (const { index, hex } of found) {
    text(index)
    done = index + hex.length + 1
    out.push({
      type: 'element',
      tagName: 'span',
      properties: { className: [className] },
      children: [
        // NFR-31.1: decorative. NFR-31.2: only '#' and the matched digits reach the style.
        { type: 'element', tagName: 'span', properties: { className: [swatchClassName], ariaHidden: 'true', style: { '--swatch': `#${hex}` } }, children: [] },
        { type: 'text', value: `#${hex}` },
      ],
    })
  }
  text(value.length)
  return out
}

export function rehypeColourSwatches(options) {
  return (tree) => {
    const [root] = walk(tree, { code: false, prev: '', next: '' }, options)
    tree.children = root.children
  }
}
