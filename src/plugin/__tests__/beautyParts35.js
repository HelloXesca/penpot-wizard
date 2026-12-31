// SRS-26 R-3 to R-5: a drawn card, its main and the lint run used by their tests.
import { lintDesign } from '../beautyLint'
import { partSignature } from '../../utils/reuseParts'
import { board, page, path, solid, text } from './beautyFixtures'

/** A card of 120 x 40 with an icon and a label. */
export const card = (id, x = 0, y = 0, { w = 120, h = 40, label = 'Buy', fill = '#1f6fd1', icon = 'a', extra = {} } = {}) =>
  board(id, x, y, w, h, [
    path(`${id}i`, x + 8, y + 8, 16, 16, { pathSig: icon }),
    text(`${id}t`, x + 40, y + 10, 60, 20, { characters: label, charCount: label.length }),
  ], { fills: [solid(fill)], ...extra })

export const mainOf = (node, over = {}) => ({
  id: 'comp', libraryId: 'acme', libraryName: 'Acme DS', name: 'Product', path: 'Card', set: null, props: null,
  signature: partSignature(node), ...over,
})

export const screen = (children, extra = {}) => board('screen', 0, 0, 800, 800, children, { name: 'Home', ...extra })

export const run = (nodes, reuse = {}, rules = ['R-5', 'R-3', 'R-4']) =>
  lintDesign(page([screen(nodes)]), { rules, reuse: { mains: [mainOf(card('m'))], detached: [], ...reuse } })

export const of = (result, rule) => result.findings.filter((f) => f.rule === rule)
