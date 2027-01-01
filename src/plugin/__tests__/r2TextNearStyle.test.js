// SRS-26 FR-1.2, FR-5.2: R-2, a text close to a library style.
import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { TEXT_STYLE_FIX, UNAVAILABLE } from '../../utils/fixActions'
import { page, text } from './beautyFixtures'

const style = (id, over = {}) => ({
  type: 'typography', id, libraryId: 'acme', libraryName: 'Acme DS', local: false, name: id,
  value: { fontFamily: 'Inter', fontSize: '16', fontWeight: '400', fontStyle: 'normal', lineHeight: '1.2', letterSpacing: '0', textTransform: 'none', ...over },
})
const t = (id, over = {}) => text(id, 16, 16, 100, 20, { fontFamily: 'Inter', fontStyle: 'normal', letterSpacing: 0, textTransform: 'none', ...over })
const lint = (nodes, typographies = [style('Body')], rules = ['R-2']) => lintDesign(page(nodes), { rules, reuse: { typographies, pageId: 'p' } })
const found = (...args) => lint(...args).findings

describe('SRS-26 R-2', () => {
  it('reports a size 2 px off or less, or another line height or letter spacing', () => {
    const near = found([t('a', { fontSize: 15 }), t('b', { fontSize: 18 }), t('c', { lineHeight: 1.5 }), t('d', { letterSpacing: 1 })])
    expect(near.map((f) => f.shapes[0].id).sort()).toEqual(['a', 'b', 'c', 'd'])
    expect(near.find((f) => f.shapes[0].id === 'a')).toMatchObject({ level: 'hint', asset: { id: 'Body' }, message: '"a" is Inter 15. The closest library style is Body, Inter 16 (Acme DS)' })
  })

  it('reports nothing for a text that is far, of another family or weight, equal to any style, or with a token', () => {
    const nodes = [
      t('far', { fontSize: 19 }), t('family', { fontSize: 15, fontFamily: 'Roboto' }), t('weight', { fontSize: 15, fontWeight: 700 }),
      t('equal', { fontSize: 14 }),
      ...['fontSize', 'typography', 'fontFamilies', 'fontWeight', 'letterSpacing'].map((k) => t(k, { fontSize: 15, tokens: [k] })),
    ]
    expect(found(nodes, [style('Body'), style('Small', { fontSize: '14' })])).toEqual([])
  })

  it('counts a mixed or unread text as not checked', () => {
    const r = lint([t('m', { fontSize: 15, mixed: true }), t('u', { fontSize: 15, fontFamily: null })])
    expect(r.findings).toEqual([])
    expect(r.skipped.reuseNotChecked).toBe(2)
  })

  it('offers equally close styles as choices, the closest first', () => {
    const [f] = found([t('a', { fontSize: 15 })], [style('Far', { fontSize: '17' }), style('A', { fontSize: '14' }), style('B')])
    expect(f.asset.id).toBe('A')
    expect(f.asset.choices.map((c) => c.id)).toEqual(['B'])
  })

  it('has a lossy action that expects the six values, with a button only after the trial', () => {
    const [off] = found([t('a', { fontSize: 15 })])
    expect(off.action).toMatchObject({ kind: 'use-text-style', lossless: false, unavailable: UNAVAILABLE.textStyle })
    expect(off.action.expects).toEqual([[{ fontFamily: 'Inter', fontSize: 15, fontWeight: 400, fontStyle: 'normal', lineHeight: 1.2, letterSpacing: 0, textTransform: 'none' }]])
    TEXT_STYLE_FIX.on = true
    try {
      expect(found([t('a', { fontSize: 15 })])[0].action.unavailable).toBeNull()
    } finally {
      TEXT_STYLE_FIX.on = false
    }
  })

  it('compares the case too, null and "none" alike', () => {
    expect(found([t('a', { textTransform: null })])).toEqual([])
    const [f] = found([t('a')], [style('Caps', { textTransform: 'uppercase' })])
    expect(f.message).toBe('"a" is Inter 16. The closest library style is Caps, Inter 16 (Acme DS): case none, the style has uppercase')
    expect(found([t('a', { fontSize: 15 })], [style('Body', { textTransform: null })])[0].asset.id).toBe('Body')
  })

  it('at equal size names what differs, and the key changes with the value', () => {
    const of = (lineHeight) => found([t('a', { lineHeight })], [style('Body', { lineHeight: '1.5' })])[0]
    expect(of(1.2).message).toBe('"a" is Inter 16. The closest library style is Body, Inter 16 (Acme DS): line height 1.2, the style has 1.5')
    expect(of(1.2).key).not.toBe(of(1.3).key)
    const keys = [{ letterSpacing: 1 }, { letterSpacing: 2 }, { textTransform: 'lowercase' }, { textTransform: 'capitalize' }].map((over) => found([t('a', over)])[0].key)
    expect(new Set(keys).size).toBe(4)
  })

  it('B-5 leaves out the sizes of a text that R-2 names, and shows them with R-2 off', () => {
    const nodes = [t('a', { fontSize: 15 }), t('b')]
    const close = (rules) => found(nodes, undefined, rules).filter((f) => f.rule === 'B-5' && /are close/.test(f.message))
    expect(close(['B-5'])).toHaveLength(1)
    expect(close(['B-5', 'R-2'])).toEqual([])
  })
})
