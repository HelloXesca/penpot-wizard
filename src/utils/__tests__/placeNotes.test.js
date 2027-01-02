// SRS-43 FR-1.2, FR-1.3, NFR-1, AC-1, AC-2: the words for what was left outside a screen.
import { describe, it, expect } from 'vitest'
import { placeNote } from '../placeNotes'

const HOME = { name: 'Home', width: 390, height: 844 }
const part = (id, name, x, y, board = HOME) => ({ id, name, x, y, board })

describe('SRS-43 placeNote', () => {
  it('AC-1: the words of the case of §1', () => {
    const box = (x, y, width, height) => ({ x, y, width, height })
    // the screen stands at 1000, 0 on the page: all numbers of the words are counted from it
    const note = placeNote({
      off: [part('i1', 'Icon / Search', 274, 1567)],
      offMore: 0,
      from: { type: 'group', name: 'Tab bar', parent: box(1135, 780, 120, 60), part: box(1274, 1567, 24, 24), screen: box(1000, 0, 390, 844) },
    }, { parentX: 139, parentY: 787 })
    expect(note).toBe('Now wholly outside the board "Home" (390 x 844), which hides what is outside it: "Icon / Search" (i1) at 274, 1567. '
      + 'parentX and parentY count from the direct parent, here the group "Tab bar" at 135, 780: for 139, 787 on the screen use parentX 4, parentY 7. '
      + 'Move each back unless it is meant.')
  })

  it('AC-2, NFR-1: long names: the list is cut at 900 characters and the rest counted', () => {
    const name = 'n'.repeat(37) + '...'
    const id = '00000000-0000-4000-8000-000000000001'
    const note = placeNote({ off: Array.from({ length: 5 }, () => part(id, name, 274, 1567)), offMore: 2 })
    expect(note.length).toBeLessThanOrEqual(900)
    expect(note).toContain(`"${name}" (${id}) at 274, 1567; `)
    expect(note).toMatch(/\. \d more\. Move each back unless it is meant\.$/)
    const short = placeNote({ off: Array.from({ length: 5 }, (_, i) => part(`p${i}`, `p${i}`, 0, 900)), offMore: 2 })
    expect(short).toContain('"p4" (p4) at 0, 900. 2 more. Move')
  })

  it('names two boards, and makes a name safe', () => {
    const card = { name: 'Card "x"\n<b>', width: 300, height: 80 }
    const note = placeNote({ off: [part('a', 'A', 1, 2), part('b', 'B', 3, 4, card)], offMore: 0 })
    expect(note).toContain('"A" (a) at 1, 2. Now wholly outside the board "Card ”x” ‹b›" (300 x 80)')
    expect(note).not.toContain('\n')
  })
})

describe('SRS-43 NFR-1, SRS-44 NFR-1: the limits', () => {
  const long = (c) => c.repeat(37) + '...'
  const uuid = '00000000-0000-4000-8000-000000000001'
  const named = (c) => ({ id: uuid, name: long(c) })

  it('parts on 5 boards with long names stay within 900 characters', () => {
    const off = ['a', 'b', 'c', 'd', 'e'].map((c) => part(uuid, long(c), 274, 1567, { name: long(c), width: 390, height: 844 }))
    const note = placeNote({ off, offMore: 0 })
    expect(note.length).toBeLessThanOrEqual(900)
    expect(note).toMatch(/\. \d more\. Move each back unless it is meant\.$/)
  })

  it('covered and over with names of 40 characters stay within 600 characters', () => {
    const note = placeNote({
      covered: { ...named('a'), count: 9999, screen: named('b') },
      over: { ...named('c'), screen: named('d') },
      free: { x: -100000.5, y: -100000.5 },
    })
    expect(note.length).toBeLessThanOrEqual(600)
  })
})
