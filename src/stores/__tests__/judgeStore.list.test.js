// SRS-24 AC-15 (FR-6.5, FR-6.6, FR-6.8): a real judge run of either channel feeds the list. Every request goes to a
// fake decide; fetch is stubbed to throw and asserted never called.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

vi.mock('@/assets/agents/agents', () => ({ agents: [] }))
vi.mock('@/utils/streamingMessageUtils', () => ({ StreamHandler: class {} }))

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const G = await import('@/stores/guardrailRoutingStore')
const { PluginMessageType } = await import('@/types/types')
const { setType, setSwitch } = await import('./guardrailsTestKit')
const J = await import('@/stores/judgeStore')
const R = await import('@/stores/aiReviewStore')
const { cardOfList } = await import('./cardOfList')
const { text } = await import('@/plugin/__tests__/beautyFixtures')
const { createWorld, noul, noNetwork } = await import('./judgeWorld')

let world
let fetchStub
let seq = 0
const run = (channel = 'A') => J.runJudge({
  channel, screenId: 'A', judge: 'luna', route: 'openrouter', context: { medium: 'website', category: '', mood: '' }, nonce: `n${(seq += 1)}`,
})
const entries = () => Object.values(store.$opinionList.get().items)
// SRS-24 FR-11.1: what a person sees of these entries is on the AI review card, of the page they are on
const card = () => {
  const opinion = store.$opinionList.get()
  const items = Object.fromEntries(Object.entries(opinion.items).filter(([, e]) => opinion.pageId === null || e.pageId === null || e.pageId === opinion.pageId))
  return cardOfList({ ...opinion, items }, { file: store.$beautyFile.get(), v2: settings.$guardrailsV2.get() })
}
const listed = () => card().cards.filter((f) => f.level === 'warning').map((f) => f.rule)

beforeEach(() => {
  fetchStub = noNetwork(vi)
  localStorage.clear()
  store.__resetBeautyLint()
  J.__resetJudgeStore()
  R.__resetAiReviews()
  // the pair `structure` fails: the main question says no and the twin says yes
  world = createWorld({ store, J, settings, G }, { findings: { A: [] }, fx: { answers: { structure: { type: 'score', score: 0.4, confidence: 0.9 }, structure_twin: noul(0.9) } } })
})
afterEach(() => {
  expect(fetchStub).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
  store.__resetBeautyLint()
  J.__resetJudgeStore()
})

const post = (type, payload) => window.dispatchEvent(new MessageEvent('message', { data: { type, payload } }))

describe('SRS-24 AC-15 a run feeds the list', () => {
  it('SRS-24 AC-15: a run puts one Warning for its screen in the list', async () => {
    await run()
    expect(entries().map((e) => [e.id, e.level, e.screenName, e.pageId])).toEqual([['A|structure', 'warning', 'Screen A', 'p1']])
    expect(listed()).toEqual(['J:structure'])
  })

  it('SRS-24 AC-15, AC-16: with the Warning kept from the agent at the end of the turn, the list still has it', async () => {
    setSwitch(settings, 'J:structure', 'warning', 'send', false)
    setSwitch(settings, 'J:structure', 'hint', 'end', true) // the rule is asked at the end of the turn; its Warning is not given
    const r = await run('B')
    expect(r.items.filter((i) => i.rule === 'J:structure')).toEqual([])
    expect(listed()).toEqual(['J:structure'])
  })

  it('SRS-24 AC-15: a run after an edit replaces the entry; an ignored one stays out of the list and of the block', async () => {
    await run()
    const first = entries()[0]
    world.tree.children[0].children.push(text('a-new', 40, 200, 80, 10))
    await run()
    expect(entries()[0].key).not.toBe(first.key)
    store.ignoreFinding(card().cards[0], 'not-a-problem')
    world.tree.children[0].children.push(text('a-new2', 40, 250, 80, 10))
    const r = await run()
    expect(listed()).toEqual([])
    expect(r.items).toEqual([])
    expect(r.block).not.toContain('structure')
  })

  it('SRS-24 AC-15: a run that asks only the breakers keeps the pair entry', async () => {
    await run()
    for (const l of ['warning', 'hint']) for (const c of ['show', 'send', 'end']) {
      for (const id of ['proximity', 'structure', 'pragnanz', 'focal_point', 'figure_ground', 'colour', 'similarity', 'engagement', 'craft']) {
        setSwitch(settings, `J:${id}`, l, c, false)
      }
    }
    await run()
    expect(entries().map((e) => e.id)).toEqual(['A|structure'])
  })

  it('SRS-24 AC-15: an aborted run and a run with Opinion switched off before it ends add nothing', async () => {
    const stop = new AbortController()
    stop.abort()
    await J.runJudge({ channel: 'A', screenId: 'A', judge: 'luna', route: 'openrouter', nonce: 'x', signal: stop.signal })
    expect(entries()).toEqual([])
    store.setSuggestionContextProvider(async () => { setType(settings, 'opinion', false); return world.context })
    await run()
    expect(entries()).toEqual([])
  })
})

describe('SRS-24 AC-26, AC-32 the first look feeds the list', () => {
  it('SRS-24 AC-26: a finding question and the kind of screen reach the view', async () => {
    world.setFx({ answers: { placeholder: noul(0.95), screen_kind: { type: 'choice', value: 'form', confidence: 0.9, probabilities: {} } } })
    await run()
    expect(card().cards.map((c) => c.name)).toContain('Placeholder content')
    expect(Object.values(R.$reviewInfo.get())).toEqual([['Judged as: a form.']])
  })

  it('SRS-24 AC-30: with the setting off no inventory question is sent', async () => {
    settings.$describeSeen.set(false)
    try {
      await run()
      expect(world.fx.calls.flatMap((c) => c.names).filter((n) => n.startsWith('has_'))).toEqual([])
      expect(world.fx.calls.flatMap((c) => c.names)).toContain('screen_kind')
    } finally {
      settings.$describeSeen.set(true)
    }
  })
})

describe('SRS-24 AC-15 the run belongs to the file and page it started on (FR-6.6)', () => {
  it('SRS-24 AC-15: a run that ends after another file was opened writes nothing into its list', async () => {
    const running = run()
    store.__reloadBeautyFile('another-file')
    await running
    expect(entries()).toEqual([])
    await run()
    expect(entries()).toHaveLength(1) // the next run, of this file, is recorded
  })

  it('SRS-24 AC-15: also when filechange has arrived and the file id has not changed yet', async () => {
    store.initBeautyLint()
    const running = run()
    post(PluginMessageType.FILE_CHANGE, { event: 'filechange' })
    await running
    expect(entries()).toEqual([])
  })

  it('SRS-24 AC-15: a run whose lint failed keeps the page it started on, from the page message', async () => {
    store.initBeautyLint()
    post(PluginMessageType.PAGE_CHANGE, { pageId: 'p9' })
    world.lintError = new Error('no lint')
    await run()
    expect(entries().map((e) => e.pageId)).toEqual(['p9'])
    post(PluginMessageType.PAGE_CHANGE, { pageId: 'p2' })
    expect(listed()).toEqual([])
  })

  it('SRS-24 AC-15: with no page message yet, from the last lint result', async () => {
    await store.checkAgain()
    world.lintError = new Error('no lint')
    await run()
    expect(entries().map((e) => e.pageId)).toEqual(['p1'])
  })
})
