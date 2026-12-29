// @covers SRS-24 AC-6
// SRS-24 FR-2.1, Appendix B: the causes of the data, and their advice, are those of the SRS, character for character.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { FOLLOW_UP_SET } from '@/assets/judgeQuestions'
import { causeText, GENERAL_ADVICE } from '@/assets/findingTexts'

const SRS = readFileSync(resolve(process.cwd(), '.gluecharm/docs/srs/srs-24.md'), 'utf8')
const TEXT = SRS.slice(SRS.indexOf('## Appendix B.'), SRS.indexOf('### B.1 '))
const GENERAL = SRS.slice(SRS.indexOf('### B.1 '), SRS.indexOf('## Appendix C.'))

/** [question, cause, what, fix] of each row; a row with an empty first cell belongs to the question above. */
function rows() {
  const out = []
  let question = null
  for (const line of TEXT.split('\n').filter((l) => l.startsWith('|')).slice(2)) {
    const [q, cause, what, fix] = line.trim().slice(1, -1).split('|').map((c) => c.trim())
    if (q) question = q.match(/`([a-z_]+)`/)[1]
    out.push([question, cause.replaceAll('`', ''), what, fix])
  }
  return out
}

describe('SRS-24 AC-6 the causes equal Appendix B', () => {
  it('SRS-24 FR-2.1: every question with a cause list, its causes in order, their What and Try', () => {
    const table = rows()
    expect(table.length).toBeGreaterThan(30)
    const data = Object.entries(FOLLOW_UP_SET.questions).flatMap(([question, q]) =>
      Object.entries(q.causes ?? {}).map(([cause, what]) => [question, cause, what, causeText(question, cause)?.fix]))
    const byQuestion = (list) => [...list].sort((a, b) => a[0].localeCompare(b[0]))
    expect(byQuestion(data)).toEqual(byQuestion(table))
    expect(causeText('overlap', 'other')).toBeNull()
    expect(causeText('overlap', 'toString')).toBeNull()
    expect(causeText('nothing', 'x')).toBeNull()
  })
})

describe('SRS-24 AC-37 the general advices equal Appendix B.1', () => {
  it('SRS-24 AC-37: the 14 rows of B.1 are the 14 texts, character for character', () => {
    const table = GENERAL.split('\n').filter((l) => l.startsWith('|')).slice(2)
      .map((l) => l.trim().slice(1, -1).split('|').map((c) => c.trim().replaceAll('`', '')))
    expect(Object.fromEntries(table)).toEqual(GENERAL_ADVICE)
    expect(table).toHaveLength(14)
  })
})
