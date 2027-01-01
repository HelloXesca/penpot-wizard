// SRS-26 FR-3.4, FR-3.11, FR-5.3: the preview of a replacement.
import { describe, it, expect } from 'vitest'
import { replacePreview } from '../replacePreview'
import { actionFor, previewOf, UNAVAILABLE } from '../fixActions'
import { card } from '../../plugin/__tests__/beautyParts35'

const asset = { type: 'component', id: 'c', libraryId: 'acme', libraryName: 'Acme DS', name: 'Card / Product' }
const action = (ids = ['a']) => actionFor('replace-with-component', {
  targets: ids.map((id) => ({ type: 'layer', id })), expects: ids.map(() => []), asset, lossless: false,
})
const seen = (over = {}) => ({
  name: 'Card 3', expects: { all: 'x', geo: 'y' }, part: card('p'), main: card('m'), mainHash: 'h', parent: null, inMain: false, blocked: null,
  own: 0, inner: 0, fx: 0, mixed: [], pointedAt: false, topBoard: false, ...over,
})
const preview = (...list) => replacePreview(action(list.map((_, i) => `t${i}`)), asset, list)

describe('SRS-26 the preview of a replacement', () => {
  it('AC-12 (FR-5.3): what changes, stays and is lost, in the order of FR-3.4', () => {
    const p = previewOf(action(), { fixed: ['a'], seen: [seen()] })
    expect(Object.keys(p).slice(0, 4)).toEqual(['changes', 'stays', 'lost', 'count'])
    expect(p).toMatchObject({
      changes: ['Replace "Card 3" with an instance of Card / Product (Acme DS).'],
      lost: ['The id of the layer, so notes or tools that point at it no longer do.'], count: '1 part', usable: 1, effects: null, blocked: null,
    })
    expect(p.stays).toMatch(/^Text content, image fills, position, layer order/)
    expect(p.send).toEqual({ targets: [{ type: 'layer', id: 'a' }], expects: [{ all: 'x', geo: 'y' }], value: 'h' })
  })

  it('AC-12: a different size is given', () => {
    expect(preview(seen({ main: card('m', 0, 0, { w: 124 }) })).changes).toContain('Size: 120 x 40 to 124 x 40')
  })

  it('AC-12: colours that differ, mixed styles, effects and interactions inside are listed', () => {
    const p = preview(seen({ part: card('p', 0, 0, { fill: '#000000' }), mixed: ['Title'], fx: 2, inner: 1 }))
    expect(p.lost.slice(1)).toEqual([
      'Colours or styles that differ from the component: fill of "p".',
      'Mixed styles inside the text "Title".',
      'Effects and export settings of 2 layers.',
      'Interactions on 1 layer inside it.',
    ])
  })

  it('AC-12 (U-6): a top board with comments says so, with the note about undo', () => {
    expect(preview(seen({ topBoard: true, comments: 2 })).lost.at(-1))
      .toBe('2 comments on this board stay where they are but no longer belong to a board. Undo does not bring that back.')
    expect(preview(seen({ topBoard: true, comments: null })).lost.at(-1)).toMatch(/^Comments on this board, if any/)
  })

  it('AC-12: a part that is itself a main component has no button', () => {
    expect(preview(seen({ blocked: 'main' }))).toMatchObject({ blocked: 'This part is a main component.', usable: 0 })
  })

  it('AC-12 (R-5): texts without a match are listed', () => {
    expect(preview(seen({ unmatched: { texts: ['Buy'], pictures: [], layers: [] } })).stays).toMatch(/^Text content and image fills that have a match in the component, position/)
    expect(preview(seen({ unmatched: { texts: ['Buy'], pictures: [], layers: [] } })).lost).toContain('The text "Buy" has no layer of that name in the component.')
  })

  it('AC-12: a weak match names the fills that differ', () => {
    const p = preview(seen({ main: card('m', 0, 0, { fill: '#000000' }) }))
    expect(JSON.stringify([p.changes, p.lost])).toMatch(/[Ff]ill/)
  })

  it('AC-3 (FR-3.5): in a flex parent neighbours may move; in a main, copies change', () => {
    const p = preview(seen({ parent: 'flex', inMain: true }))
    expect(p.effects).toBe('Neighbours in the flex layout may move. This is a main component, so its copies change too.')
    expect(p.stays).toMatch(/flex layout stay/)
  })

  it('AC-12 (FR-5.3): a part an interaction points at has the reason and no button; of several it is left out', () => {
    const p = preview(seen({ pointedAt: true }))
    expect(p).toMatchObject({ blocked: UNAVAILABLE.pointedAt, usable: 0 })
    const two = preview(seen(), seen({ name: 'Card 4', blocked: 'locked' }), null)
    expect(two.changes).toEqual(['Replace 1 part with instances of Card / Product (Acme DS).', '1 part is left out. This part is locked.'])
    expect(two.send.targets).toEqual([{ type: 'layer', id: 't0' }])
  })

  it('FR-3.11: a bulk preview gives the total and names the parts that lose more than their id', () => {
    const p = preview(seen(), seen({ name: 'Card 4', fx: 1 }))
    expect(p.count).toBe('2 parts')
    expect(p.changes).toHaveLength(1)
    const sized = preview(seen({ main: card('m', 0, 0, { w: 124 }) }), seen({ main: card('m', 0, 0, { w: 124 }), part: card('p', 0, 0, { w: 124 }) }))
    expect(sized.changes[1]).toBe('Size: 120 x 40 to 124 x 40 (1 part)')
    expect(p.lost).toEqual(['The ids of the layers, so notes or tools that point at them no longer do.', 'Card 4: Effects and export settings of 1 layer.'])
  })
})

describe('SRS-26 the preview after the review', () => {
  it('AC-12: layers, pictures and settings without a match are listed as the plugin read them', () => {
    const lost = preview(seen({ unmatched: { texts: ['Old'], pictures: ['Photo'], layers: ['A', 'B'] }, hidden: ['Secret'], settings: ['opacity of "Label"'] })).lost
    expect(lost).toEqual(expect.arrayContaining([
      'The text "Old" has no layer of that name in the component.',
      'The picture "Photo" has no layer of that name in the component.',
      'Layers with no match in the component: "A", "B".',
      'Hidden layers are not kept: "Secret".',
      'Settings that differ from the component: opacity of "Label".',
    ]))
  })

  it('AC-12: gradients with other stops differ', () => {
    const g = (color) => ({ kind: 'gradient', grad: ['linear', [color, '#ffffff']] })
    const part = card('p')
    const main = card('m')
    part.fills = [g('#000000')]
    main.fills = [g('#ff0000')]
    expect(preview(seen({ part, main })).lost).toContain('Colours or styles that differ from the component: fill of "p".')
  })

  it('AC-12: when the part is gone it says so, not "0 parts"', () => {
    expect(preview(null)).toMatchObject({ blocked: 'The part is no longer there. Check again.', count: null, usable: 0 })
  })
})

describe('SRS-26 the preview, round 2', () => {
  it('AC-12: names the size limits of the component and the interaction aimed at the part', () => {
    const lost = preview(seen({ limits: ['max width'], self: 1 })).lost
    expect(lost).toContain('The component has a size limit that the part does not have, and it may apply to the instance: max width.')
    expect(lost).toContain('An interaction of the part that points at the part itself is not kept.')
  })
})
