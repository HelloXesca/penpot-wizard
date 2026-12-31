// SRS-34 FR-11.3, FR-11.4: the versioned questions and limits of fast edits.
// SRS-16 FR-13.2's "no negation" check is not applied: the words are those measured in S-6 and hold "not" and "nothing".
import { describe, it, expect } from 'vitest'
import { EDIT_LIMITS, EDIT_QUESTIONS, EDIT_QUESTION_VERSION } from '../editQuestions'

const questions = Object.entries(EDIT_QUESTIONS)

describe('SRS-34 AC-24 the questions of a fast edit', () => {
  it('SRS-34 AC-24: the version is derived from the content and pinned', () => {
    expect(EDIT_QUESTION_VERSION).toBe('1.l5ttlp')
  })

  it('SRS-34 AC-24: every list has a "none" entry', () => {
    for (const name of ['operation', 'shape', 'goal', 'colour', 'edge']) expect(EDIT_QUESTIONS[name].criteria, name).toHaveProperty('none')
  })

  it('SRS-34 AC-24: every question has a limit for both models, and no limit is without a question', () => {
    for (const model of ['luna', 'jev']) {
      expect(Object.keys(EDIT_LIMITS[model]).sort()).toEqual(Object.keys(EDIT_QUESTIONS).sort())
      for (const v of Object.values(EDIT_LIMITS[model])) expect(v > 0 && v < 1).toBe(true)
    }
  })

  it('SRS-34 AC-24: every instruction is a question, choices and yes/no answers are explained, nothing asks to count or measure', () => {
    for (const [name, q] of questions) {
      expect(q.instructions, name).toMatch(/\?/)
      expect(['choice', 'noul']).toContain(q.type)
      for (const d of Object.values(q.criteria)) expect(d, name).toBeTruthy()
      expect(q.instructions).not.toMatch(/how many|count|measure|pixel/i)
    }
  })
})
