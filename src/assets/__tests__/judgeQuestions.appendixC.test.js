// @covers SRS-24 AC-23
// SRS-24 FR-9.1, FR-9.12, Appendix C: the texts of the first request are those of the SRS, character for character.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { QUESTION_SET } from '@/assets/judgeQuestions'

const SRS = readFileSync(resolve(process.cwd(), '.gluecharm/docs/srs/srs-24.md'), 'utf8')
const APPENDIX = SRS.slice(SRS.indexOf('## Appendix C.'))
const section = (from, to) => APPENDIX.slice(APPENDIX.indexOf(from), to ? APPENDIX.indexOf(to) : APPENDIX.length)
/** The table rows whose first cell is a `code` id: [id, ...cells]. */
const rows = (text) => text.split('\n').filter((l) => l.startsWith('| `'))
  .map((l) => l.trim().slice(1, -1).split('|').map((c) => c.trim()))
  .map(([id, ...cells]) => [id.replaceAll('`', ''), ...cells])
const quoted = (cell) => [...cell.matchAll(/"([^"]+)"(?= \/| \(|$)/g)].map((m) => m[1])
const explanation = (q) => [q.criteria.true, q.criteria.false]
const { breakers, firstLook } = QUESTION_SET
const byId = new Map([...breakers, ...firstLook.findings, ...firstLook.picture, ...firstLook.inventory].map((q) => [q.id, q]))

describe('SRS-24 AC-23, AC-31 the question data equals Appendix C', () => {
  it('SRS-24 AC-23: the three wordings of broken', () => {
    const paragraph = section('### C.1', '### C.2').split('\n\n')[1]
    const wordings = [...paragraph.matchAll(/"([^"]+)"/g)].map((m) => m[1])
    expect(wordings).toHaveLength(3)
    expect([byId.get('broken').instructions, ...byId.get('broken').rewordings]).toEqual(wordings)
  })

  it('SRS-24 AC-31: the explanations of the breakers', () => {
    const table = rows(section('### C.1', '### C.2'))
    expect(table.map((r) => r[0])).toEqual(breakers.map((q) => q.id))
    for (const [id, yes, no] of table) expect(explanation(byId.get(id)), id).toEqual([yes, no])
  })

  it('SRS-24 AC-23, AC-31: the wordings and explanations of the finding questions', () => {
    const table = rows(section('### C.2', '### C.3'))
    const wordings = table.filter((r) => r.length === 5)
    expect(wordings.map((r) => r[0])).toEqual(firstLook.findings.map((q) => q.id))
    for (const [id, , cell] of wordings) {
      const q = byId.get(id)
      const mine = q.second ? [q.instructions, q.second.instructions] : [q.instructions, ...q.rewordings]
      expect(mine, id).toEqual(quoted(cell))
    }
    const yn = table.filter((r) => r.length === 3)
    expect(yn).toHaveLength(5)
    for (const [id, yes, no] of yn) expect(explanation(byId.get(id)), id).toEqual([yes, no])
  })

  it('SRS-24 AC-23, AC-31: the picture questions', () => {
    const table = rows(section('### C.3', '### C.4'))
    expect(table.map((r) => r[0])).toEqual(firstLook.picture.map((q) => q.id))
    for (const [id, wording, yes, no] of table) {
      const q = byId.get(id)
      expect(q.instructions, id).toBe(wording.slice(1, wording.lastIndexOf('"')))
      if (yes) expect(explanation(q), id).toEqual([yes, no])
    }
  })

  it('SRS-24 AC-23, AC-31: the 39 inventory questions, in order', () => {
    const table = rows(section('### C.4', '### C.5'))
    expect(table).toHaveLength(39)
    expect(firstLook.inventory.map((q) => [q.id, q.instructions, ...explanation(q)]))
      .toEqual(table.map(([id, wording, yes, no]) => [id, wording.slice(1, -1), yes, no]))
  })

  it('SRS-24 AC-23, AC-31: every option and its text, in order', () => {
    const lines = section('### C.5').split('\n').filter((l) => /^\|[^|]*\| `/.test(l))
    const options = { main_action: [], screen_kind: [] }
    let question = null
    for (const l of lines) {
      const [first, key, text] = l.trim().slice(1, -1).split('|').map((c) => c.trim())
      if (first) question = first.replaceAll('`', '')
      options[question].push([key.replaceAll('`', ''), text])
    }
    for (const id of Object.keys(options)) expect(Object.entries(byId.get(id).criteria), id).toEqual(options[id])
    expect(options.screen_kind).toHaveLength(10)
    expect(options.main_action).toHaveLength(6)
  })
})
