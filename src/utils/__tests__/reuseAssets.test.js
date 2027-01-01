// SRS-26 part 3, step 2: what R-1 compares with and what was compared.
import { describe, it, expect } from 'vitest'
import { reuseAssets, reuseEmptyText, notComparedText, comparedText, componentsAgeText } from '../reuseAssets'
import { WORDS } from '../../projectSearch/status'

const colour = (id, name = id, extra = {}) => ({ id, name, path: '', color: '#D92D20', opacity: 1, ...extra })
const read = (extra = {}) => ({ localLibraryId: 'me', libraryColours: [], scope: { kind: 'page' }, ...extra })
const source = (id, name, state = null, colours = [colour(id + '-c')]) => ({ id, name, state, colours })
const index = (sources = [], notConnected = []) => ({ usable: true, sources, notConnected })
const run = (r, i) => reuseAssets({ read: r, index: i })

describe('SRS-26 reuse assets', () => {
  it('AC-7 (FR-1.4): this file first, then libraries by name', () => {
    const r = run(read({ libraryColours: [colour('own', 'Red', { path: 'Danger' })] }), index([source('z', 'Zeta'), source('a', 'Acme DS')]))
    expect(r.colours.map((c) => [c.libraryName, c.id])).toEqual([['this file', 'own'], ['Acme DS', 'a-c'], ['Zeta', 'z-c']])
    expect(r.colours[0]).toMatchObject({ name: 'Danger / Red', color: '#d92d20', libraryId: 'me', local: true })
  })

  it('AC-10 (FR-4.6): each row of the table in its situation', () => {
    const text = (r, i, hasAssets = true) => reuseEmptyText(run(r, i).comparison, { hasAssets }).text
    expect(text(read(), index())).toBe('No missed reuse found on this page.')
    expect(text(read(), index([], [{ name: 'Marketing Kit' }])))
      .toBe('No reuse findings in what was checked. Not compared: Marketing Kit (not connected). Connect it in Assets > Libraries to include it.')
    expect(text(read({ truncated: true }), index())).toBe('No reuse findings in what was checked. The page is too large to check completely.')
    expect(text(read(), index([source('a', 'Acme DS', WORDS.indexing)]))).toBe('Acme DS is still being indexed. Findings may be added.')
    expect(text(read(), index([source('a', 'Acme DS', WORDS.stale)]))).toBe('No reuse findings in what was checked. Acme DS may be out of date.')
    expect(text(read(), index(), false)).toBe('This file has no library yet, so there is nothing to compare with.')
    // D-4.3-6: also without the index, when there is nothing at all
    expect(text(read(), null, false)).toBe('This file has no library yet, so there is nothing to compare with.')
    expect(run(read(), null).comparison.assets).toBe(0)
  })

  it('AC-10 (FR-4.6): "Compared with this file and Acme DS. Not compared: Marketing Kit (not connected)."', () => {
    const c = run(read({ libraryColours: [colour('own')] }), index([source('a', 'Acme DS')], [{ name: 'Marketing Kit' }])).comparison
    expect(comparedText(c)).toBe('Compared with this file and Acme DS. Not compared: Marketing Kit (not connected).')
    expect(c.assets).toBe(2)
    expect(comparedText(run(read(), index()).comparison)).toBe('Compared with this file.')
    expect(comparedText(run(read(), index([source('a', 'Acme DS'), source('b', 'Brand')])).comparison))
      .toBe('Compared with this file, Acme DS and Brand.')
  })

  it('AC-10: only the "may be out of date" row asks for Try again', () => {
    const retry = (i, r = read()) => reuseEmptyText(run(r, i).comparison).retry
    expect(retry(index([source('a', 'A', WORDS.stale)]))).toBe(true)
    for (const i of [index(), index([], [{ name: 'K' }]), index([source('a', 'A', WORDS.indexing)]), index([source('a', 'A', WORDS.commentsFailed)])]) {
      expect(retry(i)).toBe(false)
    }
    expect(retry(index(), read({ truncated: true }))).toBe(false)
  })

  it('AC-10: "No missed reuse found on this page." never after a partial comparison', () => {
    let seed = 7
    const pick = (list) => { seed = (seed * 1103515245 + 12345) % 2147483648; return list[Math.floor(seed / 65536) % list.length] }
    for (let n = 0; n < 500; n += 1) {
      const state = pick([null, null, WORDS.indexing, WORDS.stale, WORDS.commentsFailed])
      const truncated = pick([false, false, true])
      const notConnected = pick([[], [], [{ name: 'K' }]])
      const kind = pick(['page', 'page', 'selection'])
      const usable = pick([true, true, false])
      const full = state === null && !truncated && !notConnected.length && kind === 'page' && usable
      const r = read({ truncated, scope: { kind } })
      const c = run(r, usable ? index([source('a', 'A', state)], notConnected) : null).comparison
      expect(c.complete).toBe(full)
      expect(reuseEmptyText(c, { hasAssets: true }).text === 'No missed reuse found on this page.').toBe(full)
    }
  })

  it('AC-10: a library the index calls out of date is named so', () => {
    const r = run(read(), index([source('a', 'Acme DS', WORDS.stale)], [{ name: 'Marketing Kit' }]))
    expect(r.colours.map((c) => c.libraryName)).toEqual(['Acme DS'])
    expect(notComparedText(r.comparison)).toBe('Not compared: Marketing Kit (not connected). Acme DS may be out of date.')
    expect(notComparedText(run(read(), index()).comparison)).toBe('')
  })

  it('FR-1.10: without the index the colours of the read are used', () => {
    const libraries = [{ id: 'l', name: 'Acme DS', colours: [colour('c')] }, { id: 'x', name: 'Broken', failed: true }]
    const r = run(read({ libraries, colourTokens: [{ id: 't', name: 'color.danger', value: '#d92d20' }] }), null)
    expect(r.colours.map((c) => c.id)).toEqual(['c'])
    expect(r.tokens).toMatchObject([{ type: 'token', id: 't', color: '#d92d20', libraryId: 'me' }])
    expect(r.comparison.complete).toBe(false)
    expect(notComparedText(r.comparison)).toBe('Not compared: Broken (could not be read).')
  })
})

describe('SRS-26 what was compared of the components', () => {
  const done = (over = {}) => ({ status: 'done', mains: [{ id: 'm' }], ...over })
  const libs = (mains, i = index([source('a', 'Acme DS')])) => reuseAssets({ read: read(), index: i, mains })
  const empty = (r) => reuseEmptyText(r.comparison, { hasAssets: true }).text

  it('AC-10 (FR-4.6): while mains are read the library is "still being indexed" and the empty text says so', () => {
    const r = libs({ me: done(), a: { status: 'reading', mains: [] } })
    expect(empty(r)).toBe('Acme DS is still being indexed. Findings may be added.')
    expect(libs({}).comparison.complete).toBe(false)
    expect(libs({ me: done(), a: done() })).toMatchObject({ mains: [{ id: 'm' }, { id: 'm' }], comparison: { complete: true } })
  })

  it('AC-10 (U-1): a component without a main makes the comparison partial', () => {
    expect(empty(libs({ me: done(), a: done({ noMain: 1 }) }))).toBe('No reuse findings in what was checked. Acme DS may be out of date.')
    expect(empty(libs({ me: done(), a: done({ capped: true }) }))).toBe('No reuse findings in what was checked. Not compared: Acme DS (only the first 2,000 components).')
    expect(empty(libs({ me: done(), a: { status: 'failed' } }))).toBe('No reuse findings in what was checked. Not compared: Acme DS (could not be read).')
  })

  it('AC-10: "No missed reuse found on this page." never while the mains of a library are missing', () => {
    const states = [undefined, { status: 'reading' }, { status: 'failed' }, done({ noMain: 2 }), done({ capped: true }), done({ old: true })]
    for (const a of states) for (const me of [done(), ...states]) {
      if (a === undefined && me === undefined) continue
      if (me?.status === 'done' && !me.noMain && !me.capped && !me.old && a?.status === 'done' && !a.noMain && !a.capped && !a.old) continue
      expect(empty(libs({ me, a }))).not.toBe('No missed reuse found on this page.')
    }
  })

  it('FR-1.10: "Components of Acme DS read 12 minutes ago"', () => {
    const at = (m) => componentsAgeText({ name: 'Acme DS', readAt: 0 }, m * 60000)
    expect(at(12)).toBe('Components of Acme DS read 12 minutes ago')
    expect(at(1)).toBe('Components of Acme DS read 1 minute ago')
    expect(at(0.5)).toBe('Components of Acme DS read just now')
  })
})

describe('SRS-26 R-2 text styles', () => {
  const six = { fontFamily: 'Inter', fontSize: '16', fontWeight: '400', fontStyle: 'normal', lineHeight: '1.2', letterSpacing: '0', textTransform: 'none' }
  const index = (typographies) => ({ usable: true, notConnected: [], sources: [{ id: 'L', name: 'Acme DS', state: null, colours: [], typographies }] })

  it('lists this file first, then the libraries, with the six values', () => {
    const r = reuseAssets({ read: { localLibraryId: 'me', typographies: [{ id: 'a', name: 'Mine', path: '', ...six }] }, index: index([{ id: 'b', name: 'Regular', path: 'Body', ...six }]) })
    expect(r.typographies).toMatchObject([
      { type: 'typography', id: 'a', local: true, libraryId: 'me', name: 'Mine', value: six },
      { id: 'b', local: false, libraryName: 'Acme DS', name: 'Body / Regular' },
    ])
    expect(r.comparison.assets).toBe(2)
  })

  it('does not compare a style read without the six values, and says the library may be out of date', () => {
    const r = reuseAssets({ index: index([{ id: 'b', name: 'Old', path: '', fontFamily: 'Inter', fontSize: '16' }]) })
    expect(r.typographies).toEqual([])
    expect(r.comparison.notCompared).toEqual([{ name: 'Acme DS', why: 'may be out of date' }])
  })
})
