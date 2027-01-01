// SRS-26 part 3, step 1: what the lint read gives the rule R-1.
import { describe, it, expect, afterEach } from 'vitest'
import { buildLintTree } from '../beautyTree'
import { fakePenpot, page, rect, text } from './beautyFixtures'

const NEED = ['strokes', 'tokens', 'library', 'reuse']

function read({ library, connected = [], need = NEED, ...opts }) {
  const fake = fakePenpot(page([rect('a', 0, 0, 10, 10)]), { library })
  Object.assign(fake.penpot.currentPage.root.children[0], {
    strokes: [
      { strokeColor: '#111111', strokeWidth: 0 },
      { strokeColor: '#FF0000', strokeOpacity: 0.5, strokeWidth: 2, strokeColorRefId: 'c1' },
      { strokeColorGradient: {}, strokeWidth: 1 },
    ],
  })
  globalThis.penpot = { library: { local: { id: 'me' }, connected: [{ id: 'me', name: 'This file', colors: [] }, ...connected] } }
  return buildLintTree(fake.penpot, { need, ...opts })
}

afterEach(() => { delete globalThis.penpot })

const tokenSet = (active, tokens) => ({ active, tokens })
const token = (name, resolvedValue, type = 'color') => ({ id: name, name, type, resolvedValue })

describe('SRS-26 the lint read for R-1', () => {
  it('AC-7: a stroke carries its library link and its place', () => {
    const strokes = read({}).root.children[0].strokes
    expect(strokes).toMatchObject([{ i: 1, refId: 'c1', color: '#ff0000', opacity: 0.5 }, { i: 2, kind: 'gradient' }])
  })

  it('AC-7: only tokens of active sets, with a plain hex', () => {
    const sets = [
      tokenSet(true, [token('red', '#D92D20'), token('ref', '{red}'), token('size', '#000000', 'dimension'), token('none', undefined)]),
      tokenSet(false, [token('off', '#000000')]),
    ]
    const r = read({ library: { colors: [{ id: 'c1', name: 'Red', path: 'Danger', color: '#D92D20', opacity: 1 }], tokens: { sets } } })
    expect(r.colourTokens).toEqual([{ id: 'red', name: 'red', value: '#d92d20' }])
    expect(r.libraryColours).toEqual([{ id: 'c1', name: 'Red', path: 'Danger', color: '#d92d20', opacity: 1 }])
  })

  it('FR-1.10: connected colours only when asked, the open file is not among them', () => {
    const connected = [
      { id: 'L', name: 'Acme DS', colors: [{ id: 'x', name: 'Red', path: 'Danger', color: '#D92D20' }] },
      { id: 'B', name: 'Broken', get colors() { throw new Error('no') } },
    ]
    expect(read({ connected }).libraries).toBeUndefined()
    const r = read({ connected, libraries: true })
    expect(r.libraries).toEqual([
      { id: 'L', name: 'Acme DS', colours: [{ id: 'x', name: 'Red', path: 'Danger', color: '#d92d20', opacity: 1 }] },
      { id: 'B', name: 'Broken', failed: true },
    ])
  })

  it("NFR-1: without 'reuse' the payload is as before", () => {
    const r = read({ need: ['strokes', 'tokens', 'library'], libraries: true, library: { colors: [{ id: 'c1', name: 'Red', color: '#D92D20' }] } })
    expect(Object.keys(r)).toEqual(['root', 'scope', 'pageBackground', 'libraryColours', 'shapes', 'truncated', 'truncatedReason', 'msRead'])
    expect(Object.keys(r.libraryColours[0])).toEqual(['id', 'name', 'color', 'opacity'])
    expect(Object.keys(r.root.children[0].strokes[0])).toEqual(['color', 'opacity', 'width'])
  })
})

describe('SRS-26 the lint read for R-6', () => {
  it('AC-7 (P-5): number tokens of active sets, themed with a second set of the name or a theme', () => {
    const t = (name, value, type = 'borderRadius') => token(name, value, type)
    const sets = [tokenSet(true, [t('md', 8), t('sp', 4, 'spacing'), t('op', 1, 'opacity')]), tokenSet(false, [t('md', 12)])]
    const r = read({ library: { tokens: { sets } } })
    expect(r.valueTokens).toEqual([
      { id: 'md', name: 'md', type: 'borderRadius', value: 8, themed: true },
      { id: 'sp', name: 'sp', type: 'spacing', value: 4, themed: false },
    ])
    expect(read({ library: { tokens: { sets, themes: [{}] } } }).valueTokens[1].themed).toBe(true)
  })

  it('P-6: marks a layer whose corners differ', () => {
    const tokens = { sets: [tokenSet(true, [token('md', '8', 'borderRadius')])] }
    const fake = fakePenpot(page([rect('a', 0, 0, 10, 10)]), { library: { tokens } })
    Object.assign(fake.penpot.currentPage.root.children[0], { borderRadiusTopLeft: 8, borderRadiusTopRight: 0, borderRadiusBottomRight: 8, borderRadiusBottomLeft: 8 })
    globalThis.penpot = { library: { local: { id: 'me' }, connected: [] } }
    const node = () => buildLintTree(fake.penpot, { need: ['radius', 'reuse'] }).root.children[0]
    expect(node().cornersDiffer).toBe(true)
    // without an active radius token the corners are not read
    tokens.sets[0].active = false
    expect(node()).not.toHaveProperty('cornersDiffer')
  })
})

describe('SRS-26 the lint read for R-2', () => {
  const body = { id: 'y', name: 'Body', path: '', fontFamily: 'Inter', fontSize: '16', fontWeight: '400', fontStyle: 'normal', lineHeight: '1.2', letterSpacing: '0', textTransform: 'none' }
  const readText = (typographies, connected = []) => {
    const fake = fakePenpot(page([text('t', 0, 0, 10, 10)]))
    Object.assign(fake.penpot.currentPage.root.children[0], { fontFamily: 'Inter', fontStyle: 'normal', letterSpacing: '0.5' })
    fake.penpot.library.local.typographies = typographies
    globalThis.penpot = { library: { local: { id: 'me' }, connected } }
    return buildLintTree(fake.penpot, { need: ['text', 'reuse', 'typo'], libraries: true })
  }

  it('reads the text styles, and the three values of a text only when there is one', () => {
    const r = readText([body])
    expect(r.typographies).toEqual([body])
    expect(r.root.children[0]).toMatchObject({ fontFamily: 'Inter', fontStyle: 'normal', letterSpacing: 0.5, textTransform: 'none' })
    expect(readText([]).root.children[0]).not.toHaveProperty('fontFamily')
  })

  it('reads them from a connected library too', () => {
    const r = readText([], [{ id: 'L', name: 'Acme DS', colors: [], typographies: [body] }])
    expect(r.libraries[0].typographies).toEqual([body])
    expect(r.root.children[0].fontFamily).toBe('Inter')
  })
})
