// SRS-26 R-3 "Copy of a component".
import { describe, it, expect } from 'vitest'
import { lintDesign } from '../../beautyLint'
import { board, group, page, rect, solid } from '../../__tests__/beautyFixtures'
import { card, mainOf, of, run } from '../../__tests__/beautyParts35'

const r3 = (nodes, reuse) => of(run(nodes, reuse, ['R-3']), 'R-3')

describe('SRS-26 R-3', () => {
  it('AC-7: a drawn part that equals a main is found, and the message names the component and its library', () => {
    const [f] = r3([card('Card 3', 16, 16)])
    expect(f).toMatchObject({
      level: 'warning', shapes: [{ id: 'Card 3' }], message: 'Card 3 looks like the component Card / Product (Acme DS)',
      asset: { type: 'component', id: 'comp', libraryId: 'acme', libraryName: 'Acme DS', name: 'Card / Product' },
      fix: { text: 'Replace it with Card / Product (Acme DS)' },
    })
  })

  it('AC-7: one just outside (2 px higher) is not', () => {
    expect(r3([card('a', 16, 16, { h: 42 })])).toEqual([])
  })

  it('AC-7 (FR-1.3): a main is not compared with its own component nor with its sibling variants', () => {
    const own = card('a', 16, 16, { extra: { component: 'main', componentRoot: true, componentId: 'comp' } })
    expect(r3([own])).toEqual([])
    const sibling = [mainOf(card('m'), { set: 's' }), mainOf(card('m'), { id: 'other', set: 's' })]
    expect(r3([own], { mains: sibling })).toEqual([])
    const unrelated = mainOf(card('m'), { id: 'x' })
    expect(r3([own], { mains: [mainOf(card('m')), unrelated] })[0].asset.id).toBe('x')
  })

  it('AC-7: a layer inside a main of that component, an instance, a layer inside a copy and a hidden part are not reported', () => {
    const inMain = board('outer', 0, 0, 300, 300, [card('a', 16, 16)], { component: 'main', componentRoot: true, componentId: 'comp' })
    expect(r3([inMain])).toEqual([])
    expect(r3([card('a', 16, 16, { extra: { component: 'copy' } })])).toEqual([])
    expect(r3([board('outer', 0, 0, 300, 300, [card('a', 16, 16)], { component: 'copy' })])).toEqual([])
    expect(r3([card('a', 16, 16, { extra: { hidden: true } })])).toEqual([])
  })

  it('AC-7: a group counts as a part too', () => {
    const inside = card('a', 16, 16).children
    const main = mainOf(group('g', card('m').children))
    expect(r3([group('a', inside)], { mains: [main] })).toHaveLength(1)
  })

  it('AC-7: each variant is compared on its own and the finding names the variant', () => {
    const mains = [mainOf(card('m', 0, 0, { fill: '#000000' }), { id: 'd', set: 's', props: { State: 'Default' } }),
      mainOf(card('m'), { id: 'h', set: 's', props: { State: 'Hover' }, path: '', name: 'Button' })]
    const [f] = r3([card('a', 16, 16)], { mains })
    expect(f.asset.id).toBe('h')
    expect(f.message).toBe('a looks like the component Button, variant State=Hover (Acme DS)')
  })

  it('AC-7 (FR-1.4): two components that fit: the first is the asset, the other is in choices', () => {
    const own = mainOf(card('m'), { id: 'own', libraryName: 'this file', libraryId: 'me' })
    const [f] = r3([card('a', 16, 16)], { mains: [own, mainOf(card('m'))] })
    expect(f.asset.id).toBe('own')
    expect(f.asset.choices.map((c) => c.id)).toEqual(['comp'])
  })

  it('AC-7 (FR-2.2): the key changes with the structure and with the rounded size', () => {
    const key = (node) => r3([node], { mains: [mainOf(node)] })[0].key
    expect(key(card('a', 16, 16))).toBe(key(card('a', 40, 90, { label: 'Buy' })))
    expect(key(card('a', 16, 16))).not.toBe(key(card('a', 16, 16, { w: 121 })))
  })
})

describe('SRS-26 FR-1.6 the limit of the Reuse rules', () => {
  it('AC-5: 400 colours do not push the copies of a component off the list', () => {
    const colours = [{ type: 'colour', id: 'c', libraryId: 'acme', libraryName: 'Acme DS', name: 'Red', color: '#d92d20', opacity: 1 }]
    const many = Array.from({ length: 400 }, (_, i) => rect(`r${i}`, (i % 20) * 120, 500 + Math.floor(i / 20) * 60, 100, 40, { fills: [solid('#d92d20')] }))
    const r = lintDesign(page([card('x', 16, 16), card('y', 200, 16), ...many]), { rules: ['R-1', 'R-3'], reuse: { colours, tokens: [], mains: [mainOf(card('m'))] } })
    expect(of(r, 'R-3').map((f) => f.shapes[0].id).sort()).toEqual(['x', 'y'])
    expect(r.findings).toHaveLength(300)
    expect(r.reuseCapped).toBe(true)
  })
})

describe('SRS-26 R-3 button', () => {
  it('AC-12 (FR-3.2): the finding replaces that one layer, with a preview', () => {
    const [f] = r3([card('a', 16, 16)])
    expect(f.action).toMatchObject({
      kind: 'replace-with-component', label: 'Replace with Card / Product', targets: [{ type: 'layer', id: 'a' }], lossless: false, unavailable: null,
    })
  })

  it('AC-12 (FR-5.3): a locked, rotated or flipped part and a part in a grid have the reason and no button', () => {
    const why = (extra) => r3([card('a', 16, 16, { extra })])[0].action.unavailable
    expect(why({ locked: true })).toBe('This part is locked.')
    expect(why({ flipped: true })).toBe('This part is rotated or flipped.')
    expect(why({ rotation: 10 })).toBe('This part is rotated or flipped.')
    expect(why({ component: 'main', componentRoot: true, componentId: 'another' })).toBe('This part is a main component.')
    const grid = board('g', 0, 0, 300, 300, [card('a', 16, 16)], { layout: 'grid' })
    expect(r3([grid])[0].action.unavailable).toMatch(/grid layout/)
  })
})
