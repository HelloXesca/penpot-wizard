// @covers SRS-16 AC-1, SRS-16 AC-2
// Every request and answer fixture here is an ASSUMED shape (spike S-1 not run). No real network call:
// each test passes fetchImpl, and the global fetch is stubbed to throw.
// Not here: "a run keeps its judge when the setting changes" (SRS-16 AC-2, FR-2.3) is tested with the cascade (P3).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {
  DECISION_ENDPOINTS, ASSET_KEY_RE, DecisionError, decide, judgeRoute, newAssetKey, normalizeAnswers, buildRequest, limitKind,
} from '../decisionClient'
import { firstLookQuestions } from '../judgeFirstLook'
import { breakerQuestions, confirmScreenQuestions } from '../judgeCascade'
import { QUESTION_SET } from '../../assets/judgeQuestions'
import { JUDGE_MODELS } from '../../assets/judgeQuestions'

vi.mock('../../stores/settingsStore', () => ({
  $primaryProvider: { get: () => 'openai' },
  $openaiApiKey: { get: () => 'sk-oa-STORE' },
  $openrouterApiKey: { get: () => '' },
  $isValidatedOpenai: { get: () => true },
  $isValidatedOpenrouter: { get: () => false },
}))

beforeEach(() => vi.stubGlobal('fetch', () => { throw new Error('real fetch called') }))
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks() })

const MODELS = { jev: { openrouter: 'typesafe/jev-1.14' }, luna: { openrouter: 'openai/gpt-6-luna-decisions', openai: 'gpt-6-luna' } }
const KEY = 'sk-or-test-SECRET-0123456789'
const PICTURE = { base64: 'iVBORw0KGgo=', format: 'png' }
const CONTEXT = 'Medium: website. Category: bakery. Intended mood: warm. Judge only the visual design.'
const QUESTIONS = {
  focal: { type: 'noul', instructions: 'Is there one clear focal point?', criteria: { true: 'One element leads.', false: 'Several compete.' } },
  hidden: { type: 'noul', instructions: 'Is any content hidden by overlap?' },
  first: { type: 'choice', instructions: 'Which element does the eye land on first?', criteria: { headline: 'The main title', image: null, other: null } },
  clutter: { type: 'score', instructions: 'How cluttered does it feel?', criteria: ['Sparse', 'Clean', 'Busy', 'Overloaded'] },
}
const fakeFetch = (reply) => {
  const calls = []
  const f = async (url, init) => { calls.push({ url, init, body: JSON.parse(init.body) }); return typeof reply === 'function' ? reply(url, init) : reply.clone() }
  f.calls = calls
  return f
}
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } })
const ask = (over = {}) => decide({ judge: 'luna', route: 'openrouter', picture: PICTURE, context: CONTEXT, questions: QUESTIONS, apiKey: KEY, models: MODELS, ...over })

const OR_REPLY = { id: 'gen-abc123', model: 'openai/gpt-6-luna-decisions',
  answers: {
    focal: { type: 'noul', noul: 0.91 },
    hidden: { type: 'noul', noul: 0.04 },
    first: { type: 'choice', choice: 'headline', confidence: 0.86, probabilities: { headline: 0.86, image: 0.1, other: 0.04 } },
    clutter: { type: 'score', score: 1.3, confidence: 0.82, probabilities: [0.05, 0.65, 0.25, 0.05], legend: ['Sparse', 'Clean', 'Busy', 'Overloaded'] },
  },
  usage: { prompt_tokens: 1840, completion_tokens: 12, total_tokens: 1852, cost: 0.000184 } }
const OA_REPLY = { id: 'dec_01', object: 'decision', model: 'gpt-6-luna',
  answers: [
    { name: 'focal', type: 'predicate', probability: 0.91 },
    { name: 'hidden', type: 'predicate', probability: 0.04 },
    { name: 'first', type: 'choice', value: 'headline', confidence: 0.86, probabilities: [{ value: 'headline', probability: 0.86 }, { value: 'image', probability: 0.1 }, { value: 'other', probability: 0.04 }] },
    { name: 'clutter', type: 'score', score: 1.3, confidence: 0.82 },
  ],
  usage: { input_tokens: 1840, output_tokens: 12, total_tokens: 1852 } }
const EXPECTED = {
  focal: { type: 'noul', p: 0.91 }, hidden: { type: 'noul', p: 0.04 },
  first: { type: 'choice', value: 'headline', confidence: 0.86, probabilities: { headline: 0.86, image: 0.1, other: 0.04 } },
  clutter: { type: 'score', score: 1.3, confidence: 0.82 },
}

it('SRS-16 AC-1 the models table is the one this client was written for (P1 contract)', () => {
  expect(JUDGE_MODELS).toEqual(MODELS)
})

describe('SRS-16 AC-1 request bodies (FR-1.1, FR-1.2, FR-1.5)', () => {
  it('SRS-16 AC-1 openrouter, luna', async () => {
    const f = fakeFetch(json(OR_REPLY))
    await ask({ fetchImpl: f })
    expect(f.calls.length).toBe(1)
    const { url, init, body } = f.calls[0]
    expect(url).toBe('https://openrouter.ai/api/alpha/decisions')
    expect(init.method).toBe('POST')
    expect(Object.keys(body).sort()).toEqual(['assets', 'model', 'questions', 'state'])
    expect(body.model).toBe('openai/gpt-6-luna-decisions')
    const key = body.state[1]
    expect(body.state).toEqual([CONTEXT, key])
    expect(key).toMatch(ASSET_KEY_RE)
    expect(body.assets).toEqual({ [key]: { type: 'image', format: 'png', data_base64: 'iVBORw0KGgo=' } })
    expect(body.questions).toEqual(QUESTIONS)
  })

  it('SRS-16 AC-1 openrouter, jev differs only in the model', async () => {
    const f = fakeFetch(json(OR_REPLY))
    await ask({ judge: 'jev', fetchImpl: f })
    const { body } = f.calls[0]
    expect(body.model).toBe('typesafe/jev-1.14')
    expect(Object.keys(body).sort()).toEqual(['assets', 'model', 'questions', 'state'])
    expect(body.questions).toEqual(QUESTIONS)
  })

  it('SRS-16 AC-1 extra authoring fields are not sent', async () => {
    const f = fakeFetch(json(OR_REPLY))
    const questions = { ...QUESTIONS, hidden: { ...QUESTIONS.hidden, twin: 'x', rewordings: [] } }
    await ask({ fetchImpl: f, questions })
    expect(f.calls[0].body.questions.hidden).toEqual({ type: 'noul', instructions: 'Is any content hidden by overlap?' })
  })

  it('SRS-16 AC-1 openai body is translated', async () => {
    const f = fakeFetch(json(OA_REPLY))
    await ask({ route: 'openai', fetchImpl: f })
    const { url, body } = f.calls[0]
    expect(url).toBe('https://api.openai.com/v1/decisions')
    expect(Object.keys(body).sort()).toEqual(['input', 'model', 'questions'])
    expect(body.model).toBe('gpt-6-luna')
    expect(body.input).toEqual([{ role: 'user', content: [{ type: 'input_text', text: CONTEXT }, { type: 'input_image', image_url: 'data:image/png;base64,iVBORw0KGgo=' }] }])
    expect(body.questions.map((q) => q.name)).toEqual(['focal', 'hidden', 'first', 'clutter'])
    expect(body.questions[0]).toEqual({ type: 'predicate', name: 'focal', instructions: 'Is there one clear focal point? Answer yes when: One element leads. Answer no when: Several compete.' })
    expect(body.questions[1]).toEqual({ type: 'predicate', name: 'hidden', instructions: 'Is any content hidden by overlap?' })
    expect(body.questions[1]).not.toHaveProperty('criteria')
    expect(body.questions[2].choices).toEqual([{ value: 'headline', description: 'The main title' }, { value: 'image' }, { value: 'other' }])
    expect(body.questions[3].levels).toEqual([
      { label: '0', description: 'Sparse' }, { label: '1', description: 'Clean' }, { label: '2', description: 'Busy' }, { label: '3', description: 'Overloaded' },
    ])
  })

  it('SRS-16 AC-1 headers are exactly Authorization and Content-Type; the key stays out of body and url', async () => {
    const f = fakeFetch(json(OR_REPLY))
    await ask({ fetchImpl: f })
    const { url, init } = f.calls[0]
    expect(init.headers).toEqual({ Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' })
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(init.body).not.toContain(KEY)
    expect(url).not.toContain(KEY)
  })

  it('SRS-16 AC-1 asset keys are random hex and never collide with the context', async () => {
    const f = fakeFetch(json(OR_REPLY))
    for (let i = 0; i < 20; i++) await ask({ fetchImpl: f })
    const keys = f.calls.map((c) => c.body.state[1])
    keys.forEach((k) => expect(k).toMatch(/^img-[0-9a-f]{8}$/))
    expect(new Set(keys).size).toBeGreaterThan(1)
    expect(newAssetKey((a) => { a.set([0, 1, 254, 255]); return a })).toBe('img-0001feff')
    const bytes = [[0xab, 0xcd, 0xef, 0x01], [0x12, 0x34, 0x56, 0x78]]
    vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation((a) => { a.set(bytes.shift()); return a })
    const g = fakeFetch(json(OR_REPLY))
    await ask({ fetchImpl: g, context: CONTEXT + ' img-abcdef01' })
    expect(g.calls[0].body.state[1]).toBe('img-12345678')
  })

  it('SRS-16 AC-1 picture forms', async () => {
    const f = fakeFetch(json(OR_REPLY))
    await ask({ fetchImpl: f, picture: { base64: 'XXXX', mediaType: 'image/png' } })
    expect(Object.values(f.calls[0].body.assets)[0]).toEqual({ type: 'image', format: 'png', data_base64: 'XXXX' })
    await ask({ fetchImpl: f, picture: { base64: 'data:image/png;base64,XXXX' } })
    expect(Object.values(f.calls[1].body.assets)[0].data_base64).toBe('XXXX')
    await ask({ fetchImpl: f, picture: { base64: 'XXXX', format: 'jpeg' } })
    expect(Object.values(f.calls[2].body.assets)[0].format).toBe('jpeg')
    await ask({ fetchImpl: f, picture: { base64: 'data:image/jpeg;base64,XXXX' } })
    expect(Object.values(f.calls[3].body.assets)[0]).toMatchObject({ format: 'jpeg', data_base64: 'XXXX' })
    const g = fakeFetch(json(OA_REPLY))
    await ask({ route: 'openai', fetchImpl: g, picture: { base64: 'XXXX', format: 'jpeg' } })
    expect(g.calls[0].body.input[0].content[1].image_url).toBe('data:image/jpeg;base64,XXXX')
  })
})

describe('SRS-16 AC-1 answers (FR-1.3)', () => {
  it('SRS-16 AC-1 openrouter answers, both judges', async () => {
    for (const judge of ['luna', 'jev']) {
      const r = await ask({ judge, fetchImpl: fakeFetch(json(OR_REPLY)) })
      expect(r.answers).toEqual(EXPECTED)
    }
  })

  it('SRS-16 AC-1 openai answers come out in the same format', async () => {
    const r = await ask({ route: 'openai', fetchImpl: fakeFetch(json(OA_REPLY)) })
    expect(r.answers).toEqual(EXPECTED)
  })

  it('SRS-16 AC-1 a missing answer is null; the order is the asked one', async () => {
    const reply = { ...OR_REPLY, answers: { ...OR_REPLY.answers } }
    delete reply.clutter
    delete reply.answers.clutter
    const r = await ask({ fetchImpl: fakeFetch(json(reply)) })
    expect(r.answers.clutter).toBeNull()
    expect(r.answers.focal).toEqual(EXPECTED.focal)
    expect(Object.keys(r.answers)).toEqual(['focal', 'hidden', 'first', 'clutter'])
  })

  const noul = QUESTIONS.focal
  const choice = QUESTIONS.first
  const score = QUESTIONS.clutter
  const badCases = [
    ...[{ type: 'score', score: 1, confidence: 1 }, { type: 'noul', noul: '0.9' }, { noul: 1.2 }, { noul: -0.1 }, { noul: NaN },
      { noul: true }, { answer: true }, { type: 'noul' }, null, 'yes'].map((a) => [noul, a]),
    ...[{ type: 'noul', noul: 0.9 }, { choice: 'logo', confidence: 0.9 }, { choice: 'constructor', confidence: 0.9 }, { choice: 3, confidence: 0.9 }]
      .map((a) => [choice, a]),
    ...[{ score: 3.5, confidence: 0.9 }, { score: -1, confidence: 0.9 }, { score: 2 }, { score: 2, confidence: '0.9' }, { score: Infinity, confidence: 0.9 }]
      .map((a) => [score, a]),
  ]
  it.each(badCases)('SRS-16 AC-1 a mistyped answer is null (%#)', (q, a) => {
    const { answers, matched } = normalizeAnswers({ q: a }, { q })
    expect(matched).toBe(1)
    expect(answers.q).toBeNull()
  })

  it('SRS-16 AC-1 a choice with a valid option and a bad confidence keeps the value with confidence null', () => {
    for (const a of [{ choice: 'headline' }, { choice: 'headline', confidence: 1.4 }]) {
      expect(normalizeAnswers({ q: a }, { q: QUESTIONS.first }).answers.q).toEqual({ type: 'choice', value: 'headline', confidence: null, probabilities: {} })
    }
  })

  it('SRS-16 AC-1 aliases and edges are accepted', () => {
    const n = (a) => normalizeAnswers({ q: a }, { q: QUESTIONS.hidden }).answers.q
    for (const a of [{ probability: 0.7 }, { p: 0.7 }, { answer: 0.7 }, 0.7, { type: 'predicate', probability: 0.7 }]) expect(n(a)).toEqual({ type: 'noul', p: 0.7 })
    expect(n({ type: 'predicate', probability: 0 })).toEqual({ type: 'noul', p: 0 })
    expect(n({ noul: 1 })).toEqual({ type: 'noul', p: 1 })
    const c = normalizeAnswers({ q: { value: 'image', confidence: 0.8 } }, { q: QUESTIONS.first }).answers.q
    expect(c).toEqual({ type: 'choice', value: 'image', confidence: 0.8, probabilities: {} })
    const s = (a) => normalizeAnswers({ q: a }, { q: QUESTIONS.clutter }).answers.q
    expect(s({ type: 'refusal' })).toBeNull() // SRS-24 FR-4.4: a refused question has no answer
    expect(s({ value: 3, confidence: 1 })).toEqual({ type: 'score', score: 3, confidence: 1 })
    expect(s({ score: 0, confidence: 0 })).toEqual({ type: 'score', score: 0, confidence: 0 })
  })

  it('SRS-16 AC-1 the first duplicate in the probabilities array wins', () => {
    const a = normalizeAnswers({ q: { choice: 'image', confidence: 0.9, probabilities: [{ value: 'image', probability: 0.9 }, { value: 'image', probability: 0.1 }] } }, { q: QUESTIONS.first }).answers.q
    expect(a.probabilities).toEqual({ image: 0.9 })
  })

  it('SRS-16 AC-1 the first present alias decides', () => {
    expect(normalizeAnswers({ q: { noul: 'x', probability: 0.9 } }, { q: QUESTIONS.hidden }).answers.q).toBeNull()
  })

  it('SRS-16 AC-1 probabilities keep only options with values in range; the array form converts', () => {
    const q = { q: QUESTIONS.first }
    const a1 = normalizeAnswers({ q: { choice: 'image', confidence: 0.9, probabilities: { image: 0.9, logo: 0.1, other: 1.5, headline: 'x' } } }, q).answers.q
    expect(a1.probabilities).toEqual({ image: 0.9 })
    const a2 = normalizeAnswers({ q: { choice: 'image', confidence: 0.9, probabilities: [{ value: 'image', probability: 0.9 }, { value: 'logo', probability: 0.1 }] } }, q).answers.q
    expect(a2.probabilities).toEqual({ image: 0.9 })
  })

  it('SRS-16 AC-1 names not asked are dropped; the first duplicate wins', () => {
    const qs = { a: QUESTIONS.hidden }
    expect(normalizeAnswers({ a: { noul: 0.5 }, zzz: { noul: 0.1 } }, qs)).toEqual({ answers: { a: { type: 'noul', p: 0.5 } }, matched: 1 })
    const r = normalizeAnswers([{ name: 'a', noul: 0.2 }, { name: 'a', noul: 0.9 }, { name: 'zzz', noul: 0.1 }, { noul: 0.3 }], qs)
    expect(r.answers).toEqual({ a: { type: 'noul', p: 0.2 } })
  })

  it('SRS-16 AC-1 answers may sit under data', async () => {
    const r = await ask({ fetchImpl: fakeFetch(json({ data: { answers: OR_REPLY.answers } })) })
    expect(r.answers).toEqual(EXPECTED)
  })
})

describe('SRS-16 AC-1 usage and ms (FR-1.6)', () => {
  it('SRS-16 AC-1 openrouter usage', async () => {
    const r = await ask({ fetchImpl: fakeFetch(json(OR_REPLY)) })
    expect(r.usage).toEqual({ inputTokens: 1840, outputTokens: 12, totalTokens: 1852, cost: 0.000184, generationId: 'gen-abc123', model: 'openai/gpt-6-luna-decisions', route: 'openrouter' })
  })

  it('SRS-16 AC-1 openai usage has no cost, even if one shows up', async () => {
    const r = await ask({ route: 'openai', fetchImpl: fakeFetch(json(OA_REPLY)) })
    expect(r.usage).toEqual({ inputTokens: 1840, outputTokens: 12, totalTokens: 1852, cost: null, generationId: 'dec_01', model: 'gpt-6-luna', route: 'openai' })
    const r2 = await ask({ route: 'openai', fetchImpl: fakeFetch(json({ ...OA_REPLY, usage: { ...OA_REPLY.usage, cost: 0.5 } })) })
    expect(r2.usage.cost).toBeNull()
  })

  it('SRS-16 AC-1 odd usage never fails the request', async () => {
    const run = (usage) => ask({ fetchImpl: fakeFetch(json({ answers: OR_REPLY.answers, usage })) }).then((r) => r.usage)
    const none = await ask({ fetchImpl: fakeFetch(json({ answers: OR_REPLY.answers })) })
    expect(none.usage).toMatchObject({ inputTokens: null, outputTokens: null, totalTokens: null, cost: null, generationId: null })
    expect((await run({ prompt_tokens: 10, completion_tokens: 2 })).totalTokens).toBe(12)
    for (const cost of ['0.1', -1, NaN]) expect((await run({ cost })).cost).toBeNull()
    expect((await run({ cost: 0 })).cost).toBe(0)
  })

  it('SRS-16 AC-1 ms is the rounded elapsed time', async () => {
    const times = [100, 350.4]
    const r = await ask({ fetchImpl: fakeFetch(json(OR_REPLY)), now: () => times.shift() })
    expect(r.ms).toBe(250)
  })
})

describe('SRS-16 AC-1 box and bad input throw before any request (FR-1.4)', () => {
  const combos = [['luna', 'openrouter'], ['luna', 'openai'], ['jev', 'openrouter']]
  it.each(combos)('SRS-16 AC-1 a box question is refused (%s, %s)', async (judge, route) => {
    const f = fakeFetch(json(OR_REPLY))
    const e = await ask({ judge, route, fetchImpl: f, questions: { ...QUESTIONS, cta_box: { type: 'box', instructions: 'The main button' } } }).catch((x) => x)
    expect(e).toBeInstanceOf(DecisionError)
    expect(e.kind).toBe('config')
    expect(e.message).toMatch(/box/i)
    expect(f.calls.length).toBe(0)
  })

  const q1 = (over) => ({ ...QUESTIONS, x: over })
  const cases = [
    ['unknown judge', { judge: 'both' }],
    ['jev on openai', { judge: 'jev', route: 'openai' }],
    ['unknown route', { route: 'typesafe' }],
    ['alias slug', { models: { ...MODELS, jev: { openrouter: '~typesafe/jev-latest' }, luna: { openrouter: '~typesafe/jev-latest' } } }],
    ['-latest slug', { models: { ...MODELS, luna: { openrouter: 'openai/gpt-6-luna-latest' } } }],
    ['no questions', { questions: {} }],
    ['unknown type', { questions: q1({ type: 'wat', instructions: 'x' }) }],
    ['one option', { questions: q1({ type: 'choice', instructions: 'x', criteria: { a: null } }) }],
    ['one level', { questions: q1({ type: 'score', instructions: 'x', criteria: ['a'] }) }],
    ['eleven levels', { questions: q1({ type: 'score', instructions: 'x', criteria: Array.from({ length: 11 }, (_, i) => 'l' + i) }) }],
    ['no instructions', { questions: q1({ type: 'noul', instructions: '' }) }],
    ['no base64', { picture: { format: 'png' } }],
    ['gif', { picture: { base64: 'x', format: 'gif' } }],
    ['other mediaType', { picture: { base64: 'x', mediaType: 'image/webp' } }],
    ['data URL without a comma', { picture: { base64: 'data:image/png;base64' } }],
    ['data URL with no data', { picture: { base64: 'data:image/png;base64,' } }],
    ['data URL of another type', { picture: { base64: 'data:image/gif;base64,XX' } }],
    ['blank key', { apiKey: '  ' }],
    ['context not a string', { context: null }],
  ]
  it.each(cases)('SRS-16 AC-1 %s is a config error with no request', async (_n, over) => {
    const f = fakeFetch(json(OR_REPLY))
    const e = await ask({ fetchImpl: f, ...over }).catch((x) => x)
    expect(e).toBeInstanceOf(DecisionError)
    expect(e.kind).toBe('config')
    expect(f.calls.length).toBe(0)
  })
})

describe('SRS-16 AC-1 failures (FR-4.3)', () => {
  const expectFail = async (over, kind, extra = {}) => {
    const f = over.fetchImpl
    const e = await ask(over).catch((x) => x)
    expect(e).toBeInstanceOf(DecisionError)
    expect(e.kind).toBe(kind)
    expect(e).toMatchObject({ judge: 'luna', route: 'openrouter', ...extra })
    if (f.calls) expect(f.calls.length).toBe(1)
    expect(JSON.stringify({ m: e.message, d: e.detail, s: e.stack })).not.toContain(KEY)
    return e
  }

  it.each([400, 401, 402, 429, 500, 503])('SRS-16 AC-1 HTTP %i is an http error', async (status) => {
    await expectFail({ fetchImpl: fakeFetch(json({ error: { message: 'No such model' } }, status)) }, 'http', { status, detail: 'No such model' })
  })

  it('SRS-16 AC-1 the key is redacted from detail, which is cut to 200 characters', async () => {
    const e1 = await expectFail({ fetchImpl: fakeFetch(json({ error: { message: 'Invalid key ' + KEY } }, 401)) }, 'http', { status: 401 })
    expect(e1.detail).toBe('Invalid key [key]')
    const e2 = await expectFail({ fetchImpl: fakeFetch(json({ error: 'try sk-other-ABCDEFGH1234 instead' }, 401)) }, 'http')
    expect(e2.detail).toBe('try [key] instead')
    const e3 = await expectFail({ fetchImpl: fakeFetch(new Response('x'.repeat(600), { status: 500 })) }, 'http')
    expect(e3.detail.length).toBeLessThanOrEqual(200)
  })

  it.each([
    ['html', new Response('<html>Bad gateway</html>', { status: 200 })],
    ['empty object', json({})],
    ['answers not an object', json({ answers: 'x' })],
    ['no asked name answered', json({ answers: {} })],
    ['200 with an error', json({ error: { message: 'x' } })],
  ])('SRS-16 AC-1 a 200 with %s is a parse error', async (_n, res) => {
    await expectFail({ fetchImpl: fakeFetch(res) }, 'parse')
  })

  it('SRS-16 AC-1 a rejected fetch is an http error with no status', async () => {
    await expectFail({ fetchImpl: fakeFetch(() => { throw new TypeError('Failed to fetch') }) }, 'http', { status: null })
  })

  it('SRS-16 AC-1 timeout holds at 10 s, even for a fetch that ignores the signal', async () => {
    vi.useFakeTimers()
    let init
    const fetchImpl = (u, i) => { init = i; return new Promise(() => {}) }
    let done = false
    const caught = ask({ fetchImpl }).catch((e) => { done = true; return e })
    await vi.advanceTimersByTimeAsync(9999)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    const e = await caught
    expect(e).toMatchObject({ kind: 'timeout', judge: 'luna', route: 'openrouter' })
    expect(init.signal.aborted).toBe(true)
  })

  it('SRS-16 AC-1 an AbortError caused by our timeout is a timeout, and timeoutMs is honoured', async () => {
    vi.useFakeTimers()
    const fetchImpl = (u, i) => new Promise((_, reject) => i.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))))
    const caught = ask({ fetchImpl, timeoutMs: 50 }).catch((e) => e)
    await vi.advanceTimersByTimeAsync(50)
    expect((await caught).kind).toBe('timeout')
  })

  it('SRS-16 AC-1 the limit covers reading the body', async () => {
    vi.useFakeTimers()
    const fetchImpl = async () => ({ ok: true, status: 200, text: () => new Promise(() => {}) })
    const caught = ask({ fetchImpl }).catch((e) => e)
    await vi.advanceTimersByTimeAsync(10000)
    expect((await caught).kind).toBe('timeout')
  })

  it('SRS-16 AC-1 abort before the call makes no request; abort during the call is aborted, not timeout', async () => {
    const before = new AbortController()
    before.abort()
    const f = fakeFetch(json(OR_REPLY))
    const e = await ask({ fetchImpl: f, signal: before.signal }).catch((x) => x)
    expect(e.kind).toBe('aborted')
    expect(f.calls.length).toBe(0)

    const during = new AbortController()
    let init
    const fetchImpl = (u, i) => { init = i; return new Promise(() => {}) }
    const p = ask({ fetchImpl, signal: during.signal }).catch((x) => x)
    await new Promise((r) => setTimeout(r, 0))
    during.abort()
    expect((await p).kind).toBe('aborted')
    expect(init.signal.aborted).toBe(true)
  })

  it('SRS-16 AC-1 an abort while the key is read is not lost, and no request is sent', async () => {
    const ac = new AbortController()
    const f = fakeFetch(json(OA_REPLY))
    const p = decide({ judge: 'luna', route: 'openai', picture: PICTURE, context: CONTEXT, questions: QUESTIONS, models: MODELS, fetchImpl: f, signal: ac.signal }).catch((x) => x)
    ac.abort()
    expect((await p).kind).toBe('aborted')
    expect(f.calls.length).toBe(0)
  })

  it('SRS-16 AC-1 the timer is cleared after an HTTP error too', async () => {
    vi.useFakeTimers()
    const e = await ask({ fetchImpl: fakeFetch(json({ error: 'x' }, 500)) }).catch((x) => x)
    expect(e.kind).toBe('http')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('SRS-16 AC-1 after success the listener is removed and no timer is left', async () => {
    vi.useFakeTimers()
    const ac = new AbortController()
    const spy = vi.spyOn(ac.signal, 'removeEventListener')
    const r = await ask({ fetchImpl: fakeFetch(json(OR_REPLY)), signal: ac.signal })
    expect(r.answers).toEqual(EXPECTED)
    expect(spy).toHaveBeenCalledWith('abort', expect.any(Function))
    expect(vi.getTimerCount()).toBe(0)
    ac.abort()
  })
})

describe('SRS-20 AC-11 FR-10.3 route and key state (FR-2.2, FR-2.4)', () => {
  const OR = { valid: ['sk-or', true], entered: ['sk-or', false], empty: ['', false] }
  const OA = { valid: ['sk-oa', true], invalid: ['sk-oa', false] }
  const oracle = (judge, primary, or, oa) => {
    if (!primary) return { available: false, route: null, reason: 'no-primary-provider', needs: null, message: 'Choose a provider first' }
    if (judge === 'jev' && primary === 'openai') return { available: false, route: null, reason: 'no-route', needs: 'openrouter', message: 'Needs OpenRouter as your provider' }
    const route = primary
    const ok = route === 'openrouter' ? or[1] && or[0] !== '' : oa[1] && oa[0] !== ''
    if (ok) return { available: true, route, reason: null, needs: null, message: '' }
    return { available: false, route, reason: 'no-valid-key', needs: route, message: route === 'openrouter' ? 'Needs an OpenRouter key' : 'Needs an OpenAI key' }
  }
  const rows = []
  for (const judge of ['jev', 'luna']) for (const primary of ['', 'openrouter', 'openai']) for (const [on, or] of Object.entries(OR)) for (const [an, oa] of Object.entries(OA)) {
    rows.push({ name: `${judge}/${primary || 'none'}/or:${on}/oa:${an}`, judge, primary, or, oa })
  }
  const settingsOf = (r) => ({ primaryProvider: r.primary, keys: { openrouter: r.or[0], openai: r.oa[0] }, valid: { openrouter: r.or[1], openai: r.oa[1] } })

  it('SRS-20 AC-11 FR-10.3 the full table matches the oracle (36 rows)', () => {
    expect(rows.length).toBe(36)
    for (const r of rows) expect(judgeRoute({ judge: r.judge, ...settingsOf(r), models: MODELS }), r.name).toEqual(oracle(r.judge, r.primary, r.or, r.oa))
  })

  it('SRS-20 AC-11 FR-10.3 spot checks', () => {
    const k = { openrouter: 'sk-or', openai: 'sk-oa' }
    // Jev with OpenAI is unavailable even with a valid OpenRouter key
    expect(judgeRoute({ judge: 'jev', primaryProvider: 'openai', keys: k, valid: { openrouter: true, openai: false } }))
      .toMatchObject({ available: false, reason: 'no-route', message: 'Needs OpenRouter as your provider' })
    // Luna on OpenAI never looks at the OpenRouter key
    expect(judgeRoute({ judge: 'luna', primaryProvider: 'openai', keys: { openai: 'sk-oa' }, valid: { openai: true, openrouter: false } }))
      .toMatchObject({ available: true, route: 'openai' })
    // Jev on OpenRouter needs the OpenRouter key
    expect(judgeRoute({ judge: 'jev', primaryProvider: 'openrouter', keys: k, valid: { openrouter: true } }))
      .toMatchObject({ available: true, route: 'openrouter' })
    expect(judgeRoute({ judge: 'jev', primaryProvider: 'openrouter', keys: k, valid: { openrouter: false } })).toMatchObject({ available: false, message: 'Needs an OpenRouter key' })
    expect(judgeRoute({ judge: 'luna', primaryProvider: 'openai', keys: k, valid: { openai: false, openrouter: true } })).toMatchObject({ available: false, route: 'openai', message: 'Needs an OpenAI key' })
    expect(judgeRoute({ judge: 'luna', primaryProvider: 'openrouter', keys: k, valid: { openai: true, openrouter: false } })).toMatchObject({ available: false, needs: 'openrouter' })
    expect(judgeRoute({ judge: 'luna', primaryProvider: '', keys: k, valid: { openai: true, openrouter: true } }).reason).toBe('no-primary-provider')
    expect(judgeRoute({ judge: 'both', primaryProvider: 'openai', keys: k, valid: { openai: true } }).reason).toBe('unknown-judge')
    expect(judgeRoute({ judge: 'jev', primaryProvider: 'openai', keys: { openrouter: 'sk-or' }, valid: { openrouter: true } }).available).toBe(false)
  })

  it('SRS-16 AC-2 the result never holds a key', () => {
    for (const r of rows) expect(JSON.stringify(judgeRoute({ judge: r.judge, ...settingsOf(r), models: MODELS }))).not.toMatch(/sk-o[ar]/)
  })

  it('SRS-16 AC-2 the default key reads the settings', async () => {
    const f = fakeFetch(json(OA_REPLY))
    await decide({ judge: 'luna', route: 'openai', picture: PICTURE, context: CONTEXT, questions: QUESTIONS, models: MODELS, fetchImpl: f })
    expect(f.calls[0].init.headers.Authorization).toBe('Bearer sk-oa-STORE')
    const g = fakeFetch(json(OR_REPLY))
    const e = await decide({ judge: 'luna', route: 'openrouter', picture: PICTURE, context: CONTEXT, questions: QUESTIONS, models: MODELS, fetchImpl: g }).catch((x) => x)
    expect(e.kind).toBe('config')
    expect(g.calls.length).toBe(0)
  })
})

describe('SRS-16 AC-2 one judge, no fallback (FR-2.4, NFR-4)', () => {
  const states = [['', false], ['sk', true], ['sk', false]]
  const rows = []
  for (const judge of ['jev', 'luna']) for (const primary of ['', 'openrouter', 'openai']) for (const [ok, ov] of states) for (const [ak, av] of states) {
    rows.push({ judge, primaryProvider: primary, keys: { openrouter: ok, openai: ak }, valid: { openrouter: ov, openai: av } })
  }
  const runOnce = (row, fetchImpl) => {
    const r = judgeRoute({ ...row, models: MODELS })
    if (!r.available) return r
    return ask({ judge: row.judge, route: r.route, apiKey: row.keys[r.route], fetchImpl })
  }

  it('SRS-16 AC-2 an unavailable judge makes no request; an available one makes exactly one with its own slug', async () => {
    let unavailable = 0
    let available = 0
    for (const row of rows) {
      const f = fakeFetch(json(OR_REPLY))
      const r = judgeRoute({ ...row, models: MODELS })
      await runOnce(row, f)
      if (!r.available) { unavailable += 1; expect(f.calls.length).toBe(0); continue }
      available += 1
      expect(f.calls.length).toBe(1)
      expect(f.calls[0].body.model).toBe(MODELS[row.judge][r.route])
      expect(f.calls[0].url).toBe(DECISION_ENDPOINTS[r.route])
    }
    expect(unavailable).toBeGreaterThan(0)
    expect(available).toBeGreaterThan(0)
  })

  const failures = {
    'HTTP 500': () => json({ error: 'x' }, 500),
    'non-JSON': () => new Response('nope', { status: 200 }),
    network: () => { throw new TypeError('Failed to fetch') },
    timeout: () => new Promise(() => {}),
  }
  const pairs = [['jev', 'openrouter'], ['luna', 'openrouter'], ['luna', 'openai']]
  for (const [judge, route] of pairs) for (const [name, reply] of Object.entries(failures)) {
    it(`SRS-16 AC-2 after ${name} nothing goes to another judge or route (${judge}, ${route})`, async () => {
      const f = fakeFetch(reply)
      const e = await ask({ judge, route, fetchImpl: f, timeoutMs: 20 }).catch((x) => x)
      expect(e).toBeInstanceOf(DecisionError)
      expect(f.calls.length).toBe(1)
      expect(f.calls.every((c) => c.body.model === MODELS[judge][route])).toBe(true)
      expect(f.calls.every((c) => c.url === DECISION_ENDPOINTS[route])).toBe(true)
    })
  }

  it('SRS-16 AC-1 the client is the only file that names a Decisions endpoint (FR-1.1)', () => {
    const src = path.resolve(__dirname, '../..')
    const hits = []
    const walk = (dir) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        if (ent.name === '__tests__' || ent.name === 'node_modules') continue
        const p = path.join(dir, ent.name)
        if (ent.isDirectory()) walk(p)
        else if (/\.(js|jsx|ts|tsx|mjs)$/.test(ent.name)) {
          const t = fs.readFileSync(p, 'utf8')
          if (t.includes('/api/alpha/decisions') || t.includes('/v1/decisions')) hits.push(path.relative(src, p))
        }
      }
    }
    walk(src)
    expect(hits).toEqual([path.join('utils', 'decisionClient.js')])
    const own = fs.readFileSync(path.join(src, 'utils/decisionClient.js'), 'utf8')
    expect(own.split('\n').filter((l) => /^import\b/.test(l) && /from ['"]\.\.\/stores/.test(l))).toEqual([])
  })
})

describe('SRS-24 AC-31 the explanations reach the model on both routes (FR-9.12)', () => {
  const first = { ...breakerQuestions(), ...firstLookQuestions({ findingIds: QUESTION_SET.firstLook.findings.map((f) => f.id) }) }
  const again = confirmScreenQuestions([{ kind: 'breaker', id: 'overlap' }, { kind: 'finding', id: 'stray' }])
  const build = (route, questions) => buildRequest({ route, model: 'm', context: CONTEXT, picture: PICTURE, questions, assetKey: 'a1' }).body

  it('SRS-24 AC-31: OpenAI carries each yes/no explanation in the instruction and a description per option', () => {
    expect(Object.keys(first)).toHaveLength(53)
    for (const questions of [first, again]) {
      for (const q of build('openai', questions).questions) {
        const src = questions[q.name]
        if (src.type === 'noul') {
          expect(q.instructions, q.name).toContain(` Answer yes when: ${src.criteria.true}`)
          expect(q.instructions, q.name).toContain(` Answer no when: ${src.criteria.false}`)
        } else {
          expect(q.choices.map((c) => c.value), q.name).toEqual(Object.keys(src.criteria))
          expect(q.choices.every((c) => c.description), q.name).toBe(true)
        }
      }
    }
  })

  it('SRS-24 AC-31: OpenRouter carries criteria.true and criteria.false of every yes/no question', () => {
    for (const questions of [first, again]) {
      for (const [name, q] of Object.entries(build('openrouter', questions).questions)) {
        if (q.type !== 'noul') continue
        expect(typeof q.criteria.true, name).toBe('string')
        expect(typeof q.criteria.false, name).toBe('string')
      }
    }
  })

  it('SRS-24 AC-31: a request with all 53 passes the check of the client on both routes', async () => {
    for (const [route, reply] of [['openrouter', OR_REPLY], ['openai', OA_REPLY]]) {
      const f = fakeFetch(json({ ...reply, answers: route === 'openai' ? [{ name: 'blank', type: 'predicate', probability: 0.1 }] : { blank: { noul: 0.1 } } }))
      const r = await ask({ route, questions: first, fetchImpl: f })
      expect(r.answers.blank).toEqual({ type: 'noul', p: 0.1 })
      expect(f.calls).toHaveLength(1)
    }
  })

  it('SRS-24 NFR-2: the length of the questions of the first request is pinned', () => {
    // growth raises the cost of every run; update on purpose
    expect(JSON.stringify(build('openai', first).questions).length).toBe(17085)
  })

  it('SRS-24 FR-9.8: a refusal of a yes/no or a choice question reads as no answer and still counts as matched', () => {
    for (const q of [QUESTIONS.hidden, QUESTIONS.first]) {
      expect(normalizeAnswers({ q: { type: 'refusal' } }, { q })).toEqual({ answers: { q: null }, matched: 1 })
    }
  })
})

describe('SRS-24 R-17 the limit of the provider', () => {
  it('SRS-24 R-17: each limit is recognised by its words; another 429 is "rate"; another status is none', () => {
    const k = (text) => limitKind(429, text)
    expect(k('Rate limit reached on tokens per min (TPM): Limit 60000')).toBe('tokens-per-minute')
    expect(k('limit: TPM')).toBe('tokens-per-minute')
    expect(k('requests per minute exceeded')).toBe('requests-per-minute')
    expect(k('on requests per day (RPD): Limit 50')).toBe('requests-per-day')
    expect(k('You exceeded your current quota, please check your plan and billing details.')).toBe('quota')
    expect(k('slow down')).toBe('rate')
    expect(k(undefined)).toBe('rate')
    for (const status of [400, 500, undefined]) expect(limitKind(status, 'tokens per min')).toBeNull()
  })

  it('SRS-24 R-17: a refused request carries the kind of limit and no provider text in its message', async () => {
    const body = { error: { message: 'Rate limit reached for org-secret on tokens per min (TPM)' } }
    const err = await ask({ fetchImpl: fakeFetch(json(body, 429)) }).catch((e) => e)
    expect(err).toBeInstanceOf(DecisionError)
    expect(err).toMatchObject({ status: 429, limit: 'tokens-per-minute' })
    expect(err.message).toBe('Decision request failed (HTTP 429)')
  })
})

// what OpenRouter was seen to answer now and then for a harmless request; the words may be far into the body
const moderation = () => json({ error: { code: 400, message: 'Provider returned error. ' + 'x'.repeat(300) + ' This model requires moderation on OpenRouter.' } }, 400)
// one reply per call, in order; the last one is kept
const inTurn = (...replies) => {
  let n = 0
  return fakeFetch(() => replies[Math.min(n++, replies.length - 1)]())
}

describe('SRS-16 FR-4.3: the moderation refusal is repeated', () => {
  it('SRS-16 FR-4.3: a moderation refusal on OpenRouter is repeated once and the second answer is returned', async () => {
    const f = inTurn(moderation, () => json(OR_REPLY))
    const r = await ask({ fetchImpl: f })
    expect(r.answers).toEqual(EXPECTED)
    expect(r.tries).toBe(2)
    expect(f.calls.length).toBe(2)
    expect(f.calls[1].init.body).toBe(f.calls[0].init.body)
    expect((await ask({ fetchImpl: fakeFetch(json(OR_REPLY)) })).tries).toBe(1)
  })

  it('SRS-16 FR-4.3: two refusals can be followed by an answer', async () => {
    const f = inTurn(moderation, moderation, () => json(OR_REPLY))
    expect((await ask({ fetchImpl: f })).tries).toBe(3)
    expect(f.calls.length).toBe(3)
  })

  it('SRS-16 FR-4.3: three refusals fail with HTTP 400 after exactly three requests', async () => {
    const f = inTurn(moderation)
    const e = await ask({ fetchImpl: f }).catch((x) => x)
    expect(e).toBeInstanceOf(DecisionError)
    expect(e).toMatchObject({ kind: 'http', status: 400, tries: 3 })
    expect(f.calls.length).toBe(3)
  })

  it('SRS-16 FR-4.3: no other answer is repeated', async () => {
    const cases = [
      () => json({ error: { message: 'Invalid image data' } }, 400),
      () => json({ error: { message: 'No' } }, 401),
      () => json({ error: { message: 'This model requires moderation' } }, 429),
      () => json({ error: { message: 'Down' } }, 500),
      () => new Response('not json', { status: 200 }),
      () => { throw new TypeError('Failed to fetch') },
    ]
    for (const reply of cases) {
      const f = inTurn(reply)
      await ask({ fetchImpl: f }).catch((x) => x)
      expect(f.calls.length).toBe(1)
    }
    const oa = inTurn(moderation)
    await ask({ route: 'openai', fetchImpl: oa }).catch((x) => x)
    expect(oa.calls.length).toBe(1)
  })

  it('SRS-16 NFR-3: the repeats share the 10 s limit', async () => {
    vi.useFakeTimers()
    const f = fakeFetch(() => new Promise((resolve) => setTimeout(() => resolve(moderation()), 4000)))
    let error = null
    ask({ fetchImpl: f }).catch((x) => { error = x })
    await vi.advanceTimersByTimeAsync(9999)
    expect(error).toBeNull()
    await vi.advanceTimersByTimeAsync(1)
    expect(error).toMatchObject({ kind: 'timeout' })
    await vi.advanceTimersByTimeAsync(20000)
    expect(f.calls.length).toBe(3)
  })

  it('SRS-16 NFR-3: no repeat after Stop', async () => {
    const ac = new AbortController()
    const f = fakeFetch(() => { ac.abort(); return moderation() })
    const e = await ask({ fetchImpl: f, signal: ac.signal }).catch((x) => x)
    expect(e).toMatchObject({ kind: 'aborted' })
    expect(f.calls.length).toBe(1)
  })
})

describe('SRS-34 FR-11.12: a request without a picture', () => {
  const bare = (over = {}) => ask({ picture: undefined, ...over })

  it('SRS-34 AC-24: a request without a picture has no image part (OpenAI) and no assets (OpenRouter)', async () => {
    const oa = fakeFetch(json(OA_REPLY))
    await bare({ route: 'openai', fetchImpl: oa })
    expect(oa.calls[0].body.input[0].content).toEqual([{ type: 'input_text', text: CONTEXT }])
    const or = fakeFetch(json(OR_REPLY))
    await bare({ fetchImpl: or })
    expect(or.calls[0].body.state).toEqual([CONTEXT])
    expect(or.calls[0].body).not.toHaveProperty('assets')
  })

  it('SRS-34 AC-24: with a picture the body is unchanged', () => {
    const args = { model: 'm', context: CONTEXT, picture: PICTURE, questions: { hidden: QUESTIONS.hidden }, assetKey: 'img-0a1b2c3d' }
    expect(JSON.stringify(buildRequest({ route: 'openai', ...args }).body)).toBe(JSON.stringify({
      model: 'm',
      input: [{ role: 'user', content: [{ type: 'input_text', text: CONTEXT }, { type: 'input_image', image_url: 'data:image/png;base64,iVBORw0KGgo=' }] }],
      questions: [{ type: 'predicate', name: 'hidden', instructions: QUESTIONS.hidden.instructions }],
    }))
    expect(JSON.stringify(buildRequest({ route: 'openrouter', ...args }).body)).toBe(JSON.stringify({
      model: 'm',
      state: [CONTEXT, 'img-0a1b2c3d'],
      assets: { 'img-0a1b2c3d': { type: 'image', format: 'png', data_base64: 'iVBORw0KGgo=' } },
      questions: { hidden: { type: 'noul', instructions: QUESTIONS.hidden.instructions } },
    }))
  })

  it('SRS-34 AC-24: a picture that is given but empty is still refused', async () => {
    await expect(ask({ picture: {} })).rejects.toMatchObject({ kind: 'config' })
    await expect(ask({ picture: null })).rejects.toMatchObject({ kind: 'config' })
  })

  it('SRS-34 AC-24: mayRepeat false sends one request after a moderation refusal', async () => {
    const f = fakeFetch(() => moderation())
    await expect(bare({ fetchImpl: f, mayRepeat: () => false })).rejects.toMatchObject({ refusal: 'moderation', tries: 1 })
    expect(f.calls).toHaveLength(1)
  })

  it('SRS-34 FR-11.12: only decisionClient.js talks to a Decisions address', () => {
    const src = path.join(process.cwd(), 'src')
    const sources = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) return e.name === '__tests__' ? [] : sources(p)
      return /\.(js|jsx|ts|tsx)$/.test(e.name) ? [p] : []
    })
    const callers = sources(src).filter((f) => /\/decisions['"`]|DECISION_ENDPOINTS/.test(fs.readFileSync(f, 'utf8')))
    expect(callers.map((f) => path.relative(src, f))).toEqual(['utils/decisionClient.js'])
  })
})
