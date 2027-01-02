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
    // a main somewhere inside the part would go with it
    const holder = card('a', 16, 16)
    holder.children[0].component = 'main'
    expect(r3([holder])[0].action.unavailable).toBe('This part holds a main component.')
    const grid = board('g', 0, 0, 300, 300, [card('a', 16, 16)], { layout: 'grid' })
    expect(r3([grid])[0].action.unavailable).toMatch(/grid layout/)
  })
})

describe('SRS-26 R-3 weak matches', () => {
  const dark = (id, over = {}) => card(id, 16, 16, { fill: '#000000', ...over })

  it('AC-7: the same structure and names with another colour is a Hint that says it looks different', () => {
    // the fixtures name a layer by its id, so the part takes the names of the main
    const [f] = r3([card('a', 16, 16, { fill: '#000000', extra: { name: 'm', children: card('m').children } })])
    expect(f).toMatchObject({
      level: 'hint', message: 'm is built like Card / Product (Acme DS), but looks different',
      action: { kind: 'replace-with-component', lossless: false, unavailable: null },
    })
  })

  it('AC-7: 3 layers with other names are not found, 4 layers are', () => {
    expect(r3([dark('a')])).toEqual([])
    const four = (id, over) => {
      const c = card(id, 16, 16, over)
      return { ...c, children: [...c.children, rect(`${id}x`, 20, 20, 10, 10)] }
    }
    expect(r3([four('a', { fill: '#000000' })], { mains: [mainOf(four('m'))] })[0].level).toBe('hint')
    expect(r3([four('a', { fill: '#000000', w: 133 })], { mains: [mainOf(four('m'))] })).toEqual([])
  })

  it('AC-7: a strong match wins over a weak one', () => {
    const mains = [mainOf(card('a', 0, 0, { fill: '#000000' }), { id: 'dark' }), mainOf(card('m'), { id: 'blue' })]
    const [f] = r3([card('a', 16, 16)], { mains })
    expect(f).toMatchObject({ level: 'warning', asset: { id: 'blue' } })
    expect(f.asset.choices).toBeUndefined()
  })

  it('AC-7 (FR-1.3): a main, a sibling variant, a layer inside a copy and a part R-5 reports give no weak finding', () => {
    const main = mainOf(card('m', 0, 0, { fill: '#000000' }), { set: 's' })
    const named = (id, extra) => card(id, 16, 16, { extra: { name: 'm', children: card('m').children, ...extra } })
    const own = named('a', { component: 'main', componentRoot: true, componentId: 'comp' })
    expect(r3([own], { mains: [main, mainOf(card('m', 0, 0, { fill: '#222222' }), { id: 'other', set: 's' })] })).toEqual([])
    expect(r3([board('outer', 0, 0, 300, 300, [named('a')], { component: 'copy' })], { mains: [main] })).toEqual([])
    const detached = [{ id: 'a', componentId: 'comp', libraryId: 'acme', libraryName: 'Acme DS', name: 'Card' }]
    expect(r3([named('a')], { mains: [main] })).toHaveLength(1)
    expect(of(run([named('a')], { mains: [main], detached }), 'R-3')).toEqual([])
  })

  it('AC-7 (FR-1.4): at most five choices', () => {
    const mains = Array.from({ length: 8 }, (_, i) => mainOf(card('m', 0, 0, { fill: '#222222' }), { id: `c${i}` }))
    const [f] = r3([card('a', 16, 16, { extra: { name: 'm', children: card('m').children } })], { mains })
    expect(f.asset.id).toBe('c0')
    expect(f.asset.choices).toHaveLength(5)
  })
})

describe('SRS-26 FR-1.5 weak matches that are not', () => {
  const weak = (node, main) => r3([node], { mains: [mainOf(main)] }).filter((f) => f.level === 'hint')

  it('a main component is not built like another main', () => {
    const other = card('a', 16, 16, { fill: '#000000' })
    const main = card('a', 16, 16)
    expect(weak(other, main)).toHaveLength(1)
    expect(weak({ ...other, component: 'main', componentRoot: true, componentId: 'mine' }, main)).toEqual([])
  })

  it('a drawing of other paths is not; an icon button with another icon still is', () => {
    const path = (id, pathSig) => ({ ...rect(id, 0, 0, 8, 8), type: 'path', pathSig, name: 'p' })
    const icon = (sig) => group('g', [0, 1, 2].map((i) => path(`p${i}`, sig + i)), { x: 16, y: 16, width: 24, height: 24, name: 'i' })
    expect(weak(icon('cog'), icon('bell'))).toEqual([])
    const button = (sig) => board('b', 16, 16, 40, 40, [icon(sig)], { name: 'i' })
    const main = button('bell')
    const recoloured = (node) => ({ ...node, fills: [solid('#000000')] })
    expect(weak(recoloured(button('cog')), main)).toHaveLength(1)
  })
})
