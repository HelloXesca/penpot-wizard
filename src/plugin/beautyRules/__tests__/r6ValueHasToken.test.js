// SRS-26 R-6 "Value has a token".
import { describe, it, expect, afterEach } from 'vitest'
import { lintDesign } from '../../beautyLint'
import { board, page, rect, text } from '../../__tests__/beautyFixtures'
import { TOKEN_FIX, UNAVAILABLE } from '../../../utils/fixActions'
import { of } from '../../__tests__/beautyParts35'

const token = (name, value, type = 'borderRadius', over = {}) => ({ type: 'token', tokenType: type, id: name, libraryId: 'me', libraryName: 'this file', local: true, name, value, ...over })
const md = token('radius.md', 8)
const used = rect('used', 500, 0, 100, 40, { borderRadius: 4, tokens: ['borderRadiusTopLeft'] })
const r6 = (nodes, tokens = [md]) => of(lintDesign(page([...nodes]), { rules: ['R-6'], reuse: { valueTokens: tokens, pageId: 'p' } }), 'R-6')
const box = (over = {}) => rect('a', 0, 0, 100, 40, { borderRadius: 8, ...over })

afterEach(() => { for (const k of Object.keys(TOKEN_FIX)) TOKEN_FIX[k] = true })

describe('SRS-26 R-6', () => {
  it('AC-7: a radius equal to a token of a type the page uses is a Hint that names it', () => {
    const [f] = r6([box(), used])
    expect(f).toMatchObject({
      level: 'hint', shapes: [{ id: 'a' }], message: 'Corner radius 8 has a token: radius.md',
      asset: { type: 'token', id: 'radius.md', name: 'radius.md', value: { type: 'borderRadius', value: 8 } },
      action: { kind: 'use-token', label: 'Use token radius.md', lossless: true, expects: [[{ property: 'radius', value: 8 }]], unavailable: null },
    })
    TOKEN_FIX.borderRadius = false
    expect(r6([box(), used])[0].action.unavailable).toBe(UNAVAILABLE.tokenValue)
  })

  it('AC-7: off by 1, 0, unequal corners, a token on it, a copy and no token of the type in use are not reported', () => {
    expect(r6([box({ borderRadius: 9 }), used])).toEqual([])
    expect(r6([box({ borderRadius: 0 }), used], [token('radius.0', 0)])).toEqual([])
    expect(r6([box({ cornersDiffer: true }), used])).toEqual([])
    expect(r6([box({ tokens: ['borderRadiusBottomLeft'] }), used])).toEqual([])
    expect(r6([box({ tokens: ['all'] }), used])).toEqual([])
    expect(r6([box({ component: 'copy' }), used])).toEqual([])
    expect(r6([box()])).toEqual([])
    expect(r6([box(), used], [])).toEqual([])
  })

  it('AC-7: gaps, paddings, font size and stroke width each have their type', () => {
    const flex = board('f', 0, 100, 300, 100, [], { layout: 'flex', dir: 'row', rowGap: 8, columnGap: 8, paddingTop: 8, paddingRight: 3, paddingBottom: 0, paddingLeft: 3 })
    const label = text('t', 0, 300, 80, 20, { fontSize: 16 })
    const line = rect('s', 0, 400, 100, 40, { strokes: [{ color: '#000000', opacity: 1, width: 2 }] })
    const two = rect('s2', 0, 500, 100, 40, { strokes: [{ width: 2 }, { width: 2 }] })
    const inUse = rect('u', 600, 0, 10, 10, { tokens: ['paddingTop', 'fontSize', 'strokeWidth'] })
    const found = r6([flex, label, line, two, inUse], [token('sp', 8, 'spacing'), token('fs', 16, 'fontSizes'), token('bw', 2, 'borderWidth'), md])
    expect(found.map((f) => `${f.shapes[0].id} ${f.measured.property}`).sort()).toEqual(['f columnGap', 'f paddingTop', 'f rowGap', 's strokeWidth', 't fontSize'])
  })

  it('AC-7 (FR-1.4): equal tokens are choices in set order; a themed one makes the fix lossy', () => {
    const [f] = r6([box(), used], [md, token('radius.card', 8)])
    expect(f.asset.choices.map((c) => c.id)).toEqual(['radius.card'])
    const [g] = r6([box(), used], [token('radius.md', 8, 'borderRadius', { themed: true })])
    expect(g.action.lossless).toBe(false)
  })

  it('AC-7: a name in two active sets is offered once', () => {
    const [f] = r6([box(), used], [md, token('radius.md', 8, 'borderRadius', { id: 'other' })])
    expect([f.asset.id, f.asset.choices]).toEqual(['radius.md', undefined])
  })
})
