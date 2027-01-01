// A picture of a lint tree, for a look at what a plan of fixes does (fixScreens.test.js): fills, radii and the texts as
// their letter boxes. Pure.
import { indexTree } from '../fixCopy'

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

export function treeToSvg(tree, boardId, { outline = [] } = {}) {
  const board = indexTree(tree).get(boardId).node
  const marked = new Set(outline)
  const out = []
  const draw = (n) => {
    if (n.hidden) return
    const paint = (n.fills ?? [])[0]
    const fill = !paint ? 'none' : paint.kind === 'solid' ? paint.color : '#888888'
    const box = (b) => `x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}"`
    const line = n.strokes?.[0]?.color ? ` stroke="${n.strokes[0].color}"` : ''
    const opacity = (paint?.opacity ?? 1) * (n.opacity ?? 1)
    if (n.type === 'text') {
      const b = n.textBounds ?? n
      out.push(`<rect ${box(b)} fill="${fill}" fill-opacity="${opacity * 0.25}"/><text x="${b.x}" y="${b.y + (n.fontSize ?? 14)}" font-size="${n.fontSize ?? 14}" textLength="${b.width}" lengthAdjust="spacingAndGlyphs" fill="${fill}">${esc(n.characters ?? '')}</text>`)
    } else if (n.type === 'ellipse') {
      out.push(`<ellipse cx="${n.x + n.width / 2}" cy="${n.y + n.height / 2}" rx="${n.width / 2}" ry="${n.height / 2}" fill="${fill}" fill-opacity="${opacity}"${line}/>`)
    } else if (n.type !== 'group') out.push(`<rect ${box(n)} rx="${n.borderRadius ?? 0}" fill="${fill}" fill-opacity="${opacity}"${line}/>`)
    for (const c of n.children ?? []) draw(c)
    if (marked.has(n.id)) out.push(`<rect ${box(n)} fill="none" stroke="#ff00aa" stroke-dasharray="4 2"/>`)
  }
  draw(board)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${board.width}" height="${board.height}" viewBox="${board.x} ${board.y} ${board.width} ${board.height}" font-family="sans-serif">${out.join('')}</svg>`
}
