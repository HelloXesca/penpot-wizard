// SRS-36 FR-4.7 (fault B1): what is inside a component and its copy, compared value by value (AC-4).
import { describe, it, expect, afterEach } from 'vitest'
import { insideOf, sameInside } from '../replaceKind.js'
import { moveFile } from './moveFixtures.js'

afterEach(() => { delete globalThis.penpot })

/** A main with a text, a rectangle and a board that holds a rectangle, and a copy of it. */
function pair() {
  const s = moveFile()
  const screenId = s.screen('plain')
  const main = s.main(screenId, 'Button', { x: 20, y: 20 })
  s.inside(main, 'text', { name: 'label', characters: 'Buy', fontSize: '14', width: 50, height: 20 })
  const panel = s.inside(main, 'board', { name: 'panel', width: 40, height: 20 })
  s.inside(panel, 'rect', { name: 'dot', width: 5, height: 5 })
  const copy = s.componentOf(main).instance()
  s.shape(screenId).appendChild(copy)
  const [bg, label, box] = s.kids(copy.id)
  const record = (id) => s.f.record(id)
  return { ...s, screenId, main, copy: copy.id, bg, label, box, dot: s.kids(box)[0], record }
}
const same = (s) => sameInside(s.shape(s.copy), s.shape(s.main))

const EDITS = {
  'the words': (s) => { s.record(s.label).characters = 'Sell' },
  'the font size': (s) => { s.record(s.label).fontSize = '16' },
  'a fill': (s) => { s.record(s.bg).fills = [{ fillColor: '#ff0000' }] },
  'a library colour': (s) => { s.record(s.bg).fills = [{ fillColor: '#ff0000', fillColorRefId: 'c1', fillColorRefFile: 'f1' }] },
  'a stroke': (s) => { s.record(s.bg).strokes = [{ strokeColor: '#000000' }] },
  'a shadow': (s) => { s.record(s.bg).shadows = [{ blur: 4 }] },
  'the radius': (s) => { s.record(s.bg).borderRadius = 8 },
  'the opacity': (s) => { s.record(s.bg).opacity = 0.5 },
  'the opacity of the copy itself': (s) => { s.record(s.copy).opacity = 0.5 },
  'a hidden layer': (s) => { s.record(s.bg).hidden = true },
  'a flip': (s) => { s.record(s.bg).flipX = true },
  'an inner size': (s) => { s.record(s.bg).width += 4 },
  'an inner place': (s) => { s.record(s.bg).x += 4 },
  'a layer name': (s) => { s.record(s.dot).name = 'point' },
  'a token': (s) => { s.record(s.bg).tokens = { fill: 'color.red' } },
  'a layer added': (s) => s.inside(s.copy, 'rect', { name: 'more' }),
  'a layer removed': (s) => s.shape(s.dot).remove(),
  'a layer moved in the order': (s) => s.shape(s.label).setParentIndex(0),
  'an interaction': (s) => s.shape(s.bg).addInteraction('click', { type: 'open-url', url: 'https://example.test' }),
}

describe('SRS-36 FR-4.7 sameInside', () => {
  it('an untouched copy is the same, wherever it stands and whatever it is called', () => {
    const s = pair()
    expect(same(s)).toBe(true)
    const shape = s.shape(s.copy)
    Object.assign(shape, { x: 300, y: 200, name: 'Other' })
    expect([same(s), insideOf(shape) === null]).toEqual([true, false])
  })

  it.each(Object.keys(EDITS))('%s edited in the copy is seen', (name) => {
    const s = pair()
    EDITS[name](s)
    expect(same(s)).toBe(false)
  })

  it('a text with two styles is not sure, so not the same', () => {
    const s = pair()
    for (const id of [s.label, s.kids(s.main)[1]]) s.record(id).fontSize = 'mixed'
    expect([insideOf(s.shape(s.main)), same(s)]).toEqual([null, false])
  })

  // as read in Penpot: a stroke carries its marks as JSON, which differ; a shadow is JSON with its id only
  const marked = (mark, extra) => Object.defineProperty({ strokeColor: '#000000', strokeWidth: 1, ...extra }, '$hash', { value: mark, enumerable: true })
  const hidden = (values) => {
    const shadow = { toJSON: () => ({ id: 's1' }) }
    for (const [k, v] of Object.entries({ id: 's1', ...values })) Object.defineProperty(shadow, k, { get: () => v })
    return shadow
  }
  /** The copy read with these values on its rectangle, the original with those: as handles of Penpot, not copies. */
  const read = (s, ofCopy, ofMain) => {
    const as = (shape, values) => new Proxy(shape, { get: (t, k) => {
      if (k === 'children') return t.children?.map((c) => (c.name === 'bg' ? new Proxy(c, { get: (x, key) => (key in values ? values[key] : Reflect.get(x, key)) }) : c))
      return Reflect.get(t, k)
    } })
    return sameInside(as(s.shape(s.copy), ofCopy), as(s.shape(s.main), ofMain))
  }

  it('the marks of Penpot in a stroke are not an edit; its width is', () => {
    const s = pair()
    expect(read(s, { strokes: [marked(1)] }, { strokes: [marked(2)] })).toBe(true)
    expect(read(s, { strokes: [marked(1, { strokeWidth: 2 })] }, { strokes: [marked(2)] })).toBe(false)
  })

  it.each([['offsetX', 8], ['blur', 9], ['color', { color: '#ff0000' }], ['hidden', true]])('a shadow that is JSON with its id only: an edited %s is seen', (key, value) => {
    const s = pair()
    const was = { style: 'drop-shadow', offsetX: 4, blur: 4, color: { color: '#000000' }, hidden: false }
    expect(read(s, { shadows: [hidden(was)] }, { shadows: [hidden(was)] })).toBe(true)
    expect(read(s, { shadows: [hidden({ ...was, [key]: value })] }, { shadows: [hidden(was)] })).toBe(false)
  })

  it('a copy and its original tell their component differently: that is not compared', () => {
    const s = pair()
    expect(read(s, { component: () => ({ id: 'c1' }), isComponentCopyInstance: () => true }, { component: () => null, isComponentCopyInstance: () => false })).toBe(true)
  })

  it('a value that cannot be read is not the same', () => {
    const s = pair()
    const broken = new Proxy(s.shape(s.copy), { get: (t, k) => { if (k === 'fills') throw new Error('no'); return Reflect.get(t, k) } })
    expect(sameInside(broken, s.shape(s.main))).toBe(false)
    expect(sameInside(s.shape(s.copy), undefined)).toBe(false)
  })
})
