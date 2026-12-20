// @covers SRS-16 AC-10
// SRS-16 FR-11.1 to FR-11.6, NFR-6: what the Design judge group prints. Pure.
import { describe, it, expect } from 'vitest'
import { judgeRoute } from '../decisionClient'
import { JUDGE_OPTIONS, modelFamily, sameFamily, judgeGroupView } from '../judgeSettingsView'

const base = { suggest: true, judge: true, judgeModel: 'luna', reviewAfterTurn: false }

describe('SRS-16 AC-10 FR-11.6: model families', () => {
  it('SRS-16 AC-10 FR-11.6: an id with a slash has its maker before it; a bare id is OpenAI only on the OpenAI provider; empty is nothing', () => {
    expect(modelFamily('openrouter', 'OpenAI/gpt-6')).toBe('openai')
    expect(modelFamily('openrouter', 'typesafe/jev-1.14')).toBe('typesafe')
    expect(modelFamily('openai', 'gpt-6-luna')).toBe('openai')
    expect(modelFamily('openrouter', 'gpt-6-luna')).toBe('')
    expect(modelFamily('openai', '')).toBe('')
    expect(modelFamily('openai', undefined)).toBe('')
  })

  it('SRS-16 AC-10 FR-11.6: same family when any level model has the judge\'s family', () => {
    const levels = { ultra: 'anthropic/x', high: 'anthropic/x', medium: 'anthropic/x', low: 'anthropic/x' }
    expect(sameFamily({ judge: 'luna', primaryProvider: 'openrouter', levelModelIds: levels })).toBe(false)
    expect(sameFamily({ judge: 'luna', primaryProvider: 'openrouter', levelModelIds: { ...levels, low: 'openai/gpt-6' } })).toBe(true)
    expect(sameFamily({ judge: 'jev', primaryProvider: 'openai', levelModelIds: { low: 'gpt-6' } })).toBe(false)
    expect(sameFamily({ judge: 'luna', primaryProvider: 'openai', levelModelIds: { low: 'gpt-6' } })).toBe(true)
    expect(sameFamily({ judge: 'jev', primaryProvider: 'openrouter', levelModelIds: { low: 'typesafe/jev-1.14' } })).toBe(true)
    expect(sameFamily({ judge: 'luna', primaryProvider: 'openai', levelModelIds: { low: '' } })).toBe(false)
  })
})

describe('SRS-16 AC-10 FR-11.1 to FR-11.4: the group view for every combination of settings', () => {
  it('SRS-16 AC-10 FR-11.4: 64 combinations of suggest, judge, judge model, primary provider and valid keys', () => {
    let cases = 0
    for (const suggest of [true, false]) for (const judge of [true, false]) for (const judgeModel of ['luna', 'jev'])
      for (const primaryProvider of ['openai', 'openrouter']) for (const oa of [true, false]) for (const orv of [true, false]) {
        cases += 1
        const g = { ...base, suggest, judge, judgeModel }
        const keys = { openai: 'k', openrouter: 'k' }
        const valid = { openai: oa, openrouter: orv }
        const v = judgeGroupView({ g, primaryProvider, keys, valid, levelModelIds: {}, openrouterInUse: primaryProvider === 'openrouter' })
        const tag = JSON.stringify({ suggest, judge, judgeModel, primaryProvider, oa, orv })
        const route = (id) => judgeRoute({ judge: id, primaryProvider, keys, valid })
        expect(v.options.map((o) => o.id), tag).toEqual(['luna', 'jev'])
        for (const o of v.options) {
          const r = route(o.id)
          expect(o.disabled, tag).toBe(!r.available) // only a missing key disables an option (R-3)
          expect(o.reason, tag).toBe(r.available ? '' : r.message)
          expect(o.checked, tag).toBe(o.id === judgeModel)
        }
        const chosen = route(judgeModel)
        expect(v.notice !== '', tag).toBe(suggest && judge && !chosen.available)
        if (v.notice) expect(v.notice, tag).toMatch(/^(Luna|Jev) is not available: it needs (an (OpenAI|OpenRouter) key|OpenRouter as your provider)\. The judge does not run until the key is valid\.$/)
        const jevNeedsKey = !route('jev').available
        expect(v.showKeyField, tag).toBe(suggest && judge && primaryProvider !== 'openrouter')
        expect(v.keyNeeded, tag).toBe(jevNeedsKey)
        expect(v.keyHint !== '', tag).toBe(jevNeedsKey && suggest && judge && primaryProvider === 'openrouter')
        expect(v.masterDisabled, tag).toBe(!suggest)
        expect(v.subDisabled, tag).toBe(!suggest || !judge)
        expect(v.masterHelp, tag).toContain(`with ${JUDGE_OPTIONS.find((o) => o.id === judgeModel).short};`)
      }
    expect(cases).toBe(64)
  })

  it('SRS-16 AC-10 FR-11.2, NFR-6: the master help names the model, who bills it and where the picture goes', () => {
    const view = (g, p = 'openai') => judgeGroupView({ g: { ...base, ...g }, primaryProvider: p, keys: { openai: 'k', openrouter: 'k' }, valid: { openai: true, openrouter: true }, levelModelIds: {}, openrouterInUse: false })
    expect(view({}).masterHelp).toBe('Sends a picture of the design to a decision model, which answers questions the measurements cannot. Under $0.002 per run with Luna; billed by OpenAI. With Jev the picture goes to TypeSafe through OpenRouter.')
    expect(view({ judgeModel: 'jev' }, 'openrouter').masterHelp).toContain('with Jev; billed by OpenRouter.')
    expect(view({ judgeModel: 'jev' }).masterHelp).toContain('with Jev; billed by your provider.') // SRS-20 FR-10.3: no route on OpenAI
    expect(view({}, 'openrouter').masterHelp).toContain('with Luna; billed by OpenRouter.')
    expect(view({}, '').masterHelp).toContain('billed by your provider.')
  })

  it('SRS-16 AC-10 FR-11.3, FR-11.5: the option lines and the two help texts', () => {
    const v = judgeGroupView({ g: base, primaryProvider: 'openrouter', keys: {}, valid: {}, levelModelIds: {}, openrouterInUse: true })
    expect(v.options[0].line).toBe('Image input is production-ready. Through OpenRouter.')
    expect(v.options[1].line).toBe('Cheaper. Image input is experimental at TypeSafe. Through OpenRouter.')
    expect(v.reviewHelp).toBe('Does nothing until "Review after each turn" is on.')
    expect(judgeGroupView({ g: { ...base, reviewAfterTurn: true }, primaryProvider: 'openai', keys: {}, valid: {}, openrouterInUse: false }).reviewHelp)
      .toBe('Judges one screen the agent changed, in the review after each turn.')
    expect(v.unsureHelp).toBe('Adds up to 3 judgements the judge was not sure about, marked Unsure.')
  })
})
