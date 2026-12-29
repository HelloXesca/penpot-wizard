// SRS-17 AC-1, AC-2: the Search Results screen (SRS-17 §1) and its clean version. One entry per rule.
import { describe, it, expect } from 'vitest'
import { findNode } from './beautyFixtures'
import { Q_RULES, applyQFix, mirrorTree, qLint, searchResults, searchResultsClean, shiftTree } from './srs17Fixtures'

const EXPECTED = {
  'Q-1': [{ level: 'warning', owner: 'sr', shapes: ['search', 'card1', 'card2', 'map'], message: '"Search Results" uses 3 side margins: 2, 22 and 35 px' }],
  'Q-2': [
    { level: 'warning', owner: 'sr', shapes: ['card1'], message: '"Card 1" is 2 px from the left edge and 3 px from the right edge of "Search Results"' },
    { level: 'warning', owner: 'sr', shapes: ['card2'], message: '"Card 2" is 2 px from the left edge and 3 px from the right edge of "Search Results"' },
  ],
  'Q-4': [{ level: 'hint', owner: 'sr', shapes: ['title', 'subtitle', 'search', 'chip', 'card1', 'card2', 'map'], message: '"Search Results" uses 6 vertical gaps: 4, 12, 16, 20, 27 and 42 px' }],
  'Q-5': [{ level: 'warning', owner: 'sr', shapes: ['chip', 'card1'], message: '"Sort chip" is 4 px from "Card 1"' }],
  'Q-6': [{ level: 'warning', owner: 'pill', shapes: ['pill-day', 'pill-time'], message: '"Today," and "2:30 PM" are drawn over each other' }],
  'Q-7': [{ level: 'hint', owner: 'sr', shapes: ['card2'], message: '"Card 2" has 3 parts where "Card 1" has 5; the space for the rest is empty' }],
  'Q-8': [], // N-33: the time pill is control-sized; the two cards use 16 / 16 and 16 / 15 px
  'Q-9': [{ level: 'hint', owner: 'chip', shapes: ['chip'], message: '"Sort chip" is 32 px high; tap targets need at least 44 px' }],
  'Q-10': [], // the screen has no rounded corners
  'Q-11': [], // SRS-28: no card on a band of its own colour
  'Q-12': [], // SRS-28: no text on the edge of its card
  'Q-3': [{ level: 'warning', owner: 'card2', shapes: ['card2'], message: '"Card 2" has 60 px of empty space below its content and 15 px above' }],
}

const shape = (f) => ({ level: f.level, owner: f.owner.id, shapes: f.shapes.map((s) => s.id), message: f.message })
const sorted = (list) => [...list].sort((a, b) => (a.message < b.message ? -1 : a.message > b.message ? 1 : 0))

describe('SRS-17 AC-1 the Search Results screen', () => {
  for (const [rule, expected] of Object.entries(EXPECTED)) {
    it(`SRS-17 AC-1 ${rule}: reports exactly the expected findings`, () => {
      const found = qLint(searchResults(), [rule]).findings.filter((f) => f.rule === rule).map(shape)
      expect(sorted(found)).toEqual(sorted(expected))
    })
  }

  it('SRS-17 AC-1 Q-1, Q-2, Q-3: measured values and fixes', () => {
    const r = qLint(searchResults(), ['Q-1', 'Q-2', 'Q-3'])
    const by = (rule, id) => r.findings.find((f) => f.rule === rule && f.shapes[0].id === id)
    const q1 = r.findings.find((f) => f.rule === 'Q-1')
    expect(q1.measured).toMatchObject({ k: 3, margins: [2, 22, 35], target: 22 })
    expect(q1.fix.text).toBe('Use 22 px on both sides')
    expect(q1.fix.moves).toEqual([
      { shapeId: 'search', dx: -13, dy: 0, width: 346 },
      { shapeId: 'card1', dx: 20, dy: 0, width: 346 },
      { shapeId: 'card2', dx: 20, dy: 0, width: 346 },
      { shapeId: 'map', dx: -13, dy: 0, width: 346 },
    ])
    const q2 = by('Q-2', 'card1')
    expect(q2.fix.text).toBe('Move it to 22 px from the edge, or make it touch the edge')
    expect(q2.fix.moves[0]).toEqual({ shapeId: 'card1', dx: 20, dy: 0, width: 346 })
    const q3 = by('Q-3', 'card2')
    expect(q3.fix.height).toBe(78)
    expect(q3.fix.text).toBe('Set its height to 78 px')
  })

  it('SRS-17 AC-1 Q-4, Q-5: measured values and fixes', () => {
    const r = qLint(searchResults(), ['Q-4', 'Q-5'])
    const q4 = r.findings.find((f) => f.rule === 'Q-4')
    expect(q4.measured).toMatchObject({ kind: 'rhythm', k: 6, gaps: [4, 12, 16, 20, 27, 42], column: [12, 20, 16, 4, 42, 27], targets: [16, 24, 16, 8, 40, 24], offGrid: [27, 42] })
    expect(q4.limit).toBe(4)
    expect(q4.fix.text).toBe('Use a spacing scale such as 8, 16, 24 and 32 px')
    expect(q4.fix.moves).toEqual([['subtitle', 4], ['search', 8], ['chip', 8], ['count', 8], ['card1', 12], ['card2', 10], ['map', 7]].map(([shapeId, dy]) => ({ shapeId, dx: 0, dy })))
    expect(qLint(applyQFix(searchResults(), q4.fix), ['Q-4']).findings).toEqual([])
    const q5 = r.findings.find((f) => f.rule === 'Q-5')
    expect(q5.measured).toEqual({ kind: 'crowded', axis: 'y', gap: 4, lo: 8 })
    expect(q5.fix.text).toBe('Leave at least 8 px between them (move "Card 1" 4 px down)')
    expect(q5.fix.moves).toEqual([{ shapeId: 'card1', dx: 0, dy: 4 }])
    expect(qLint(applyQFix(searchResults(), q5.fix), ['Q-5']).findings).toEqual([])
  })

  it('SRS-17 AC-1 Q-8: the time pill is not compared with the cards', () => {
    expect(qLint(searchResults(), ['Q-8']).findings).toEqual([])
    const t = searchResults()
    const pill = findNode(t, 'pill')
    expect([pill.width, pill.height]).toEqual([160, 36])
    expect(findNode(t, 'pill-day').x - pill.x).toBe(10)
    expect(findNode(t, 'c1-avatar').x - findNode(t, 'card1').x).toBe(16)
  })

  it('SRS-17 AC-1 the screen gives exactly the findings of SRS-17 AC-1', () => {
    expect(qLint(searchResults()).findings.map((f) => `${f.rule} ${f.level}`).sort()).toEqual(['Q-1 warning', 'Q-2 warning', 'Q-2 warning', 'Q-3 warning', 'Q-4 hint', 'Q-5 warning', 'Q-6 warning', 'Q-7 hint', 'Q-9 hint'])
    expect(Object.values(EXPECTED).flat()).toHaveLength(9)
  })

  it('SRS-17 AC-1 Q-6, Q-7, Q-9: measured values and fixes', () => {
    const r = qLint(searchResults(), ['Q-6', 'Q-7', 'Q-9'])
    const q6 = r.findings.find((f) => f.rule === 'Q-6')
    expect(q6.measured).toEqual({ kind: 'collision', overlapX: 18, overlapY: 18 })
    expect(q6.fix.text).toBe('Move "2:30 PM" below or beside "Today,", or merge them into one text')
    expect(q6.fix.moves).toEqual([{ shapeId: 'pill-time', dx: 21.5, dy: 0 }])
    expect(qLint(applyQFix(searchResults(), q6.fix), ['Q-6']).findings).toEqual([])
    const q7 = r.findings.find((f) => f.rule === 'Q-7')
    expect(q7.measured).toEqual({ kind: 'repeat', parts: 3, of: 5, missing: 2, like: { id: 'card1', name: 'Card 1' } })
    expect(q7.fix).toEqual({ action: 'none', text: 'Add the missing parts, or fit "Card 2" to its content' })
    const q3 = qLint(searchResults(), ['Q-3']).findings[0]
    expect(qLint(applyQFix(searchResults(), q3.fix), ['Q-7']).findings).toEqual([])
    const q9 = r.findings.find((f) => f.rule === 'Q-9')
    expect(q9.measured).toEqual({ kind: 'target', width: 72, height: 32, size: 32, need: 44, least: 24 })
    expect(q9.fix).toEqual({ action: 'resize', shapeId: 'chip', height: 44, text: 'Make it 44 px high' })
    expect(qLint(applyQFix(searchResults(), q9.fix), ['Q-9']).findings).toEqual([])
  })

  it('SRS-17 AC-1 the fixture has the numbers of SRS-17 §1', () => {
    const t = searchResults()
    const n = (id) => findNode(t, id)
    const col = ['title', 'subtitle', 'search', 'chip', 'card1', 'card2', 'map'].map(n)
    const gaps = col.slice(1).map((c, i) => c.y - (col[i].y + col[i].height))
    expect(gaps).toEqual([12, 20, 16, 4, 42, 27])
    const day = n('pill-day')
    expect(day.x + day.width - n('pill-time').x).toBe(18)
    expect(day.y).toBe(n('pill-time').y)
    expect([n('card1').children.length, n('card2').children.length]).toEqual([5, 3])
    expect([n('card1').width, n('card1').height]).toEqual([n('card2').width, n('card2').height])
    expect(n('sr').width).toBe(390)
    expect(n('chip').height).toBe(32)
  })
})

describe('SRS-17 AC-2 the clean Search Results screen', () => {
  it('SRS-17 AC-2 the clean screen gives no Q finding', () => {
    expect(qLint(searchResultsClean()).findings).toEqual([])
    expect(Q_RULES).toEqual(['Q-1', 'Q-2', 'Q-3', 'Q-4', 'Q-5', 'Q-6', 'Q-7', 'Q-8', 'Q-9', 'Q-10', 'Q-11', 'Q-12'])
  })
})

describe('SRS-17 NFR-4 Search Results findings under translation and mirroring', () => {
  it('SRS-17 NFR-4 the Search Results findings do not change when the screen moves, and mirror when it is mirrored', () => {
    const base = qLint(searchResults())
    const moved = qLint(shiftTree(searchResults(), 500.25, 300.5))
    expect(moved.findings.map((f) => f.key)).toEqual(base.findings.map((f) => f.key))
    const mirrored = qLint(mirrorTree(searchResults()))
    const msgs = (r, rule) => r.findings.filter((f) => f.rule === rule).map((f) => f.message).sort()
    expect(msgs(mirrored, 'Q-1')).toEqual(msgs(base, 'Q-1'))
    expect(msgs(mirrored, 'Q-3')).toEqual(msgs(base, 'Q-3'))
    expect(msgs(mirrored, 'Q-5')).toEqual(msgs(base, 'Q-5'))
    expect(msgs(mirrored, 'Q-7')).toEqual(msgs(base, 'Q-7'))
    expect(msgs(mirrored, 'Q-9')).toEqual(msgs(base, 'Q-9'))
    expect(msgs(mirrored, 'Q-6')).toEqual(['"2:30 PM" and "Today," are drawn over each other'])
    expect(msgs(mirrored, 'Q-2')).toEqual(msgs(base, 'Q-2').map((m) => m.replace('2 px from the left edge and 3 px from the right edge', '3 px from the left edge and 2 px from the right edge')))
  })
})
