// SRS-34 AC-26 (in part): the stored answers of the 50 check edits of S-6 through the built decision. This checks what
// was understood, not the edit that code carries out, on labels written by an agent: it does not show that AC-26 is met.
import { describe, it, expect } from 'vitest'
import { ANSWERS, readJson, score } from '../../../.gluecharm/docs/plans/spike-results/srs34-s6/score.mjs'
import { EDIT_LIMITS } from '../../assets/editQuestions'
import { decisionOf } from '../fastEdit'

const WANT = { 'answers-luna-openai.json': 28, 'answers-luna-openrouter.json': 28, 'answers-jev-openrouter-v1.json': 23 }
// what the rules after the decision may still refuse, as far as the stored tables tell
const LATER = {
  'answers-luna-openai.json': { untouched: 17, unknown: 9, refused: 2 },
  'answers-luna-openrouter.json': { untouched: 17, unknown: 9, refused: 2 },
  'answers-jev-openrouter-v1.json': { untouched: 15, unknown: 7, refused: 1 },
}

describe('SRS-34 AC-26 the check edits of S-6', () => {
  for (const { file, model, route } of ANSWERS) {
    it(`SRS-34 AC-26: ${model} on ${route} understands ${WANT[file]} of 50 as the agent's labels say`, () => {
      const got = score(readJson('edits.json'), readJson(file), (answers, rows) => decisionOf(answers, rows, EDIT_LIMITS[model]))
      expect(got).toMatchObject({ total: 50, taken: WANT[file], right: WANT[file], wrong: [], later: LATER[file] })
    })
  }
})
