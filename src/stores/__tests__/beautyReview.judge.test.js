// @covers SRS-16 AC-5, SRS-16 AC-9
// SRS-16 FR-5.3, FR-5.5, FR-9.1, FR-11.2, NFR-1, R-2, R-13, R-14, R-18: channel B, the judgements of the review round.
// Every request goes to a fake decide; fetch is stubbed to throw and never called.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

// SRS-20 FR-7: these tests are not about pictures; the picture path would load lookAtTool and leave timers behind
vi.mock('@/utils/guardrailPicture', async (orig) => ({ ...(await orig()), guardrailPictureFor: async () => ({}) }))
vi.mock('@/assets/agents/agents', () => ({ agents: [] }))
vi.mock('@/utils/streamingMessageUtils', () => ({ StreamHandler: class {} }))

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const G = await import('@/stores/guardrailRoutingStore')
const { setOld, setType, setAll, setSwitch } = await import('./guardrailsTestKit')
const J = await import('@/stores/judgeStore')
const { $activeConversationId } = await import('@/stores/activeConversationStore')
const { resetTurnBudget, getTurnBudgetUse } = await import('@/stores/turnBudget')
await import('@/stores/agentsStore') // enters the tools/stores import cycle from the stores side
const R = await import('../beautyReview')
const { runBeautyJudge } = await import('@/assets/tools/judgeTools')
const { ClientQueryType } = await import('@/types/types')
const { RUN_LIMIT_MS } = await import('@/utils/judgeCascade')
const { OMIT } = await import('@/utils/__tests__/judgeCascadeFixtures')
const { DecisionError } = await import('@/utils/decisionClient')
const { rng, page, board, rect } = await import('@/plugin/__tests__/beautyFixtures')
const { createWorld, balanceFinding, warningFinding, choice, noul, noNetwork, keysOf, ownKeysOf } = await import('./judgeWorld')

const DIRECTOR = { turnId: 1, outcome: 'done', userStopped: false, directorId: 'dir', directorCanDismiss: true }
const flagged = (extra = {}) => ({ balance: choice('heavy_left'), ...extra })
let world
let changes
let fetchStub

const touch = (changedIds = ['a1'], createdIds = ['A']) => {
  changes = { rootTurnId: R.rootTurnIdFor(1), active: false, pageId: 'p1', changedIds, createdIds, parentIds: [], global: false, reasons: [], overflow: false }
}
const setup = (opts = {}) => {
  world = createWorld({ store, J, settings, G }, {
    provider: false, guardrails: { reviewAfterTurn: true, ...(opts.guardrails ?? {}) },
    findings: { A: [balanceFinding('A')] }, fx: { answers: flagged() }, ...opts,
  })
  R.installBeautyReview()
  return world
}
const begin = async (id = 1, conv = 'conv1') => { await R.beginSuggestionTurn({ turnId: id, conversationId: conv }) }
const reset = () => {
  store.__resetBeautyLint()
  R.__resetBeautyReview()
  J.__resetJudgeStore()
  resetTurnBudget()
  $activeConversationId.set('conv1')
  R.__setReviewTransport(async (type) => (type === ClientQueryType.GET_TURN_CHANGES ? { success: true, payload: changes } : { success: false }))
}

beforeEach(() => {
  fetchStub = noNetwork(vi)
  touch()
  reset()
  setup()
})
afterEach(() => {
  expect(fetchStub).not.toHaveBeenCalled()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  store.__resetBeautyLint()
  R.__resetBeautyReview()
  J.__resetJudgeStore()
})

const tick = () => new Promise((r) => setTimeout(r, 0))
const decideAll = async (args = DIRECTOR) => {
  await begin()
  return R.endSuggestionTurn(args)
}
const noRequests = () => {
  expect(world.fx.calls).toHaveLength(0)
  expect(world.fx.pictureCalls).toHaveLength(0)
}

describe('SRS-16 AC-5 the review round with judgements (FR-5.3, R-14)', () => {
  it('SRS-16 AC-5: judgements and no maths suggestion: the review is sent, with the intro line, a judgements block and no suggestions block, and no picture', async () => {
    const r = await decideAll()
    expect(r).not.toBeNull()
    expect(r.text).toMatch(/^\[Automatic beauty review\./)
    expect(r.text).toContain('<beauty-judgements judge="luna"')
    expect(r.text).not.toContain('<beauty-suggestions>')
    expect(r.count).toBeGreaterThan(0)
    expect(r.keys).toEqual(['kbala1']) // SRS-20 FR-7: the judged maths keys go to the picture
    expect(r.shapeIds.length).toBeGreaterThan(0)
  })

  it('SRS-16 AC-5: with maths suggestions the judgements come after the suggestions block; count is the sum', async () => {
    world.findings.A = [balanceFinding('A'), warningFinding('A', { key: 'kwarn1' })]
    const r = await decideAll()
    const s = r.text.indexOf('<beauty-suggestions>')
    const j = r.text.indexOf('<beauty-judgements')
    expect(s).toBeGreaterThan(0)
    expect(j).toBeGreaterThan(s)
    expect(r.keys).toEqual(['kwarn1', 'kbala3'])
    const judged = keysOf(r.text.slice(j))
    expect(r.count).toBe(1 + judged.length)
    expect(r.shapeIds).toEqual(['a1'])
  })

  it('SRS-16 AC-5: only touched screens are judged: B has more warnings but is untouched', async () => {
    world.findings.B = [warningFinding('B'), warningFinding('B'), warningFinding('B')]
    changes.global = true // never widens the choice
    await decideAll()
    expect(world.fx.pictureCalls.length).toBeGreaterThan(0)
    for (const p of world.fx.pictureCalls) expect(p.shapeId).toBe('A')
    for (const l of world.lints.filter((x) => x.shapeIds)) expect(l.shapeIds).toEqual(['A'])
  })

  it('SRS-16 AC-5: nothing touched, global with no ids, or no context: no request', async () => {
    for (const set of [() => touch([], []), () => { touch([], []); changes.global = true }, () => { touch(); changes.rootTurnId = 'other' }]) {
      reset()
      set()
      setup()
      const r = await decideAll()
      expect(r).toBeNull()
      noRequests()
    }
  })

  it('SRS-16 AC-5: both touched: more warnings wins; equal: the larger; a screen judged with beauty-judge in this message is skipped', async () => {
    touch(['a1', 'b1'], ['A'])
    world.findings.A = [warningFinding('A'), warningFinding('A')]
    world.findings.B = [warningFinding('B')]
    await decideAll()
    expect(new Set(world.fx.pictureCalls.map((p) => p.shapeId))).toEqual(new Set(['A']))
    // equal warnings: the larger (B is 800x600)
    reset()
    setup({ findings: { A: [warningFinding('A')], B: [warningFinding('B')] } })
    touch(['a1', 'b1'], ['A'])
    await decideAll()
    expect(new Set(world.fx.pictureCalls.map((p) => p.shapeId))).toEqual(new Set(['B']))
    // B judged by the tool first: the review takes A
    reset()
    setup({ findings: { A: [warningFinding('A')], B: [warningFinding('B')] } })
    touch(['a1', 'b1'], ['A'])
    await begin()
    await runBeautyJudge({ shapeId: 'B', medium: 'website' }, {})
    world.fx.pictureCalls.length = 0
    await R.endSuggestionTurn(DIRECTOR)
    expect(new Set(world.fx.pictureCalls.map((p) => p.shapeId))).toEqual(new Set(['A']))
    expect(getTurnBudgetUse().judgeRuns).toBe(2)
    // both judged: no run starts
    reset()
    setup({ findings: { A: [warningFinding('A')], B: [warningFinding('B')] } })
    touch(['a1', 'b1'], ['A'])
    await begin()
    resetTurnBudget()
    await runBeautyJudge({ shapeId: 'B', medium: 'website' }, {})
    await runBeautyJudge({ shapeId: 'A', medium: 'website' }, {})
    world.fx.calls.length = 0
    world.fx.pictureCalls.length = 0
    await R.endSuggestionTurn(DIRECTOR)
    noRequests()
  })

  it('SRS-16 AC-5: once: a second end of the same turn and the review end make no further request', async () => {
    await decideAll()
    const n = world.fx.calls.length
    expect(n).toBeGreaterThan(0)
    expect(await R.endSuggestionTurn(DIRECTOR)).toBeNull()
    expect(await R.endReviewTurn({ turnId: 1 })).toBeNull()
    expect(world.fx.calls.length).toBe(n)
    expect(getTurnBudgetUse().judgeRuns).toBe(1)
  })

  it('SRS-16 AC-5: SRS-15 review rules: no run and no request when any condition fails', async () => {
    const cases = [
      ['End of turn off everywhere', () => setAll(settings, 'end', false), DIRECTOR],
      ['no Opinion End switch and no confirmed Warning End', () => setOld(settings, { judge: true, reviewAfterTurn: true, judgeInReview: false }), DIRECTOR],
      ['Opinion type off', () => setType(settings, 'opinion', false), DIRECTOR],
      ['Lint and Opinion off', () => { setType(settings, 'opinion', false); setType(settings, 'lint', false) }, DIRECTOR],
      ['Decisions off', () => settings.$decisionsEnabled.set(false), DIRECTOR],
      ['no director dismiss', () => {}, { ...DIRECTOR, directorCanDismiss: false }],
      ['stopped', () => {}, { ...DIRECTOR, outcome: 'stopped' }],
      ['error', () => {}, { ...DIRECTOR, outcome: 'error' }],
      ['userStopped', () => {}, { ...DIRECTOR, userStopped: true }],
      ['no key', () => { world.route = { available: false, route: null, needs: 'openrouter' } }, DIRECTOR],
    ]
    for (const [label, change, args] of cases) {
      reset()
      setup()
      change()
      const r = await decideAll(args)
      expect({ label, calls: world.fx.calls.length, pics: world.fx.pictureCalls.length, review: r }).toEqual({ label, calls: 0, pics: 0, review: null })
    }
  })

  it('SRS-16 AC-5: the budget: two beauty-judge runs in the message leave no run for the review; one leaves it', async () => {
    await begin()
    await runBeautyJudge({ shapeId: 'B', medium: 'website' }, {})
    await runBeautyJudge({ shapeId: 'B', medium: 'website' }, {})
    world.fx.calls.length = 0
    world.fx.pictureCalls.length = 0
    expect(await R.endSuggestionTurn(DIRECTOR)).toBeNull()
    noRequests()
    reset()
    setup()
    await begin()
    await runBeautyJudge({ shapeId: 'B', medium: 'website' }, {})
    world.fx.pictureCalls.length = 0
    const r = await R.endSuggestionTurn(DIRECTOR)
    expect(r).not.toBeNull()
    expect(world.fx.pictureCalls.length).toBeGreaterThan(0)
    expect(getTurnBudgetUse().judgeRuns).toBe(2)
  })
})

describe('SRS-20 AC-6 the review judge and the confirmed Warning (FR-5.6)', () => {
  const maths = () => world.findings.A[0].key
  const judgements = (r) => r?.text.match(/<beauty-judgements[\s\S]*<\/beauty-judgements>/)?.[0] ?? ''
  const run = async (patch) => {
    reset()
    setup()
    patch()
    return decideAll()
  }

  it('SRS-20 AC-6 FR-5.6: a B-7 hint the review judge confirms is in the judgement block iff (B-7, Warning, End of turn) is on, with (B-7, Hint, End of turn) off', async () => {
    const on = await run(() => { setSwitch(settings, 'B-7', 'hint', 'end', false); setSwitch(settings, 'B-7', 'warning', 'end', true) })
    expect(keysOf(judgements(on))).toContain(maths())
    expect(on.text).toMatch(/Confirmed \(Warning\)/)
    const off = await run(() => { setSwitch(settings, 'B-7', 'hint', 'end', true); setSwitch(settings, 'B-7', 'warning', 'end', false); setAll(settings, 'end', false, { type: 'opinion' }) })
    expect(off).not.toBeNull() // the hint itself is still in the lint block
    expect(keysOf(judgements(off))).not.toContain(maths())
    // the lint block never lists the hint as a Warning: nothing the judge says changes it
    expect(off.text).toMatch(/\[k[^\]]+\] Balance \(Hint\)/)
    expect(on.text).not.toMatch(/Balance \(Warning/)
  })

  it('SRS-20 AC-6 FR-5.5: with Decisions off no judge request is made and the maths review is unchanged', async () => {
    const r = await run(() => { settings.$decisionsEnabled.set(false) })
    expect(world.fx.calls).toHaveLength(0)
    expect(r === null || !r.text.includes('<beauty-judgements')).toBe(true)
  })

  it('SRS-20 AC-5 FR-5.3: a switch turned off while the judge runs drops that judgement one by one', async () => {
    reset()
    const flip = () => { setSwitch(settings, 'B-7', 'warning', 'end', false); return null }
    setup({ fx: { answers: flagged(), failOn: flip } })
    const r = await decideAll()
    expect(world.fx.calls.length).toBeGreaterThan(0)
    expect(keysOf(judgements(r))).not.toContain(maths())
  })
})

describe('SRS-16 AC-5 commit and cancel (FR-5.5, R-2)', () => {
  it('SRS-16 AC-5: nothing is given before commitReview; after it every key of the block is, own keys in givenThisMessage, maths-keyed notes as notes', async () => {
    const maths = world.findings.A[0]
    const r = await decideAll()
    const keys = keysOf(r.text)
    expect(keys).toContain(maths.key)
    for (const k of keys) expect(store.wasGiven('conv1', k)).toBe(false)
    expect(store.givenThisMessage()).toEqual([])
    expect(R.commitReview({ turnId: 1 })).toBe(true)
    for (const k of keys) expect(store.wasGiven('conv1', k)).toBe(true)
    for (const k of ownKeysOf(r.text)) expect(store.givenThisMessage()).toContain(k)
    expect(store.givenThisMessage()).not.toContain(maths.key)
  })

  it('SRS-16 AC-5: cancelReview after the decision: nothing is given', async () => {
    const r = await decideAll()
    R.cancelReview({ turnId: 1 })
    expect(R.commitReview({ turnId: 1 })).toBe(false)
    for (const k of keysOf(r.text)) expect(store.wasGiven('conv1', k)).toBe(false)
  })

  it('SRS-16 AC-5: cancelReview while a request is pending aborts it; the decision resolves null; nothing is given', async () => {
    setup({ fx: { manual: true, answers: flagged() } })
    await begin()
    const p = R.endSuggestionTurn(DIRECTOR)
    await vi.waitFor(() => expect(world.fx.calls.length).toBe(1))
    world.fx.release(0)
    await vi.waitFor(() => expect(world.fx.calls.length).toBe(2))
    R.cancelReview({ turnId: 1 })
    expect(world.fx.calls[1].signal.aborted).toBe(true)
    expect(await p).toBeNull()
    expect(R.commitReview({ turnId: 1 })).toBe(false)
    expect(store.givenThisMessage()).toEqual([])
  })

  it('SRS-16 AC-5: with a maths warning too, a cancel during the run still drops the whole decision', async () => {
    setup({ findings: { A: [balanceFinding('A'), warningFinding('A', { key: 'kwarn1' })] }, fx: { manual: true, answers: flagged() } })
    await begin()
    const p = R.endSuggestionTurn(DIRECTOR)
    await vi.waitFor(() => expect(world.fx.calls.length).toBe(1))
    R.cancelReview({ turnId: 1 })
    expect(await p).toBeNull()
    expect(R.commitReview({ turnId: 1 })).toBe(false)
    expect(store.givenThisMessage()).toEqual([])
  })

  it('SRS-16 AC-5 R-18: a switch, or another conversation, during the run: no further request, nothing of the judge is given', async () => {
    const changes2 = [
      () => setOld(settings, { judge: true, reviewAfterTurn: true, judgeInReview: false }),
      () => setType(settings, 'opinion', false),
      () => $activeConversationId.set('conv2'),
    ]
    for (const change of changes2) {
      reset()
      setup({ findings: { A: [balanceFinding('A'), warningFinding('A', { key: 'kwarn1' })] }, fx: { manual: true, answers: flagged() } })
      await begin()
      const p = R.endSuggestionTurn(DIRECTOR)
      await vi.waitFor(() => expect(world.fx.calls.length).toBe(1))
      change()
      world.fx.release(0)
      const r = await p
      await tick()
      expect(world.fx.calls.length).toBe(1)
      expect(r === null || !r.text.includes('<beauty-judgements')).toBe(true)
      expect(store.givenThisMessage()).toEqual([])
    }
  })

  it('SRS-16 AC-5: the page lint asks for the tree only when the judge may run in the review', async () => {
    reset()
    setup({ guardrails: { reviewAfterTurn: true, judge: false } })
    await decideAll()
    expect(world.lints.filter((l) => l.scope === 'page').every((l) => !('withTree' in l))).toBe(true)
    reset()
    setup()
    await decideAll()
    expect(world.lints.some((l) => l.scope === 'page' && l.withTree === true)).toBe(true)
  })

  it('SRS-16 AC-5: a new beginSuggestionTurn during a pending run aborts it; the old decision returns null', async () => {
    setup({ fx: { manual: true, answers: flagged() } })
    await begin()
    const p = R.endSuggestionTurn(DIRECTOR)
    await vi.waitFor(() => expect(world.fx.calls.length).toBe(1))
    world.fx.release(0)
    await vi.waitFor(() => expect(world.fx.calls.length).toBe(2))
    R.beginSuggestionTurn({ turnId: 2, conversationId: 'conv1' })
    expect(world.fx.calls[1].signal.aborted).toBe(true)
    expect(await p).toBeNull()
  })
})

describe('SRS-16 AC-5 the context and the time limit (FR-4.2, FR-4.4)', () => {
  it('SRS-16 AC-5: Medium other without a remembered context; the tool\'s context in the same conversation, not in another', async () => {
    await decideAll()
    expect(world.fx.calls[0].context).toMatch(/ Medium: other\./) // SRS-24 FR-9.12: J-1 starts with fixed sentences
    expect(world.fx.calls[0].context).not.toMatch(/Category|mood/)
    reset()
    setup()
    await begin()
    await runBeautyJudge({ shapeId: 'B', medium: 'website', category: 'shoe shop', mood: 'calm' }, {})
    world.fx.calls.length = 0
    world.fx.pictureCalls.length = 0
    setup({ findings: { A: [balanceFinding('A')], B: [] }, fx: { answers: flagged() } }) // a new fake cache: the requests are made again
    await R.endSuggestionTurn(DIRECTOR)
    expect(world.fx.calls.length).toBeGreaterThan(0)
    expect(world.fx.calls[0].context).toMatch(/ Medium: website\. Category: shoe shop\. Intended mood: calm\./)
    // another conversation does not see it
    reset()
    setup()
    await begin()
    await runBeautyJudge({ shapeId: 'B', medium: 'website', category: 'shoe shop', mood: 'calm' }, {})
    $activeConversationId.set('conv2')
    changes.rootTurnId = R.rootTurnIdFor(2)
    await R.beginSuggestionTurn({ turnId: 2, conversationId: 'conv2' })
    setup({ findings: { A: [balanceFinding('A')], B: [] }, fx: { answers: flagged() } })
    resetTurnBudget()
    await R.endSuggestionTurn({ ...DIRECTOR, turnId: 2 })
    expect(world.fx.calls[0].context).toMatch(/ Medium: other\./) // SRS-24 FR-9.12: J-1 starts with fixed sentences
  })

  it('SRS-16 AC-5: a decide that never settles: the decision resolves by the 30 s limit with the maths review alone, and the request is aborted', async () => {
    world.findings.A = [balanceFinding('A'), warningFinding('A', { key: 'kwarn1' })]
    setup({ findings: world.findings, fx: { manual: true, answers: flagged() } })
    await begin()
    vi.useFakeTimers()
    const p = R.endSuggestionTurn(DIRECTOR)
    await vi.advanceTimersByTimeAsync(RUN_LIMIT_MS + 1500)
    const r = await p
    expect(world.fx.calls.length).toBeGreaterThan(0)
    expect(world.fx.calls[0].signal.aborted).toBe(true)
    expect(r).not.toBeNull()
    expect(r.keys).toEqual(['kwarn1'])
    expect(r.text).toContain('<beauty-suggestions>')
    expect(r.text).not.toContain('<beauty-judgements')
  })
})

describe('SRS-16 AC-9 NFR-1: the judge never changes the maths review (property, seeds 1..200)', () => {
  const ANSWERS = [
    {}, flagged(), { balance: choice('balanced') }, { overlap: noul(0.9) }, flagged({ focal_point: noul(0.1), focal_point_twin: noul(0.9) }),
    { balance: choice('heavy_left', 0.5), focal_point: noul(0.5), focal_point_twin: noul(0.5) },
    { balance: OMIT, focal_point: OMIT, overlap: OMIT },
  ]
  const STAGES = ['J-1', 'J-2', 'J-3', 'J-4']
  const SUGG = /<beauty-suggestions>[\s\S]*?<\/beauty-suggestions>/

  it('SRS-16 AC-9: the suggestions block and keys equal those of the same turn with the judge off; a judge-off review that exists exists with the judge on', async () => {
    const seen = { withJudgements: 0, failed: 0, maths: 0, noMaths: 0, answerKinds: new Set() }
    for (let seed = 1; seed <= 200; seed += 1) {
      const rnd = rng(seed)
      const pick = (xs) => xs[Math.floor(rnd() * xs.length)]
      const nWarn = Math.floor(rnd() * 3)
      const warns = Array.from({ length: nWarn }, (_, i) => warningFinding('A', { key: `kw${seed}x${i}`, shapes: [{ id: pick(['a1', 'a-deep']) }] }))
      const hints = rnd() < 0.8 ? [balanceFinding('A')] : []
      const answers = pick(ANSWERS)
      const kind = ANSWERS.indexOf(answers)
      const failStage = rnd() < 0.3 ? pick(STAGES) : null
      const failKind = rnd() < 0.5 ? 'http' : 'aborted'
      const fx = { answers, failOn: failStage ? (c) => (c.stage === failStage ? new DecisionError(failKind, { status: 500 }) : null) : null }
      const results = {}
      for (const judge of [false, true]) {
        reset()
        touch()
        setup({ guardrails: { reviewAfterTurn: true, judge }, findings: { A: [...warns, ...hints] }, fx })
        results[judge] = await decideAll()
      }
      const off = results[false]
      const on = results[true]
      if (off) {
        expect(on, `seed ${seed}`).not.toBeNull()
        expect(on.keys.slice(0, off.keys.length), `seed ${seed}`).toEqual(off.keys) // judged maths keys follow (SRS-20 FR-7)
        expect(on.text.match(SUGG)?.[0], `seed ${seed}`).toBe(off.text.match(SUGG)?.[0])
        seen.maths += 1
      } else seen.noMaths += 1
      if (on?.text.includes('<beauty-judgements')) seen.withJudgements += 1
      if (failStage) seen.failed += 1
      seen.answerKinds.add(kind)
    }
    // non-vacuity: every case occurred
    expect(seen.withJudgements).toBeGreaterThan(20)
    expect(seen.maths).toBeGreaterThan(20)
    expect(seen.noMaths).toBeGreaterThan(5)
    expect(seen.failed).toBeGreaterThan(20)
    expect(seen.answerKinds.size).toBe(ANSWERS.length)
  })
})

describe('SRS-24 AC-19 FR-4.9 the impact at the end of the turn', () => {
  const SUGG = /<beauty-suggestions>[\s\S]*?<\/beauty-suggestions>/
  const HIGH = ' Impact: High, one of the first things you see.'
  const gap = (key) => warningFinding('A', { key, rule: 'B-3', shapes: [{ id: 'a1' }] })
  const high = { impact_b3: { type: 'score', score: 2.8, confidence: 0.4 } }
  const turn = async (over = {}, judge = true) => {
    reset()
    touch()
    setup({ guardrails: { reviewAfterTurn: true, judge }, findings: { A: [gap('kgap1'), balanceFinding('A')] }, ...over })
    return decideAll()
  }

  it('SRS-24 AC-19: the suggestions block holds the impact; the keys and the count are those without the judge', async () => {
    const off = await turn({ fx: { answers: flagged(high) } }, false)
    const on = await turn({ fx: { answers: flagged(high) } })
    const block = on.text.match(SUGG)[0]
    expect(block).toContain(HIGH)
    expect(block.replace(HIGH, '')).toBe(off.text.match(SUGG)[0])
    expect(on.keys.slice(0, off.keys.length)).toEqual(off.keys)
    expect(off.keys).toEqual(['kgap1'])
  })

  it.each(['J-1', 'J-3'])('SRS-24 AC-19: when the judge fails at %s, the block is that of a turn without it', async (stage) => {
    const off = await turn({ fx: { answers: flagged(high) } }, false)
    const on = await turn({ fx: { answers: flagged(high), failOn: (c) => (c.stage === stage ? new DecisionError('http', 'x', { status: 500 }) : null) } })
    expect(on.text.match(SUGG)[0]).toBe(off.text.match(SUGG)[0])
    expect(on.keys).toEqual(off.keys)
  })

  it('SRS-24 AC-19: a judge that never settles leaves the block without impact', async () => {
    reset()
    touch()
    setup({ fx: { manual: true, answers: flagged(high) }, findings: { A: [gap('kgap1'), balanceFinding('A')] } })
    await begin()
    vi.useFakeTimers()
    const p = R.endSuggestionTurn(DIRECTOR)
    await vi.advanceTimersByTimeAsync(RUN_LIMIT_MS + 1500)
    const r = await p
    expect(r.keys).toEqual(['kgap1'])
    expect(r.text).not.toContain('Impact:')
  })

  it('SRS-24 AC-19 FR-4.7: an impact kept from a beauty-judge run of the message is in the block when no end run is made', async () => {
    reset()
    touch()
    setup({ fx: { answers: flagged(high) }, findings: { A: [gap('kgap1'), balanceFinding('A')] } })
    await begin()
    await runBeautyJudge({ shapeId: 'A', medium: 'website' })
    const calls = world.fx.calls.length
    const r = await R.endSuggestionTurn(DIRECTOR)
    expect(world.fx.calls).toHaveLength(calls)
    expect(r.text.match(SUGG)[0]).toContain(HIGH)
  })
})

describe('SRS-24 AC-12 NFR-1: impact answers never change which findings the review gives (seeds 1..200)', () => {
  const SUGG = /<beauty-suggestions>[\s\S]*?<\/beauty-suggestions>/

  it('SRS-24 AC-12: the same keys and count with and without the judge; a review that exists stays', async () => {
    const seen = { impact: 0, plain: 0 }
    for (let seed = 1; seed <= 200; seed += 1) {
      const rnd = rng(seed)
      const warns = Array.from({ length: 1 + Math.floor(rnd() * 3) }, (_, i) => warningFinding('A', {
        key: `kw${seed}x${i}`, rule: ['B-3', 'B-1', 'B-4'][Math.floor(rnd() * 3)], shapes: [{ id: rnd() < 0.5 ? 'a1' : 'a-deep' }],
      }))
      const answer = () => (rnd() < 0.7 ? { type: 'score', score: rnd() * 3, confidence: rnd() } : null)
      const answers = flagged({ impact_b3: answer(), impact_b1: answer() })
      const results = {}
      for (const judge of [false, true]) {
        reset()
        touch()
        setup({ guardrails: { reviewAfterTurn: true, judge }, findings: { A: [...warns, balanceFinding('A')] }, fx: { answers } })
        results[judge] = await decideAll()
      }
      const off = results[false]
      const on = results[true]
      if (!off) continue // no warning on a touched shape: there is no review without the judge
      expect(on, `seed ${seed}`).not.toBeNull()
      const lintKeys = on.keys.slice(0, off.keys.length)
      expect([...lintKeys].sort(), `seed ${seed}`).toEqual([...off.keys].sort())
      expect(on.count, `seed ${seed}`).toBeGreaterThanOrEqual(off.count)
      expect(keysOf(on.text.match(SUGG)[0]), `seed ${seed}`).toEqual(lintKeys)
      if (on.text.includes('Impact:')) seen.impact += 1
      else seen.plain += 1
    }
    for (const [k, n] of Object.entries(seen)) expect(n, k).toBeGreaterThan(10)
  })
})

describe('SRS-24 AC-25 FR-9.4: an almost empty picture at the end of the turn', () => {
  const ENDED = 'Not judged: the picture is almost empty.'
  const SEEN = 'The reviewer saw an almost empty picture. It may not show the design as it is.'
  const enough = () => page([
    board('A', 0, 0, 400, 300, [rect('a1', 0, 0, 10, 10), rect('a2', 20, 0, 10, 10), rect('a3', 40, 0, 10, 10)], { name: 'Screen A' }),
  ])
  const run = async ({ findings = [warningFinding('A', { rule: 'B-4', key: 'kwarn7' })], tree } = {}) => {
    reset()
    setup({ findings: { A: findings }, fx: { answers: flagged({ blank: noul(0.95) }) }, ...(tree ? { tree } : {}) })
    return decideAll()
  }

  it('SRS-24 AC-25: not judged: the line goes with the lint block', async () => {
    const r = await run()
    expect(r.text).toContain('<beauty-suggestions>')
    expect(r.text).toContain(`</beauty-suggestions>\n${ENDED}\n`)
    expect(r.text).not.toContain('<beauty-judgements')
    expect(world.fx.calls).toHaveLength(1)
  })

  it('SRS-24 AC-25: not judged and nothing else to say: no review turn', async () => {
    expect(await run({ findings: [] })).toBeNull()
    expect(world.fx.calls).toHaveLength(1)
  })

  it('SRS-24 AC-25: enough layers: the run goes on through runJudge and the other line is said, once', async () => {
    const alone = await run({ tree: enough() })
    expect(world.fx.calls.length).toBeGreaterThan(1)
    expect(alone.text.split(SEEN)).toHaveLength(2)
    const judged = await run({ tree: enough(), findings: [warningFinding('A', { rule: 'B-4', key: 'kwarn8' }), balanceFinding('A')] })
    expect(judged.text).toContain('<beauty-judgements')
    expect(judged.text.split(SEEN)).toHaveLength(2)
  })
})

describe('SRS-24 AC-36 the end-of-turn run and the category (FR-9.15)', () => {
  it('SRS-24 AC-36 a kept category that is the name of the screen channel B judges is not sent, and stays kept', async () => {
    await begin()
    await runBeautyJudge({ shapeId: 'B', medium: 'website', category: 'Screen A' }, {})
    setup({ findings: { A: [balanceFinding('A')], B: [] }, fx: { answers: flagged() } })
    await R.endSuggestionTurn(DIRECTOR)
    expect(world.fx.calls.length).toBeGreaterThan(0)
    for (const c of world.fx.calls) expect(c.context).not.toContain('Category')
    expect(J.lastJudgeContext('conv1').category).toBe('Screen A')
  })
})

describe('SRS-24 AC-39 the end-of-turn review and the diagnostic (FR-8.4)', () => {
  it('SRS-24 AC-39 the text of channel B holds no diagnostic line', async () => {
    setup({ fx: { answers: flagged({ clash: noul(0.5), clash__r1: noul(0.5), clash__r2: noul(0.5) }) } })
    const out = await decideAll()
    expect(world.fx.calls.length).toBeGreaterThan(0)
    expect(JSON.stringify(out)).toContain('beauty-judgements')
    expect(JSON.stringify(out)).not.toMatch(/diagnostic|unsure at|not asked again|no second reading|not given/)
  })
})

describe('SRS-24 AC-40 the AI review card of an end-of-turn review', () => {
  it('SRS-24 AC-40: it ran by itself, has the screen name of the tree and no tool call', async () => {
    const { $pendingReviews, $chatReviews, __resetAiReviews } = await import('@/stores/aiReviewStore')
    __resetAiReviews()
    await decideAll()
    const records = [...$chatReviews.get().map((c) => c.record), ...$pendingReviews.get().filter((r) => r.conversationId !== 'conv1')]
    expect(records.map((r) => [r.auto, r.toolCallId, r.screenName, r.status])).toEqual([[true, null, 'Screen A', 'finished']])
  })
})
