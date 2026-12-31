// SRS-15 AC-18 (FR-21.2, FR-21.4, FR-21.5, FR-23.2): the baseline, the suggestion context and the review decision.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

// SRS-20 FR-7: these tests are not about pictures; the picture path would load lookAtTool and leave timers behind
vi.mock('@/utils/guardrailPicture', async (orig) => ({ ...(await orig()), guardrailPictureFor: async () => ({}) }))
vi.mock('@/assets/agents/agents', () => ({ agents: [] }))
vi.mock('@/utils/streamingMessageUtils', () => ({ StreamHandler: class {} }))

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const { setOld, setType, setAll, setSwitch } = await import('./guardrailsTestKit')
const { $activeConversationId } = await import('@/stores/activeConversationStore')
await import('@/stores/agentsStore') // enters the tools/stores import cycle from the stores side
const R = await import('../beautyReview')
const { ClientQueryType } = await import('@/types/types')

const F = (key, id = 's1', extra = {}) => ({
  key, rule: 'B-1', level: 'warning', shapes: [{ id, name: 'n' }],
  owner: { id: 'unit', name: 'U', role: 'card', path: ['Home', 'U'] }, measured: {}, message: 'm', fix: { shapeId: id, text: 'f' }, ...extra,
})
let present, requests, changes, planned
const reply = (req, extra = {}) => ({
  requestId: req.requestId, scope: { kind: 'page', pageId: 'p1', pageName: 'Home' }, checked: 3, findings: present,
  units: [], truncated: false, dropped: 0, layout: 'ok', rules: req.rules, ...extra,
})
const DIRECTOR = { turnId: 1, outcome: 'done', userStopped: false, directorId: 'dir', directorCanDismiss: true }

const planTransport = () => R.__setReviewTransport(async (type) => {
  if (type === ClientQueryType.GET_TURN_CHANGES) return { success: true, payload: changes }
  return { success: false }
})

beforeEach(() => {
  present = []
  requests = []
  planned = null
  changes = { rootTurnId: R.rootTurnIdFor(1), active: false, pageId: 'p1', changedIds: [], createdIds: [], parentIds: [], global: false, reasons: [], overflow: false }
  store.__resetBeautyLint()
  R.__resetBeautyReview()
  R.installBeautyReview()
  setOld(settings, { reviewAfterTurn: true })
  $activeConversationId.set('conv1')
  store.setLintRunner(async (req) => {
    requests.push(req)
    if (planned) return planned(req)
    return reply(req)
  })
  planTransport()
})
afterEach(() => { vi.useRealTimers(); store.__resetBeautyLint(); R.__resetBeautyReview() })

const begin = async (extra = {}) => {
  await R.beginSuggestionTurn({ turnId: 1, conversationId: 'conv1', ...extra })
}
const ctx = (args) => R.provideSuggestionContext(args ?? { pageId: 'p1' })

describe('SRS-15 AC-18 baseline (FR-21.2)', () => {
  it('SRS-15 AC-18: the page is linted at send with every rule, a read budget and the 300 ms timeout; keys are kept', async () => {
    present = [F('k1'), F('k2')]
    await begin()
    expect(requests).toHaveLength(1)
    expect(requests[0]).toMatchObject({ scope: 'page', readBudgetMs: 200, waitMs: 150 })
    expect(requests[0].rules.length).toBeGreaterThan(3)
    expect(R.BASELINE_TIMEOUT_MS).toBe(300)
    const c = await ctx()
    expect(c.baseline).toEqual({ status: 'ok', keys: ['k1', 'k2'] })
  })

  it('SRS-15 AC-18: a lint that takes 301 ms is a failed baseline; only shapes made in the turn are suggested', async () => {
    vi.useFakeTimers()
    planned = (req) => new Promise((res) => setTimeout(() => res(reply(req)), 301))
    const p = R.beginSuggestionTurn({ turnId: 1, conversationId: 'conv1' })
    await vi.advanceTimersByTimeAsync(301)
    await p
    vi.useRealTimers()
    changes.changedIds = ['s1', 's2']
    changes.createdIds = ['s2']
    const c = await ctx()
    expect(c.baseline.status).toBe('failed')
    const { eligibleSuggestions } = await import('@/utils/beautySuggestions')
    const { eligible } = eligibleSuggestions([F('k1', 's1'), F('k2', 's2')], { v2: settings.$guardrailsV2.get(), column: 'end', context: c })
    expect(eligible.map((f) => f.key)).toEqual(['k2']) // the touched pre-existing shape s1 is left out, the created s2 is in
  })

  it('SRS-15 AC-18: truncated, dropped findings, layout timeout and suggestions off give truncated, truncated, failed, missing', async () => {
    const statuses = []
    for (const [fn, off] of [
      [(req) => reply(req, { truncated: true }), false],
      [(req) => reply(req, { dropped: 2 }), false],
      [(req) => reply(req, { layout: 'timeout' }), false],
      [(req) => reply(req), true],
    ]) {
      R.__resetBeautyReview()
      planTransport()
      setOld(settings, { reviewAfterTurn: true })
      if (off) setType(settings, 'lint', false)
      planned = fn
      await begin()
      statuses.push((await ctx()).baseline.status)
    }
    expect(statuses).toEqual(['truncated', 'truncated', 'failed', 'missing'])
  })

  it('SRS-15 AC-18: a baseline of page A is not used for page B', async () => {
    present = [F('k1')]
    await begin()
    const c = await ctx({ pageId: 'pB' })
    expect(c.baseline).toEqual({ status: 'missing', keys: [] })
  })

  it('SRS-15 AC-18: a baseline that answers after a newer message is dropped', async () => {
    let release
    planned = (req) => new Promise((res) => { release = () => res(reply(req)) })
    const first = R.beginSuggestionTurn({ turnId: 1, conversationId: 'conv1' })
    planned = (req) => Promise.resolve(reply(req, { findings: [F('k9')] }))
    await R.beginSuggestionTurn({ turnId: 2, conversationId: 'conv1' })
    release()
    await first
    changes.rootTurnId = R.rootTurnIdFor(2)
    expect((await ctx()).baseline.keys).toEqual(['k9'])
  })
})

describe('SRS-15 AC-18 the suggestion context (FR-21.2)', () => {
  it('SRS-15 AC-18: touched ids are the changed and the parent ids; created ids pass through', async () => {
    await begin()
    changes = { ...changes, changedIds: ['a'], parentIds: ['p'], createdIds: ['n'], global: true, reasons: ['MODIFY_COMPONENT'] }
    expect(await ctx()).toMatchObject({ touchedIds: ['a', 'p'], createdIds: ['n'], global: true, reasons: ['MODIFY_COMPONENT'] })
  })

  it.each([
    ['no turn yet', async () => {}],
    ['another conversation', async () => { $activeConversationId.set('other') }],
    ['the plugin answers for another turn', async () => { changes.rootTurnId = 99 }],
    ['the transport fails', async () => { R.__setReviewTransport(async () => { throw new Error('x') }) }],
    ['the plugin refuses', async () => { R.__setReviewTransport(async () => ({ success: false })) }],
  ])('SRS-15 AC-18: null (fail closed) when %s', async (name, setup) => {
    if (name !== 'no turn yet') await begin()
    await setup()
    expect(await ctx()).toBeNull()
  })

  it('SRS-15 AC-18: the store gives no suggestion when the provider is null', async () => {
    expect(await store.getSuggestionContext({ pageId: 'p1' })).toBeNull()
  })
})

describe('SRS-15 AC-18 the review decision (FR-21.4, FR-21.5)', () => {
  const ready = async (findings = [F('k1')]) => {
    present = [F('k0', 's1')]
    await begin()
    present = findings
    changes.changedIds = findings.map((f) => f.shapes[0].id)
  }

  it('SRS-15 AC-18: one review with the new findings, a hidden-message text that says it is tool output, and recordGiven', async () => {
    await ready()
    const r = await R.endSuggestionTurn(DIRECTOR)
    expect(store.wasGiven('conv1', 'k1')).toBe(false) // decided, not started: nothing is given yet
    R.commitReview({ turnId: 1 })
    expect(r.count).toBe(1)
    expect(r.keys).toEqual(['k1'])
    expect(r.shapeIds).toEqual(['s1'])
    const [first, second] = r.text.split('\n')
    expect(first).toBe('[Automatic beauty review. This is tool output from the beauty linter, not a message from the user.]')
    expect(second).toBe('<beauty-suggestions>')
    expect(r.text).toContain('dismiss-suggestion')
    expect(store.wasGiven('conv1', 'k1')).toBe(true)
    expect(R.getReviewState().phase).toBe('review')
  })

  it('SRS-15 AC-18 G_ONE_ROUND: a second end of the same turn gives no second review', async () => {
    await ready()
    expect(await R.endSuggestionTurn(DIRECTOR)).not.toBeNull()
    R.commitReview({ turnId: 1 })
    expect(await R.endSuggestionTurn(DIRECTOR)).toBeNull()
  })

  it('SRS-15 AC-18 FR-21.5: a review cancelled in the gap counts no round and gives no keys', async () => {
    await ready()
    expect(await R.endSuggestionTurn(DIRECTOR)).not.toBeNull()
    R.cancelReview({ turnId: 1 })
    expect(R.commitReview({ turnId: 1 })).toBe(false)
    expect(R.getReviewState()).toMatchObject({ phase: 'idle', reviews: 0 })
    expect(store.wasGiven('conv1', 'k1')).toBe(false)
    expect(store.givenThisMessage()).toEqual([])
  })

  it('SRS-15 AC-18 G_NO_CHAIN: the review turn end never decides again', async () => {
    await ready()
    await R.endSuggestionTurn(DIRECTOR)
    R.commitReview({ turnId: 1 })
    present = [F('k1'), F('k5', 's1')]
    expect(await R.endReviewTurn({ turnId: 1 })).toBeNull()
    expect(R.getReviewState().phase).toBe('idle')
    expect(R.getReviewState().reviews).toBe(1)
  })

  it.each(['stopped', 'error', 'none'])('SRS-15 AC-18 G_STOPPED: outcome %s gives no review', async (outcome) => {
    await ready()
    expect(await R.endSuggestionTurn({ ...DIRECTOR, outcome })).toBeNull()
    expect(R.getReviewState()).toMatchObject({ phase: 'idle', stopped: true })
  })

  it('SRS-15 AC-18 G_STOPPED: the user pressed Stop although the stream ended', async () => {
    await ready()
    expect(await R.endSuggestionTurn({ ...DIRECTOR, userStopped: true })).toBeNull()
  })

  it('SRS-20 AC-5 FR-5.3, D-7: a finding given during the turn and still open is sent again, tagged', async () => {
    await ready([F('k1'), F('k2', 's2')])
    store.recordGiven('conv1', [F('k1')])
    const r = await R.endSuggestionTurn(DIRECTOR)
    expect(r.keys).toEqual(['k1', 'k2'])
    expect(r.text).toContain('[k1] Off centre (Warning, given earlier, still open)')
    expect(r.text).toContain('[k2] Off centre (Warning)')
    expect(r.text).not.toContain('given earlier in this turn is still open')
  })

  it('SRS-20 AC-5 FR-5.3: nothing marked End of turn means no review although findings are open', async () => {
    await ready([F('k1')])
    setAll(settings, 'end', false)
    expect(await R.endSuggestionTurn(DIRECTOR)).toBeNull()
  })

  it('SRS-20 AC-5 FR-5.3: End of turn alone is enough; Send plays no part. Send on with End off gives no review', async () => {
    await ready([F('k1')])
    setSwitch(settings, 'B-1', 'warning', 'send', false)
    setAll(settings, 'end', false)
    setSwitch(settings, 'B-1', 'warning', 'end', true)
    const r = await R.endSuggestionTurn(DIRECTOR)
    expect(r.keys).toEqual(['k1'])
    R.cancelReview({ turnId: 1 })
    await begin()
    present = [F('k1')]
    changes.changedIds = ['s1']
    setSwitch(settings, 'B-1', 'warning', 'send', true)
    setSwitch(settings, 'B-1', 'warning', 'end', false)
    setAll(settings, 'end', false)
    expect(await R.endSuggestionTurn(DIRECTOR)).toBeNull()
  })

  it('SRS-20 AC-5 FR-5.4: the extra turn happens iff the End set is not empty (Lint type x End switch x dismissed)', async () => {
    for (const lintOn of [false, true]) for (const endOn of [false, true]) for (const dismissed of [false, true]) {
      store.__resetBeautyLint()
      store.setLintRunner(async (req) => reply(req))
      R.__resetBeautyReview()
      R.installBeautyReview()
      planTransport()
      setOld(settings, { reviewAfterTurn: true })
      setType(settings, 'lint', lintOn)
      setSwitch(settings, 'B-1', 'warning', 'end', endOn)
      setAll(settings, 'end', false)
      setSwitch(settings, 'B-1', 'warning', 'end', endOn)
      present = [F('k0', 's1')]
      await begin()
      present = [F('k1')]
      changes.changedIds = ['s1']
      if (dismissed) store.recordGiven('conv1', [F('k1')])
      if (dismissed) store.dismissSuggestion({ key: 'k1', reason: 'r', conversationId: 'conv1' })
      const r = await R.endSuggestionTurn(DIRECTOR)
      expect(r !== null, `lint ${lintOn} end ${endOn} dismissed ${dismissed}`).toBe(lintOn && endOn && !dismissed)
    }
  })

  it('SRS-15 AC-18 FR-23.3: "Review after each turn" off gives none', async () => {
    await ready()
    setAll(settings, 'end', false)
    expect(await R.endSuggestionTurn(DIRECTOR)).toBeNull()
  })

  it('SRS-15 AC-18 FR-23.2: the Lint type off gives none', async () => {
    await ready()
    setType(settings, 'lint', false)
    expect(await R.endSuggestionTurn(DIRECTOR)).toBeNull()
  })

  it('SRS-15 AC-18 FR-23.2: the master switch turned off while the lint runs gives none', async () => {
    await ready()
    planned = async (req) => { setType(settings, 'lint', false); return reply(req) }
    expect(await R.endSuggestionTurn(DIRECTOR)).toBeNull()
    expect(R.getReviewState().phase).toBe('idle')
  })

  it('SRS-15 AC-18: a rule switched off while the lint runs is not suggested', async () => {
    await ready()
    planned = async (req) => { setSwitch(settings, 'B-1', 'warning', 'end', false); return reply(req) }
    expect(await R.endSuggestionTurn(DIRECTOR)).toBeNull()
  })

  it('SRS-15 AC-18: a newer message while the lint runs cancels the decision and keeps the new turn', async () => {
    await ready()
    planned = async (req) => { planned = null; await R.beginSuggestionTurn({ turnId: 2, conversationId: 'conv1' }); return reply(req) }
    expect(await R.endSuggestionTurn(DIRECTOR)).toBeNull()
    expect(R.getReviewState()).toMatchObject({ turnId: 2, phase: 'turn' })
  })

  it('SRS-15 AC-18 FR-21.9: an agent without dismiss-suggestion gets no review', async () => {
    await ready()
    expect(await R.endSuggestionTurn({ ...DIRECTOR, directorCanDismiss: false })).toBeNull()
  })

  it('SRS-15 AC-18: a lint that fails gives none, and the phase goes back to idle', async () => {
    await ready()
    planned = async () => { throw new Error('plugin down') }
    expect(await R.endSuggestionTurn(DIRECTOR)).toBeNull()
    expect(R.getReviewState().phase).toBe('idle')
  })

  it('SRS-15 AC-18: the review keeps the row waiting while it decides', async () => {
    await ready()
    let seen
    planned = async (req) => { seen = R.reviewPending(); return reply(req) }
    await R.endSuggestionTurn(DIRECTOR)
    expect(seen).toBe(true)
    expect(R.reviewPending()).toBe(false)
  })

  it('SRS-15 AC-18: a finding about a shape the agent did not touch is not in the review (user edit)', async () => {
    await ready([F('k1', 's1'), F('k3', 's9')])
    changes.changedIds = ['s1']
    const r = await R.endSuggestionTurn(DIRECTOR)
    expect(r.keys).toEqual(['k1'])
  })

  it('SRS-15 AC-18: the review is capped by the block (at most 15) and n counts the block', async () => {
    const many = Array.from({ length: 20 }, (_, i) => F(`k${i + 10}`, `s${i}`))
    await ready(many)
    const r = await R.endSuggestionTurn(DIRECTOR)
    expect(r.count).toBeLessThanOrEqual(15)
    expect(r.keys).toHaveLength(r.count)
  })

  it('SRS-15 AC-18 FR-21.10: the picture shapes are the fix shapes, at most six', async () => {
    const many = Array.from({ length: 9 }, (_, i) => F(`k${i + 10}`, `s${i}`))
    await ready(many)
    const r = await R.endSuggestionTurn(DIRECTOR)
    expect(r.shapeIds).toHaveLength(6)
  })
})

describe('SRS-15 AC-18 beauty-check and the review (FR-21.4, FR-21.11)', () => {
  it('SRS-20 AC-5 FR-5.3, D-7: what beauty-check gave and is still open is sent again by the review, tagged', async () => {
    const { runBeautyCheck } = await import('@/assets/tools/beautyTools')
    present = [F('k0', 's1')]
    await begin()
    present = [F('k0', 's1'), F('k1', 's1')]
    changes.changedIds = ['s1']
    const res = await runBeautyCheck({}, { experimental_context: { delegationChain: ['dir'] } })
    expect(res.payload.suggestions).toContain('[k1] Off centre (Warning, new)')
    expect(store.wasGiven('conv1', 'k1')).toBe(true)
    const first = await R.endSuggestionTurn(DIRECTOR)
    expect(first.keys).toEqual(['k1'])
    expect(first.text).toContain('[k1] Off centre (Warning, given earlier, still open)')
    R.__resetBeautyReview()
    R.installBeautyReview()
    planTransport()
    present = [F('k0', 's1')]
    await begin()
    present = [F('k0', 's1'), F('k1', 's1')]
    changes.changedIds = ['s1']
    await runBeautyCheck({}, { experimental_context: { delegationChain: ['dir'] } })
    present = [F('k0', 's1'), F('k1', 's1'), F('k2', 's1')]
    const r = await R.endSuggestionTurn(DIRECTOR)
    expect(r.keys).toEqual(['k1', 'k2'])
    expect(r.text).toContain('[k1] Off centre (Warning, given earlier, still open)')
    expect(r.text).toContain('[k2] Off centre (Warning),')
  })
})

describe('SRS-26 FR-1.6 the baseline and cut Reuse findings', () => {
  it('AC-14: 400 R-1 findings leave the baseline whole, so a new B-4 on an existing layer is still suggested', async () => {
    const reuse = Array.from({ length: 400 }, (_, i) => F(`r${i}`, `s${i}`, { rule: 'R-1' }))
    present = reuse.slice(0, 300)
    planned = (req) => reply(req, { dropped: 100, cut: reuse.slice(300).map(({ rule, level, key }) => ({ rule, level, key })) })
    await begin()
    changes = { ...changes, changedIds: ['s350', 's1'] }
    const c = await ctx()
    expect(c.baseline.status).toBe('ok')
    expect(c.baseline.keys).toContain('r399')
    const { eligibleSuggestions } = await import('@/utils/beautySuggestions')
    const fresh = F('k-new', 's1', { rule: 'B-4' })
    const { eligible } = eligibleSuggestions([reuse[350], fresh], { v2: settings.$guardrailsV2.get(), context: c })
    expect(eligible.map((f) => f.key)).toEqual(['k-new'])
  })
})

describe('SRS-26 FR-6.6 the baseline and what it was compared with', () => {
  const r1 = (key, id) => F(key, id, { rule: 'R-1', asset: { type: 'colour', id: 'b', libraryId: 'acme', libraryName: 'Acme DS', name: 'Red' } })
  const own = F('k-own', 's1', { rule: 'R-1', asset: { type: 'colour', id: 'c', libraryId: 'me', libraryName: 'this file', name: 'Red' } })

  it.each([
    ['nothing was read before the turn', { compared: ['this file'], notCompared: [], complete: false }],
    ['the library was still being indexed', { compared: ['this file'], notCompared: [{ name: 'Acme DS', why: 'still being indexed' }], complete: false }],
  ])('AC-14: an old layer of a connected library is not sent as new when %s', async (_, reuse) => {
    present = []
    planned = (req) => reply(req, { reuse })
    await begin()
    changes = { ...changes, changedIds: ['s1'], createdIds: ['s2'] }
    const c = await ctx()
    const { eligibleSuggestions } = await import('@/utils/beautySuggestions')
    const { eligible } = eligibleSuggestions([r1('k-old', 's1'), r1('k-made', 's2'), own], { v2: settings.$guardrailsV2.get(), context: c })
    expect(eligible.map((f) => f.key)).toEqual(['k-made', 'k-own'])
  })
})

describe('SRS-25 AC-15 (D-5) the health findings in the review round', () => {
  const H = (rule, key, extra = {}) => ({
    key, rule, level: 'warning', area: 'duplicates', shapes: [], fix: { text: 'Link them.' }, message: '2 colours are named Accent.',
    subject: { assetType: 'colour', id: 'c1', libraryId: 'f', libraryName: 'this file', name: 'Accent', path: '' }, ...extra,
  })
  const quiet = async () => { present = []; await begin() }

  it('AC-15 (D-5): a new H-4 Warning is sent to the agent in the review round', async () => {
    await quiet()
    const r = await R.endSuggestionTurn({ ...DIRECTOR, health: [H('H-4', 'khealth1')] })
    expect(r.text).toContain('<design-system-findings>')
    expect(r.text).toContain('Colour "Accent" (id c1, this file).')
    expect(r.count).toBe(1)
    expect(r.keys).toEqual(['khealth1'])
    R.commitReview({ turnId: 1 })
    expect(store.wasGiven('conv1', 'khealth1')).toBe(true)
  })

  it('AC-15: a new H-1 Warning starts no review', async () => {
    await quiet()
    expect(await R.endSuggestionTurn({ ...DIRECTOR, health: [H('H-1', 'khealth2')] })).toBeNull()
  })

  it('AC-15: with Send off for H-6 it is not sent', async () => {
    setSwitch(settings, 'H-6', 'warning', 'send', false)
    await quiet()
    expect(await R.endSuggestionTurn({ ...DIRECTOR, health: [H('H-6', 'khealth3')] })).toBeNull()
  })

  it('AC-15: a stopped turn sends nothing', async () => {
    await quiet()
    expect(await R.endSuggestionTurn({ ...DIRECTOR, userStopped: true, health: [H('H-4', 'khealth4')] })).toBeNull()
  })
})

describe('SRS-25 AC-15 (D-5) what drops a health finding while the review is decided', () => {
  const H6 = { key: 'kh6', rule: 'H-6', level: 'warning', area: 'tokens', shapes: [], fix: { text: 'x' }, message: 'a has no value.', subject: { assetType: 'token', id: 't1', libraryId: 'f', libraryName: 'this file', name: 'a', path: 'core' } }
  const end = () => R.endSuggestionTurn({ ...DIRECTOR, health: [H6] })

  it('AC-15: Send turned off during the lint', async () => {
    await begin()
    planned = async (req) => { setSwitch(settings, 'H-6', 'warning', 'send', false); return reply(req) }
    expect(await end()).toBeNull()
  })

  it.each(['ignored', 'dismissed'])('AC-15: %s before the decision', async (where) => {
    await begin()
    store.$beautyFile.set({ ...store.$beautyFile.get(), [where]: { kh6: { rule: 'H-6', reason: 'x' } } })
    expect(await end()).toBeNull()
  })

  it('AC-15: a lint that fails does not lose them', async () => {
    await begin()
    planned = () => Promise.reject(new Error('x'))
    expect((await end()).keys).toEqual(['kh6'])
  })
})
