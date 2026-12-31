// SRS-34 AC-26: the stored answers of the 50 check edits of S-6 through the built decision. The labels were written
// by an agent; the product owner's check is the criterion.
import { describe, it, expect } from 'vitest'
import { ANSWERS, readJson, score } from '../../../.gluecharm/docs/plans/spike-results/srs34-s6/score.mjs'
import { EDIT_LIMITS } from '../../assets/editQuestions'
import { decisionOf } from '../fastEdit'

const WANT = { 'answers-luna-openai.json': 28, 'answers-luna-openrouter.json': 28, 'answers-jev-openrouter-v1.json': 23 }

describe('SRS-34 AC-26 the check edits of S-6', () => {
  for (const { file, model, route } of ANSWERS) {
    it(`SRS-34 AC-26: ${model} on ${route} takes ${WANT[file]} of 50, all right by the agent's labels`, () => {
      const got = score(readJson('edits.json'), readJson(file), (answers, rows) => decisionOf(answers, rows, EDIT_LIMITS[model]))
      expect(got).toMatchObject({ total: 50, taken: WANT[file], right: WANT[file], wrong: [] })
    })
  }
})
