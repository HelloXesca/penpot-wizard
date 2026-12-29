// SRS-24 FR-12.4: when the note is shown. Mirrors `shown` of specs/quint/srs24_first_note.qnt.
import { describe, it, expect } from 'vitest'
import { checksNoteVisible } from '@/utils/checksNote'

const BOOL = [false, true]

describe('SRS-24 FR-12.4 checksNoteVisible', () => {
  it('SRS-24 FR-12.4: shown only with something to show, in a place that exists, until it is closed', () => {
    let shown = 0
    for (const closed of BOOL) {
      for (const standalone of BOOL) {
        for (const row of BOOL) {
          for (const cards of [0, 2]) {
            for (const findings of [0, 2]) {
              const got = checksNoteVisible({ closed, standalone, row, cards, findings })
              if (got) shown += 1
              expect(got).toBe(!closed && !standalone && row && cards + findings > 0)
            }
          }
        }
      }
    }
    expect(shown).toBe(3) // a card, findings, or both
  })
})
