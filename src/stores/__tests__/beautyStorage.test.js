// SRS-15 AC-8, AC-7 (the ignore cap): per-file storage and budgets (FR-7.3, NFR-8).
import { MemoryStorage, installStorage } from './beautyMemoryStorage'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { CAPS, loadFile, saveFile, storageUse, clearLog, loadTotals, saveTotals, emptyFile } from '@/stores/beautyStorage'

let st
beforeEach(() => { st = installStorage() })

const ig = (n, at = 1) => Array.from({ length: n }, (_, i) => [`k${i}`, 'B-1', 'warning', 'hide', at + i])

describe('SRS-15 AC-7 / AC-8 storage', () => {
  it('SRS-15 AC-7 FR-7.3: 500 ignored per file, the oldest dropped first', () => {
    const r = saveFile('f1', { ...emptyFile(), ignored: ig(501) })
    expect(r.ok).toBe(true)
    const back = loadFile('f1')
    expect(back.ignored).toHaveLength(500)
    expect(back.ignored[0][0]).toBe('k1')
  })

  it('SRS-15 AC-8 NFR-8: 200 lints of unit scores, the oldest dropped', () => {
    const scores = Array.from({ length: 201 }, (_, i) => [i, [['card', { 'B-8': i }]]])
    saveFile('f1', { ...emptyFile(), scores })
    const back = loadFile('f1')
    expect(back.scores).toHaveLength(CAPS.lints)
    expect(back.scores[0][0]).toBe(1)
  })

  it('SRS-15 AC-8 NFR-8: a file over 200,000 characters is trimmed (scores first) and ends under the cap', () => {
    const big = 'x'.repeat(2000)
    const scores = Array.from({ length: 200 }, (_, i) => [i, [['card', { big }]]])
    saveFile('f1', { ...emptyFile(), ignored: ig(10), scores })
    const raw = st.getItem('beautyLint:file:f1')
    expect(raw.length).toBeLessThanOrEqual(CAPS.fileChars + 100)
    expect(loadFile('f1').ignored).toHaveLength(10)
  })

  it('SRS-15 AC-8 NFR-8: over 1,000,000 characters in all, other files lose scores first and the current file keeps its ignores', () => {
    const big = 'y'.repeat(150_000)
    for (const [id, at] of [['a', 1], ['b', 2], ['c', 3], ['d', 4], ['e', 5], ['f', 6], ['g', 7]]) {
      st.setItem(`beautyLint:file:${id}`, JSON.stringify({ ...emptyFile(), at, scores: [[1, [['r', { big }]]]] }))
    }
    expect(storageUse().total).toBeGreaterThan(CAPS.totalChars)
    saveFile('cur', { ...emptyFile(), ignored: ig(5) })
    expect(storageUse().total).toBeLessThanOrEqual(CAPS.totalChars)
    expect(loadFile('a').scores).toEqual([]) // the oldest lost its scores first
    expect(loadFile('cur').ignored).toHaveLength(5)
  })

  it('SRS-15 AC-8 NFR-8: a full storage does not throw, reports ok false and never touches other keys', () => {
    st.setItem('conversations', 'keep me')
    const spy = vi.spyOn(MemoryStorage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError') })
    let r
    expect(() => { r = saveFile('f1', { ...emptyFile(), ignored: ig(2) }) }).not.toThrow()
    spy.mockRestore()
    expect(r.ok).toBe(false)
    expect(st.getItem('conversations')).toBe('keep me')
  })

  it('SRS-15 AC-8: bad JSON loads an empty state; no file id keeps nothing', () => {
    st.setItem('beautyLint:file:f1', '{broken')
    expect(loadFile('f1')).toEqual(emptyFile())
    expect(saveFile(null, emptyFile()).memoryOnly).toBe(true)
    expect(st.length).toBe(1)
  })

  it('SRS-15 AC-8 FR-8.2: Reset clears counts, seen and scores of every file and the totals, and keeps the ignores', () => {
    saveFile('f1', { ...emptyFile(), ignored: ig(2), seen: ['a'], counts: { 'B-1': { warning: { shown: 3 } } }, scores: [[1, []]] })
    saveTotals({ 'B-1': { warning: { shown: 3 } } })
    st.setItem('other', '1')
    clearLog()
    const f = loadFile('f1')
    expect(f.ignored).toHaveLength(2)
    expect(f.seen).toEqual([])
    expect(f.counts).toEqual({})
    expect(f.scores).toEqual([])
    expect(loadTotals()).toEqual({})
    expect(st.getItem('other')).toBe('1')
  })
})

describe('SRS-24 AC-15 an ignored Opinion finding (FR-6.5)', () => {
  it('SRS-24 AC-15: a six-item ignored row survives save and load', () => {
    const row = ['J:structure@A', 'J:structure', 'warning', 'not-a-problem', 5, 'Screen A']
    saveFile('f1', { ...emptyFile(), ignored: [row] })
    expect(loadFile('f1').ignored).toEqual([row])
  })
})
