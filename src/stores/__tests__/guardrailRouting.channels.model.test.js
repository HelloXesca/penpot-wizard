// @covers SRS-20 AC-5, AC-6, AC-7
// SRS-20 model-based test of the routing through the REAL tools and stores (suggestionsFor, fullCheckFor, runBeautyJudge,
// beautyReview, judgeStore, beautyLintStore) with fake deps and no network. Written against
// specs/quint/srs20_guardrails_settings.qnt:
//   inv_drawRouting / inv_requestRouting / inv_endRouting (FR-5.1, FR-5.3, FR-5.9): the lint keys of each delivery are
//        exactly the open findings whose route (oracle, written here from the Quint defs) is on
//   inv_extraTurn (FR-5.4): a review round comes only when something is marked for the end of turn, and on the first end of
//        turn of a fresh turn it comes whenever a lint finding is marked
//   inv_endRouting (FR-5.3): the lint keys of a review round are exactly the open findings whose End route is on (none
//        missing, none extra), and a key given earlier in the turn carries "given earlier, still open" (D-7)
//   inv_requestRouting for beauty-judge (FR-5.9): each line of the block is checked at its printed level against the
//        oracle's request route (own judgements at their outcome's level, a Confirmed note on a B-7 hint as Warning). The
//        reverse (every expected note present) is NOT checked for the judge block, because a note needs the model to answer;
//        it IS checked for check-layout (Send route) and beauty-check (request route)
//   inv_runGate (FR-6.1, FR-6.2, FR-6.3): no decide call while Opinion, Decisions or the key is off; every question asked
//        belongs to a rule that runs (or is a check of a running lint rule, a calm or typicality question); a lint request
//        lists only running rules; at most 8 requests in one run
// Bounds: 200 seeds x 12 steps, three lint findings (B-1 warning, B-6 hint, B-7 hint) on screen A. A passing bounded
// check is evidence, not proof.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

// SRS-20 FR-7: these tests are not about pictures; the picture path would load lookAtTool and leave timers behind
vi.mock('@/utils/guardrailPicture', async (orig) => ({ ...(await orig()), guardrailPictureFor: async () => ({}) }))
vi.mock('@/assets/agents/agents', () => ({ agents: [] }))
vi.mock('@/utils/streamingMessageUtils', () => ({ StreamHandler: class {} }))

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const G = await import('@/stores/guardrailRoutingStore')
const { setType, setSwitch } = await import('./guardrailsTestKit')
const J = await import('@/stores/judgeStore')
const { $activeConversationId } = await import('@/stores/activeConversationStore')
const { resetTurnBudget } = await import('@/stores/turnBudget')
await import('@/stores/agentsStore')
const R = await import('./../beautyReview')
const { runBeautyJudge } = await import('@/assets/tools/judgeTools')
const { suggestionsFor, fullCheckFor } = await import('@/assets/tools/beautyTools')
const { ClientQueryType } = await import('@/types/types')
const { rng } = await import('@/plugin/__tests__/beautyFixtures')
const { createWorld, balanceFinding, choice, noul, noNetwork, keysOf } = await import('./judgeWorld')
const { ruleById } = await import('@/utils/guardrailRules')
const { QUESTION_SET } = await import('@/assets/judgeQuestions')
const { BREAKER_TEXT, PAIR_TEXT } = await import('@/utils/judgeBlock')

const SEEDS = 200
const STEPS = 12
const DIRECTOR = { outcome: 'done', userStopped: false, directorId: 'dir', directorCanDismiss: true }
const FIVE = ['B-1', 'B-6', 'B-7', 'J:overlap', 'J:structure']
const LIVE = { 'B-1': [['send', 'warning'], ['end', 'warning'], ['show', 'warning']], 'B-6': [['send', 'warning'], ['end', 'warning'], ['show', 'warning'], ['send', 'hint'], ['end', 'hint'], ['show', 'hint']], 'B-7': [['send', 'hint'], ['end', 'hint'], ['show', 'hint'], ['send', 'warning'], ['end', 'warning'], ['show', 'warning']], 'J:overlap': [['send', 'issue'], ['end', 'issue'], ['show', 'issue'], ['send', 'hint'], ['end', 'hint'], ['show', 'hint']], 'J:structure': [['send', 'warning'], ['end', 'warning'], ['show', 'warning'], ['send', 'hint'], ['end', 'hint'], ['show', 'hint']] }

// ---- the oracle, from the Quint defs (reading the settings back through the stores' public values, not guardrailRouting.js)
const sw = (v2, r, l, c) => {
  const rule = ruleById(r)
  const x = v2.rules?.[r]?.[l]?.[c]
  return typeof x === 'boolean' ? x : rule.defaults[l][c]
}
const tyOn = (v2, t) => (typeof v2.types?.[t]?.on === 'boolean' ? v2.types[t].on : true)
const active = (v2, r) => ruleById(r).reports.some((l) => ['show', 'send', 'end'].some((c) => sw(v2, r, l, c)))
const typeOkO = (v2, r, l) => tyOn(v2, ruleById(r).type) && (!ruleById(r).confirmed.includes(l) || tyOn(v2, 'opinion'))
const route = { draw: (v2, r, l) => typeOkO(v2, r, l) && sw(v2, r, l, 'send'), req: (v2, r, l) => typeOkO(v2, r, l) && active(v2, r), end: (v2, r, l) => typeOkO(v2, r, l) && sw(v2, r, l, 'end') }

let fetchStub
beforeEach(() => { fetchStub = noNetwork(vi) })
afterEach(() => {
  expect(fetchStub).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
  store.__resetBeautyLint()
  R.__resetBeautyReview()
  J.__resetJudgeStore()
})

async function playSeed(seed, seen) {
  const rnd = rng(seed)
  const pick = (xs) => xs[Math.floor(rnd() * xs.length)]
  store.__resetBeautyLint()
  R.__resetBeautyReview()
  J.__resetJudgeStore()
  resetTurnBudget()
  $activeConversationId.set('conv1')
  let turn = 0
  const givenInTurn = new Set() // lint keys given to the agent earlier in this turn
  let fresh = true // no delivery and no end of turn yet in this turn
  let changes = { rootTurnId: 'none', pageId: 'p1', changedIds: [], createdIds: [], parentIds: [], global: false, reasons: [], overflow: false }
  R.__setReviewTransport(async (type) => (type === ClientQueryType.GET_TURN_CHANGES ? { success: true, payload: changes } : { success: false }))
  const answers = pick([{ balance: choice('heavy_left') }, { overlap: noul(0.95), balance: choice('heavy_left') }, { overlap: noul(0.95), structure: noul(0.05) }, {}])
  const decided = []
  const world = createWorld({ store, J, settings, G }, {
    provider: false,
    findings: { A: [balanceFinding('A', { rule: 'B-1', level: 'warning' }), balanceFinding('A', { rule: 'B-6', level: 'hint' }), balanceFinding('A')] },
    fx: { answers, failOn: (c) => { decided.push({ names: c.names, ...(c.gate ?? {}) }); return null } },
  })
  R.installBeautyReview()
  const v2 = () => settings.$guardrailsV2.get()
  const gateOpen = () => tyOn(v2(), 'opinion') && settings.$decisionsEnabled.get() && world.route.available === true
  const setCtx = () => { changes = { ...changes, changedIds: ['a1'], createdIds: ['A'] } }
  const lintKeysOf = (text) => keysOf(text).filter((k) => k.startsWith('k'))
  const keysFor = (pred) => new Set(world.findings.A.filter((f) => pred(f.rule, f.level)).map((f) => f.key))

  const actions = {
    toggle() {
      const k = pick(['lint', 'opinion', 'switch', 'switch', 'switch', 'decisions', 'key'])
      if (k === 'lint' || k === 'opinion') setType(settings, k, !tyOn(v2(), k))
      else if (k === 'decisions') settings.$decisionsEnabled.set(!settings.$decisionsEnabled.get())
      else if (k === 'key') world.route = world.route.available ? { available: false, route: null, needs: 'openrouter' } : { available: true, route: 'openrouter', needs: null }
      else {
        const id = pick(FIVE)
        const [c, l] = pick(LIVE[id])
        setSwitch(settings, id, l, c, !sw(v2(), id, l, c))
      }
    },
    async userSend() {
      turn += 1
      changes = { ...changes, rootTurnId: R.rootTurnIdFor(turn), changedIds: [], createdIds: [] }
      await R.beginSuggestionTurn({ turnId: turn, conversationId: 'conv1' })
      resetTurnBudget()
      setCtx()
      fresh = true
      givenInTurn.clear()
    },
    async checkLayout() {
      fresh = false
      const r = await suggestionsFor({}, {})
      if (r.off) return
      const got = new Set(lintKeysOf(r.text))
      for (const k of got) givenInTurn.add(k)
      const want = keysFor(route.draw.bind(null, v2()))
      for (const k of got) expect(want.has(k), `seed ${seed}: inv_drawRouting gave ${k}`).toBe(true)
      for (const k of want) if (!store.$beautyFile.get().dismissed[k] && !got.has(k) && r.more === 0) expect(got.has(k), `seed ${seed}: inv_drawRouting missed ${k}`).toBe(true)
      if (want.size && want.size < world.findings.A.length) seen.drawHeld += 1
    },
    async beautyCheck() {
      fresh = false
      const r = await fullCheckFor({}, {})
      if (r.off) return
      const got = new Set(lintKeysOf(r.text))
      for (const k of got) givenInTurn.add(k)
      const want = keysFor(route.req.bind(null, v2()))
      for (const k of got) expect(want.has(k), `seed ${seed}: inv_requestRouting gave ${k}`).toBe(true)
      for (const k of want) if (!store.$beautyFile.get().dismissed[k]) expect(got.has(k), `seed ${seed}: inv_requestRouting missed ${k}`).toBe(true)
      if (got.size && [...got].some((k) => world.findings.A.find((f) => f.key === k).level === 'hint' && !sw(v2(), world.findings.A.find((f) => f.key === k).rule, 'hint', 'send'))) seen.hintOnRequest += 1
    },
    async beautyJudge() {
      fresh = false
      const before = decided.length
      const open = gateOpen()
      const r = await runBeautyJudge({ shapeId: 'A', medium: 'website' }, {})
      expect(r.success).toBe(true)
      const mine = decided.slice(before)
      if (!open) expect(mine.length, `seed ${seed}: inv_runGate decide while the gate is closed`).toBe(0)
      else if (mine.length) seen.judged += 1
      for (const call of mine) for (const n of call.names) checkQuestion(n)
      expect(mine.length, `seed ${seed}: at most 8 requests`).toBeLessThanOrEqual(8)
      if (typeof r.payload?.judgements === 'string') {
        for (const line of r.payload.judgements.split('\n')) {
          const m = line.match(/^- \[([jk][0-9a-z]+)\] .*? \((Issue|Warning|Hint)[,)]/)
          if (!m) continue
          seen.judgeLines += 1
          if (m[1].startsWith('j')) seen.ownLines += 1
          const level = m[2].toLowerCase()
          const f = world.findings.A.find((x) => x.key === m[1])
          if (f) expect(route.req(v2(), f.rule, level), `seed ${seed}: inv_requestRouting note ${f.rule} at ${level}`).toBe(true)
          else {
            const q = [...Object.entries(BREAKER_TEXT), ...Object.entries(PAIR_TEXT)].find(([, t]) => line.includes(t.flags ?? t.fail) || line.includes(t.ask))
            expect(q, `seed ${seed}: own line ${line.slice(0, 60)}`).toBeTruthy()
            expect(route.req(v2(), `J:${q[0]}`, level), `seed ${seed}: inv_requestRouting J:${q[0]} at ${level}`).toBe(true)
          }
          if (f && f.level === 'hint' && level === 'warning') expect(route.req(v2(), f.rule, 'warning'), `seed ${seed}: confirmed note of a hint needs the Warning route`).toBe(true)
        }
      }
    },
    async turnEnd() {
      const before = decided.length
      const open = gateOpen()
      const wasFresh = fresh
      fresh = false
      const r = await R.endSuggestionTurn({ ...DIRECTOR, turnId: turn })
      const mine = decided.slice(before)
      if (!open) expect(mine.length, `seed ${seed}: inv_runGate decide while the gate is closed (end of turn)`).toBe(0)
      for (const call of mine) for (const n of call.names) checkQuestion(n)
      const lintEnd = world.findings.A.some((f) => route.end(v2(), f.rule, f.level) && !store.$beautyFile.get().dismissed[f.key])
      const opinionEnd = open && ['J:overlap', 'J:structure'].some((id) => ruleById(id).reports.some((l) => route.end(v2(), id, l))) || (open && route.end(v2(), 'B-7', 'warning'))
      if (r) {
        seen.reviews += 1
        const wantEnd = keysFor(route.end.bind(null, v2()))
        const gotEnd = new Set(lintKeysOf(String(r.text)))
        if (gotEnd.size) seen.endKeys += 1
        for (const k of gotEnd) expect(wantEnd.has(k) && !store.$beautyFile.get().dismissed[k], `seed ${seed}: inv_endRouting extra ${k}`).toBe(true)
        for (const k of wantEnd) if (!store.$beautyFile.get().dismissed[k]) expect(gotEnd.has(k), `seed ${seed}: inv_endRouting missing ${k}`).toBe(true)
        for (const line of String(r.text).split('\n')) {
          const m = line.match(/^- \[(k[0-9a-z]+)\]/)
          if (m && givenInTurn.has(m[1])) seen.tagged += 1
          if (m && givenInTurn.has(m[1])) expect(line, `seed ${seed}: D-7 tag`).toContain('given earlier, still open')
        }
        expect(lintEnd || opinionEnd, `seed ${seed}: inv_extraTurn a review round with nothing marked for the end of turn`).toBe(true)
        if (rnd() < 0.7) R.commitReview({ turnId: turn }); else R.cancelReview({ turnId: turn })
      } else if (lintEnd && wasFresh && tyOn(v2(), 'lint')) {
        expect(r, `seed ${seed}: inv_extraTurn a lint finding is marked for the end of turn and no review round came`).not.toBe(null)
      }
    },
  }
  const QUESTIONS = new Set([...QUESTION_SET.breakers.map((b) => b.id), ...QUESTION_SET.main.map((m) => m.id), ...QUESTION_SET.main.map((m) => m.twin?.id).filter(Boolean)])
  function checkQuestion(name) {
    if (!QUESTIONS.has(name)) return // calm, typicality, J-3 checks and rewordings are asked for rules that run
    const base = name.replace(/_twin$/, '')
    const id = `J:${base}`
    if (ruleById(id)) expect(active(v2(), id) && tyOn(v2(), 'opinion'), `seed ${seed}: inv_runGate asked ${name} of a rule that does not run`).toBe(true)
  }

  let seenLints = 0
  await actions.userSend()
  seenLints = world.lints.length
  for (let step = 0; step < STEPS; step += 1) {
    const name = pick(['toggle', 'toggle', 'toggle', 'userSend', 'checkLayout', 'checkLayout', 'beautyCheck', 'beautyJudge', 'beautyJudge', 'turnEnd', 'turnEnd'])
    await actions[name]()
    // inv_runGate: a lint request lists only lint rules that run (the baseline lint of beginSuggestionTurn, with a read budget, compares keys over every rule)
    for (const req of world.lints.slice(seenLints)) if (req.rules && (req.readBudgetMs === undefined || req.row)) for (const id of ['B-1', 'B-6', 'B-7']) if (req.rules.includes(id)) expect(tyOn(v2(), 'lint') && active(v2(), id), `seed ${seed}: inv_runGate lint request lists ${id}`).toBe(true)
    seenLints = world.lints.length
  }
}

describe('SRS-20 AC-5, AC-6, AC-7 routing through the real tools and stores against the Quint model', () => {
  it(`SRS-20 AC-5: ${SEEDS} seeds x ${STEPS} steps keep inv_drawRouting, inv_requestRouting, inv_extraTurn, inv_runGate`, async () => {
    const seen = { drawHeld: 0, hintOnRequest: 0, judged: 0, reviews: 0, endKeys: 0, judgeLines: 0, ownLines: 0, tagged: 0 }
    for (let seed = 1; seed <= SEEDS; seed += 1) await playSeed(seed, seen)
    expect(seen.drawHeld).toBeGreaterThan(0)
    expect(seen.hintOnRequest).toBeGreaterThan(0)
    expect(seen.judged).toBeGreaterThan(0)
    expect(seen.reviews).toBeGreaterThan(0)
    expect(seen.endKeys).toBeGreaterThan(0)
    expect(seen.judgeLines).toBeGreaterThan(0)
    expect(seen.ownLines).toBeGreaterThan(0)
    expect(seen.tagged).toBeGreaterThan(0)
  }, 180000)
})
