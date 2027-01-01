// SRS-34 FR-11.11, NFR-7: what is kept of a fast edit.
import { describe, it, expect, beforeEach } from 'vitest'
import { $fastEditLog, fastEditLog, LOG_SIZE, noteFastEdit } from '../fastEditLog'

beforeEach(() => $fastEditLog.set([]))

const strings = (value, out = []) => {
  if (typeof value === 'string') out.push(value)
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) { out.push(k); strings(v, out) }
  return out
}

describe('SRS-34 AC-25 the log of fast edits', () => {
  it('SRS-34 AC-25: keeps the last 50', () => {
    for (let i = 0; i < LOG_SIZE + 7; i += 1) noteFastEdit({ why: 'taken', stage: 'check', ms: i })
    expect(fastEditLog()).toHaveLength(LOG_SIZE)
    expect(fastEditLog()[0].ms).toBe(7)
  })

  it('SRS-34 AC-25: a reason outside the list is kept as other', () => {
    noteFastEdit({ why: 'make my card bigger', stage: 'somewhere' })
    expect(fastEditLog()).toEqual([{ why: 'other' }])
  })

  it('SRS-34 AC-25: nothing of what is given can be kept but fixed words and numbers', () => {
    const words = Array.from({ length: 40 }, (_, i) => `secret ${i} ${Math.random().toString(36).slice(2)}`)
    for (const word of words) {
      noteFastEdit({
        why: word, stage: word, ms: word, readMs: word, askMs: word, shapes: word, judge: word, route: word, text: word, name: word,
        confidences: { [word]: 1, shape: word }, refused: { [word]: 1, overlap: word },
      })
    }
    const kept = strings(fastEditLog())
    for (const word of words) expect(kept).not.toContain(word)
    expect(JSON.stringify(fastEditLog())).not.toContain('secret')
  })

  it('SRS-34 AC-25: numbers, the confidences by question and the kinds that refused', () => {
    noteFastEdit({
      why: 'nothing-fits', stage: 'plan', ms: 812.4, readMs: 40, askMs: 700, shapes: 12, judge: 'luna', route: 'openai',
      confidences: { operation: 0.9, shape: 0.55, several: 0.01 }, refused: { overlap: 3, cut: 1 },
    })
    expect(fastEditLog()).toEqual([{
      why: 'nothing-fits', stage: 'plan', ms: 812, readMs: 40, askMs: 700, shapes: 12, judge: 'luna', route: 'openai',
      confidences: { operation: 0.9, shape: 0.55, several: 0.01 }, refused: { overlap: 3, cut: 1 },
    }])
  })
})
