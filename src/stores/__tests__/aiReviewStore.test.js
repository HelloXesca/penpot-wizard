// SRS-24 FR-10 (AC-40, AC-43, AC-44, AC-50, AC-51): the AI review records, from a real judge run to the stored chat.
// Every request goes to a fake decide; fetch is stubbed to throw and asserted never called.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

vi.mock('@/assets/agents/agents', () => ({ agents: [] }))
vi.mock('@/utils/streamingMessageUtils', () => ({ StreamHandler: class {} }))
const cascade = vi.hoisted(() => ({ throws: false }))
vi.mock('@/utils/judgeCascade', async (original) => {
  const real = await original()
  return { ...real, runCascade: (a) => (cascade.throws ? Promise.reject(new Error('boom')) : real.runCascade(a)) }
})

const cards = vi.hoisted(() => ({ off: false }))
vi.mock('@/stores/aiReviewStore', async (original) => {
  const real = await original()
  return { ...real, beginReview: (a) => (cards.off ? null : real.beginReview(a)) }
})

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const G = await import('@/stores/guardrailRoutingStore')
const R = await import('@/stores/aiReviewStore')
const A = await import('@/stores/activeConversationStore')
const J = await import('@/stores/judgeStore')
const tools = await import('@/assets/tools/judgeTools')
const { resetTurnBudget, takeTurnBudget } = await import('@/stores/turnBudget')
const { $fileSkills } = await import('@/stores/fileSkillsStore')
const { changedTag } = await import('@/utils/aiReview')
const { reviewCardView } = await import('@/utils/aiReviewView')
const { convertMessagesForAgent } = await import('@/utils/messagesForAgentUtils')
const { loadMessagesFromStorage } = await import('@/utils/messagesStorageUtils')
const { $conversationsMetadata } = await import('@/stores/conversationsMetadataStore')
const { PluginMessageType } = await import('@/types/types')
const { CONTENT_SAVE } = await import('@/utils/beautyEvents')
const { pic } = await import('@/utils/__tests__/judgeCascadeFixtures')
const { pairRow } = await import('@/utils/__tests__/judgeBlockFixtures')
const { setType, setSwitch } = await import('./guardrailsTestKit')
const { createWorld, noul, noNetwork } = await import('./judgeWorld')

// the pair `structure` fails: the main question says no and the twin says yes
const ANSWERS = { structure: { type: 'score', score: 0.4, confidence: 0.9 }, structure_twin: noul(0.9) }
let world
let fetchStub
let seq = 0
const setup = (fx = {}) => {
  world = createWorld({ store, J, settings, G }, { findings: { A: [] }, fx: { answers: ANSWERS, ...fx } })
}
const run = (over = {}) => J.runJudge({
  channel: 'A', screenId: 'A', screenName: 'Screen A', judge: 'luna', route: 'openrouter', conversationId: 'conv1',
  context: { medium: 'website', category: '', mood: '' }, nonce: `n${(seq += 1)}`, ...over,
})
const records = () => R.$chatReviews.get().map((c) => c.record)
const pending = () => R.$pendingReviews.get()
const say = (role, content = role, over = {}) => A.addMessageToActive({ role, content, ...over })
const stored = (conv = 'conv1') => loadMessagesFromStorage(conv)
const post = (type, payload) => window.dispatchEvent(new MessageEvent('message', { data: { type, payload } }))
const open = (id) => { A.$activeConversationId.set(id); A.$activeConversationMessages.set(loadMessagesFromStorage(id)) }
/** Holds a run after its cascade, before its record is completed. */
const hold = () => {
  let release
  const reached = new Promise((at) => {
    store.setSuggestionContextProvider(() => new Promise((res) => { release = () => res(world.context); at() }))
  })
  return { reached, release: () => release() }
}

beforeEach(() => {
  fetchStub = noNetwork(vi)
  localStorage.clear()
  store.__resetBeautyLint()
  J.__resetJudgeStore()
  R.__resetAiReviews()
  resetTurnBudget()
  cascade.throws = false
  cards.off = false
  open('conv1')
  setup()
})
afterEach(() => {
  expect(fetchStub).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
  store.__resetBeautyLint()
  J.__resetJudgeStore()
})

describe('SRS-24 AC-40 one record for every run that starts', () => {
  it('SRS-24 AC-40: channel A makes one pending record with its toolCallId, asked for', async () => {
    await run({ toolCallId: 'call1' })
    expect(pending()).toHaveLength(1)
    expect(pending()[0]).toMatchObject({ toolCallId: 'call1', auto: false, status: 'finished', screenName: 'Screen A', conversationId: 'conv1' })
    expect(pending()[0].items.map((i) => i.question)).toEqual(['structure'])
  })

  it('SRS-24 AC-40: channel B makes one that ran by itself, on the last visible message', async () => {
    say('user')
    const last = say('assistant')
    say('user', 'hidden', { hidden: true })
    setSwitch(settings, 'J:structure', 'warning', 'end', true) // so the end of the turn asks it
    await run({ channel: 'B', toolCallId: 'ignored' })
    expect(pending()).toEqual([])
    expect(R.$chatReviews.get().map((c) => c.messageId)).toEqual([last])
    expect(records()[0]).toMatchObject({ auto: true, toolCallId: null, status: 'finished' })
    expect(stored()[1].aiReviews[0].status).toBe('finished')
    expect(stored()).toHaveLength(3) // no message is added
  })

  it('SRS-24 AC-40: a refused beauty-judge call makes none, a run one', async () => {
    setup({ answers: {} }) // nothing given, so the tool takes no picture of parts
    const call = (shapeId) => tools.runBeautyJudge({ shapeId, medium: 'website' }, { toolCallId: `t-${shapeId}` })
    expect((await call('loose')).payload.refused).toBe('not-a-screen')
    world.route = { available: false, route: null, needs: 'OpenRouter' }
    expect((await call('A')).payload.refused).toBe('key')
    world.route = { available: true, route: 'openrouter', needs: null }
    while (takeTurnBudget('judgeRuns') === null) { /* use the budget up */ }
    expect((await call('A')).payload.refused).toBe('limit')
    expect(records()).toEqual([])
    resetTurnBudget()
    await call('A')
    expect(records().map((r) => r.toolCallId)).toEqual(['t-A'])
  })

  it('SRS-24 AC-40: every exit of runJudge ends its record', async () => {
    const stop = new AbortController()
    stop.abort()
    const exits = [
      ['done', () => run(), { status: 'finished' }],
      ['failed', () => { setup({ failOn: () => new Error('no') }); return run() }, { status: 'failed', failure: 'error' }],
      ['aborted', () => { return run({ signal: stop.signal }) }, { status: 'stopped', reason: 'stopped' }],
      ['switched off', () => { return run({ stillWanted: () => false }) }, { status: 'stopped' }],
      ['dropped after the run', () => {
        store.setSuggestionContextProvider(async () => { setType(settings, 'opinion', false); return world.context })
        return run()
      }, { status: 'stopped', reason: 'stopped' }],
      ['a throw in the cascade', () => { cascade.throws = true; return run() }, { status: 'failed', failure: 'error' }],
    ]
    for (const [name, go, want] of exits) {
      R.__resetAiReviews()
      J.__resetJudgeStore()
      cascade.throws = false
      setup()
      await go()
      expect(records(), name).toHaveLength(1)
      expect(records()[0], name).toMatchObject(want)
      if (want.status !== 'finished') expect(records()[0].items, name).toEqual([])
    }
  })

  it('SRS-24 AC-40: a record that ends after its message was stored (Stop) is updated in the atom and in storage', async () => {
    const held = hold()
    const stop = new AbortController()
    const done = run({ signal: stop.signal })
    await held.reached
    const id = say('assistant')
    expect(records()[0].status).toBe('running')
    stop.abort()
    held.release()
    await done
    expect(pending()).toEqual([])
    expect(R.$chatReviews.get()).toEqual([{ messageId: id, record: expect.objectContaining({ status: 'stopped' }) }])
    expect(stored()[0].aiReviews[0].status).toBe('stopped')
  })

  it('SRS-24 AC-40: it is also updated when another chat is active', async () => {
    const held = hold()
    const done = run()
    await held.reached
    say('assistant')
    open('conv2')
    say('user')
    held.release()
    await done
    expect(records()).toEqual([])
    expect(stored('conv1')[0].aiReviews[0].status).toBe('finished')
    expect(stored('conv2')[0]).not.toHaveProperty('aiReviews')
  })

  it('SRS-24 AC-40: a deleted chat is not written again', async () => {
    const held = hold()
    const done = run()
    await held.reached
    say('assistant')
    open('conv2')
    localStorage.removeItem('messages_v2_conv1')
    held.release()
    await done
    expect(localStorage.getItem('messages_v2_conv1')).toBeNull()
  })

  it('SRS-24 AC-40: after a handoff the record goes to the next assistant message of its chat, not to another chat', async () => {
    await run()
    say('user')
    open('conv2')
    say('assistant')
    expect(stored('conv2')[0]).not.toHaveProperty('aiReviews')
    expect(pending()).toHaveLength(1)
    open('conv1')
    const id = say('assistant')
    expect(pending()).toEqual([])
    expect(R.$chatReviews.get().map((c) => c.messageId)).toEqual([id])
  })
})

describe('SRS-24 AC-44 when the picture was taken', () => {
  it('SRS-24 AC-44: the time is taken before the picture is requested, so an edit while it is made tags the card', async () => {
    store.initBeautyLint()
    J.__setJudgeDeps({
      ...world.fx.deps,
      picture: async (arg) => {
        await new Promise((r) => setTimeout(r, 2))
        post(CONTENT_SAVE)
        return pic(arg.shapeId)
      },
    })
    await run()
    const record = records()[0]
    expect(record.pictureAt).toBeLessThan(store.$designWatch.get().lastEditAt)
    expect(changedTag(record, R.$reviewWatch.get())).toBe('changed')
  })

  it('SRS-24 AC-44: without an edit there is no tag', async () => {
    await run()
    expect(changedTag(records()[0], R.$reviewWatch.get())).toBeNull()
  })

  it('SRS-24 AC-41: cut comes from the picture, also for an aborted run', async () => {
    const stop = new AbortController()
    J.__setJudgeDeps({ ...world.fx.deps, picture: async (arg) => pic(arg.shapeId, { cut: true }), decide: async () => { stop.abort(); throw new Error('stopped') } })
    await run({ signal: stop.signal })
    expect(records()[0]).toMatchObject({ status: 'stopped', cut: true, pictureAt: expect.any(Number) })
  })

  it('SRS-24 AC-44: the first file id after init adopts the records started without one; a filechange does not', async () => {
    $fileSkills.set({ ...$fileSkills.get(), fileId: null })
    store.initBeautyLint()
    store.$designWatch.set({ epoch: 0, lastEditAt: 0 })
    await run()
    say('assistant')
    await run()
    $fileSkills.set({ ...$fileSkills.get(), fileId: 'file1' })
    expect(records().map((r) => [r.fileId, r.epoch])).toEqual([['file1', 1], ['file1', 1]])
    expect(stored()[0].aiReviews[0].fileId).toBe('file1')

    R.__resetAiReviews()
    post(PluginMessageType.FILE_CHANGE, { event: 'filechange' })
    store.__resetBeautyLint()
    setup()
    await run({ conversationId: 'conv3' })
    store.initBeautyLint()
    $fileSkills.set({ ...$fileSkills.get(), fileId: 'file2' })
    expect(pending()[0].fileId).toBeNull()
  })
})

describe('SRS-24 AC-50 the stored chat', () => {
  it('SRS-24 AC-50: the next assistant message takes the pending records, stores them and gives them back after a load', async () => {
    await run({ toolCallId: 'c1' })
    say('user')
    expect(pending()).toHaveLength(1)
    const id = say('assistant')
    expect(pending()).toEqual([])
    expect(stored()[1].aiReviews.map((r) => r.toolCallId)).toEqual(['c1'])
    A.clearActiveConversation()
    expect(records()).toEqual([])
    A.loadActiveConversation('conv1')
    expect(R.$chatReviews.get()).toEqual([{ messageId: id, record: expect.objectContaining({ toolCallId: 'c1', status: 'finished' }) }])
  })

  it('SRS-24 AC-50: a message stored before this version loads', () => {
    localStorage.setItem('messages_v2_old', JSON.stringify([{ id: 'm', role: 'assistant', content: 'x', timestamp: new Date(0).toISOString() }]))
    A.loadActiveConversation('old')
    expect(records()).toEqual([])
    expect(A.getActiveMessages()[0]).not.toHaveProperty('aiReviews')
  })

  it('SRS-24 AC-43: the second review of a screen carries from the stored first one, also after a reload', async () => {
    await run()
    say('assistant')
    A.clearActiveConversation()
    A.loadActiveConversation('conv1')
    for (const level of ['warning', 'hint']) for (const column of ['show', 'send', 'end']) setSwitch(settings, 'J:structure', level, column, false)
    J.__resetJudgeStore()
    setup({ answers: {} })
    for (const level of ['warning', 'hint']) for (const column of ['show', 'send', 'end']) setSwitch(settings, 'J:structure', level, column, false)
    await run()
    expect(records()).toHaveLength(2)
    expect(records()[1].items).toEqual([expect.objectContaining({ question: 'structure', carried: true })])
    expect(records()[1].items[0].at).toBe(records()[0].items[0].at)
  })
})

describe('SRS-24 AC-51 what a model gets is as before', () => {
  it('SRS-24 AC-51: runJudge returns the same text, block, given and summary with and without a card', async () => {
    const parts = (r) => JSON.stringify([r.text, r.block, r.given, r.summary])
    const withCard = await run({ nonce: 'same' })
    expect(records()).toHaveLength(1)
    J.__resetJudgeStore()
    R.__resetAiReviews()
    setup()
    cards.off = true
    const without = await run({ nonce: 'same' })
    expect(records()).toEqual([])
    expect(withCard.block).toContain('structure')
    expect(parts(without)).toBe(parts(withCard))
  })

  it('SRS-24 AC-51: the messages for the agent and for the summary do not hold the reviews', async () => {
    await run()
    say('user', 'check it')
    say('assistant', 'done')
    const messages = A.getActiveMessages()
    expect(messages[1].aiReviews).toHaveLength(1)
    const bare = messages.map((m) => {
      const copy = { ...m }
      delete copy.aiReviews
      return copy
    })
    expect(convertMessagesForAgent(messages)).toEqual(convertMessagesForAgent(bare))
    // the lines generateConversationSummary builds
    const lines = (list) => list.map((m) => `${m.role}: ${m.content}`).join('\n')
    expect(lines(messages)).toBe(lines(bare))
  })

  it('SRS-24 AC-51: the beauty-judge payload and what the model gets of it have no review field', async () => {
    setup({ answers: {} }) // nothing given, so the tool takes no picture of parts
    const r = await tools.runBeautyJudge({ shapeId: 'A', medium: 'website' }, { toolCallId: 't1' })
    expect(Object.keys(r.payload).sort()).toEqual(['cached', 'cost', 'count', 'judge', 'judgements', 'more', 'picture', 'requests', 'status'])
    const model = JSON.stringify(tools.judgeToModelOutput({ toolCallId: 't1', output: r }))
    expect(model).not.toMatch(/aiReview|rv_/)
  })
})

describe('SRS-24 review round 1', () => {
  it('SRS-24 AC-40 FR-10.13: a late patch over the storage threshold deletes no chat, the open one included', async () => {
    const { $conversationsMetadata } = await import('@/stores/conversationsMetadataStore')
    const held = hold()
    const done = run()
    await held.reached
    say('assistant')
    open('conv2')
    say('user')
    $conversationsMetadata.set([{ id: 'conv1', createdAt: new Date(0) }, { id: 'conv2', createdAt: new Date(1) }])
    localStorage.setItem('filler', 'x'.repeat(2_200_000)) // over what the old 80% rule allowed (SRS-33)
    held.release()
    await done
    expect(stored('conv2')).toHaveLength(1)
    expect(stored('conv1')[0].aiReviews[0].status).toBe('finished')
    $conversationsMetadata.set([])
  })

  it('SRS-24 AC-40: when a patch does not fit, the old stored message stays and no chat is deleted', async () => {
    const { $conversationsMetadata } = await import('@/stores/conversationsMetadataStore')
    const held = hold()
    const done = run()
    await held.reached
    say('assistant')
    open('conv2')
    say('user')
    $conversationsMetadata.set([{ id: 'conv1', createdAt: new Date(0) }, { id: 'conv2', createdAt: new Date(1) }])
    const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError') })
    held.release()
    await done
    full.mockRestore()
    expect(stored('conv2')).toHaveLength(1)
    expect(stored('conv1')[0].aiReviews[0].status).toBe('running')
    $conversationsMetadata.set([])
  })

  it('SRS-24 AC-44: a card tagged as changed keeps the tag when the first file id arrives', async () => {
    $fileSkills.set({ ...$fileSkills.get(), fileId: null })
    store.initBeautyLint()
    store.$designWatch.set({ epoch: 0, lastEditAt: 0 })
    await run()
    await new Promise((r) => setTimeout(r, 2))
    post(CONTENT_SAVE)
    expect(changedTag(records()[0], R.$reviewWatch.get())).toBe('changed')
    $fileSkills.set({ ...$fileSkills.get(), fileId: 'file1' })
    expect(records()[0].fileId).toBe('file1')
    expect(changedTag(records()[0], R.$reviewWatch.get())).toBe('changed')
  })

  it('SRS-24 AC-44: a running review is tagged by an edit after its picture', async () => {
    store.initBeautyLint()
    const held = hold()
    const done = run()
    await held.reached
    expect(records()[0]).toMatchObject({ status: 'running', pictureAt: expect.any(Number) })
    await new Promise((r) => setTimeout(r, 2))
    post(CONTENT_SAVE)
    expect(changedTag(records()[0], R.$reviewWatch.get())).toBe('changed')
    held.release()
    await done
    expect(changedTag(records()[0], R.$reviewWatch.get())).toBe('changed')
  })

  it('SRS-24 AC-40 FR-12.5: a run announces its end exactly once', async () => {
    const said = []
    const off = R.$reviewAnnouncement.listen((a) => said.push(a))
    await run()
    off()
    expect(said.map((a) => [a.id, a.status])).toEqual([[records()[0].id, 'finished']])
  })

  it('SRS-24 AC-43: a failed review between two finished ones does not lose the carried and unconfirmed findings', async () => {
    const off = (ids) => {
      for (const id of ids) for (const level of ['warning', 'hint']) for (const column of ['show', 'send', 'end']) setSwitch(settings, `J:${id}`, level, column, false)
    }
    const again = (fx) => { J.__resetJudgeStore(); resetTurnBudget(); setup(fx) }
    again({ answers: { ...ANSWERS, colour: { type: 'score', score: 0.4, confidence: 0.9 }, colour_twin: noul(0.9) } })
    await run()
    const first = records()[0].items.map((i) => i.question).sort()
    expect(first).toEqual(['colour', 'structure'])
    again({ failOn: () => new Error('no') })
    await run()
    expect(records()[1].status).toBe('failed')
    // colour is not asked any more, structure gets no usable answer
    const unsure = null // asked and replied, with nothing to use
    again({ answers: Object.fromEntries(['', '__r1', '__r2'].flatMap((n) => [[`structure${n}`, unsure], [`structure_twin${n}`, unsure]])) })
    off(['colour'])
    await run()
    const items = Object.fromEntries(records()[2].items.map((i) => [i.question, i]))
    expect(items.colour).toMatchObject({ carried: true })
    expect(items.structure).toMatchObject({ unconfirmed: true })
  })
})

describe('SRS-24 review round 2: a late save that does not fit', () => {
  const view = (record = records()[0]) => reviewCardView(record, {
    latest: true, lastOfScreen: true, watch: R.$reviewWatch.get(), file: store.$beautyFile.get(), v2: settings.$guardrailsV2.get(),
  })
  const metadata = async (ids) => {
    const { $conversationsMetadata } = await import('@/stores/conversationsMetadataStore')
    $conversationsMetadata.set(ids.map((id, i) => ({ id, createdAt: new Date(i) })))
    return $conversationsMetadata
  }
  /** Storage takes no more of chat 1 while `full()` says so. */
  const fill = (full) => {
    const real = localStorage.setItem.bind(localStorage)
    return vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
      if (key === 'messages_v2_conv1' && full()) throw new DOMException('full', 'QuotaExceededError')
      real(key, value)
    })
  }
  /** A review of conv1 that is on its message and still running, while conv2 is the open chat. */
  const lateReview = async () => {
    const held = hold()
    const done = run()
    await held.reached
    say('assistant')
    expect(view().state).toBe('running')
    open('conv2')
    say('user')
    return async () => { held.release(); await done }
  }

  it('SRS-24 AC-50, AC-40: full only at the end: an older chat goes, the finished review is saved, the written and the open chat stay', async () => {
    localStorage.setItem('messages_v2_older', JSON.stringify([]))
    localStorage.setItem('messages_v2_newer', JSON.stringify([]))
    const end = await lateReview()
    const list = await metadata(['conv2', 'conv1', 'older', 'newer']) // the open and the written one are the oldest
    const full = fill(() => localStorage.getItem('messages_v2_older') !== null)
    await end()
    full.mockRestore()
    expect(stored('conv1')[0].aiReviews[0].status).toBe('finished')
    expect(localStorage.getItem('messages_v2_older')).toBeNull()
    expect(localStorage.getItem('messages_v2_newer')).not.toBeNull()
    expect(stored('conv2')).toHaveLength(1)
    expect(list.get().map((c) => c.id)).toEqual(['conv2', 'conv1', 'newer'])
    list.set([])
  })

  it('SRS-24 AC-50, AC-40: full with nothing to delete: back in the chat it says "Review stopped", never "Reviewing this screen"', async () => {
    const end = await lateReview()
    const list = await metadata(['conv1', 'conv2'])
    const full = fill(() => true)
    await end()
    expect(full.mock.calls.filter(([key]) => key === 'messages_v2_conv1')).toHaveLength(1) // the write, and no retry because nothing was removed
    full.mockRestore()
    open('conv1')
    expect(records()[0].status).toBe('running') // the old stored message stays
    expect(view()).toMatchObject({ state: 'stopped', note: 'Review stopped' })
    expect(stored('conv2')).toHaveLength(1)
    list.set([])
  })

  it('SRS-24 AC-50: after a reload a record stored as running reads as stopped', async () => {
    const held = hold()
    const done = run()
    await held.reached
    say('assistant')
    const record = stored()[0].aiReviews[0]
    held.release()
    await done
    R.__resetAiReviews()
    expect(view(record).state).toBe('stopped')
  })

  it('SRS-24 AC-40: no frame of a run shows "stopped" before its final record', async () => {
    const seen = []
    const offs = [R.$chatReviews, R.$reviewWatch].map((a) => a.listen(() => {
      for (const r of records()) seen.push(view(r).state)
    }))
    say('user')
    say('assistant')
    setSwitch(settings, 'J:structure', 'warning', 'end', true)
    await run({ channel: 'B' })
    await run()
    for (const off of offs) off()
    expect(seen).toContain('running')
    expect(seen).not.toContain('stopped')
  })
})

describe('SRS-24 a review and a full storage, or an error at its start', () => {
  const chats = ['older1', 'older2', 'older3', 'older4']
  const metadata = () => {
    for (const id of chats) localStorage.setItem(`messages_v2_${id}`, JSON.stringify([]))
    $conversationsMetadata.set([...chats, 'conv1'].map((id, i) => ({ id, createdAt: new Date(i) })))
  }
  let spy
  /** Storage takes no more of chat 1 while `full()` says so. */
  const fill = (full) => {
    const real = localStorage.setItem.bind(localStorage)
    spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
      if (key === 'messages_v2_conv1' && full()) throw new DOMException('full', 'QuotaExceededError')
      real(key, value)
    })
    return spy
  }
  const begin = (over = {}) => R.beginReview({ conversationId: 'conv1', auto: true, screenId: 'A', screenName: 'Screen A', target: store.opinionRunTarget(), ...over })
  const storedReviews = () => stored()[0].aiReviews ?? []
  const later = () => new Promise((r) => setTimeout(r, 2))
  afterEach(() => { spy?.mockRestore(); $conversationsMetadata.set([]) })

  it('SRS-24 FR-10.13: a review cleans up at most once, at its end', () => {
    say('assistant')
    metadata()
    const full = fill(() => localStorage.getItem('messages_v2_older1') !== null)
    const id = begin()
    R.markPicture(id, Date.now())
    expect($conversationsMetadata.get()).toHaveLength(5) // the start and the picture removed nothing
    R.endReview(id)
    full.mockRestore()
    expect($conversationsMetadata.get().map((c) => c.id)).toEqual(['older2', 'older3', 'older4', 'conv1'])
  })

  it('SRS-33 AC-4, SRS-24 FR-10.13: a review end that cannot fit removes no chat', () => {
    say('assistant')
    metadata()
    const full = fill(() => true)
    const id = begin()
    R.endReview(id)
    expect($conversationsMetadata.get()).toHaveLength(5)
    for (const chat of chats) expect(localStorage.getItem(`messages_v2_${chat}`)).not.toBeNull()
    expect(full.mock.calls.filter(([key]) => key === 'messages_v2_conv1')).toHaveLength(6) // start, end, one per chat taken out
    full.mockRestore()
  })

  it('SRS-24 FR-10.13: when the start could not be stored, the end stores the whole review on its message', async () => {
    say('assistant')
    let full = true
    const spy = fill(() => full)
    const first = begin()
    full = false
    expect(storedReviews()).toEqual([])
    await later()
    const second = begin({ screenId: 'B', screenName: 'Screen B' })
    R.endReview(first)
    spy.mockRestore()
    expect(storedReviews().map((r) => r.id)).toEqual([first, second]) // in the order the reviews started
    expect(storedReviews()[0].status).not.toBe('running')
    expect(records().map((r) => r.id)).toEqual([first, second])
  })

  it('SRS-24 FR-10.9: a review whose start was not stored carries nothing over from a later review', async () => {
    say('assistant')
    let full = true
    const spy = fill(() => full)
    const first = begin()
    full = false
    await later()
    const second = begin()
    open('conv2') // the chat is read from storage, which does not hold the first review
    const end = (id, pairs) => R.endReview(id, {
      run: { status: 'done', picture: {}, breakers: [], pairs, findings: [] },
      delivered: { screen: { id: 'A', name: 'Screen A' }, pageId: 'p', fingerprint: 'f' },
    })
    end(second, [pairRow('structure', 0.2, 0.9)])
    end(first, [])
    spy.mockRestore()
    const [a, b] = storedReviews()
    expect(b.items.map((i) => i.question)).toEqual(['structure'])
    expect(a.items).toEqual([])
  })

  it('SRS-24 FR-10.13: a review whose message is gone from storage writes nothing at its end', () => {
    say('assistant')
    const id = begin()
    localStorage.setItem('messages_v2_conv1', JSON.stringify([]))
    const spy = fill(() => false)
    R.endReview(id)
    expect(spy.mock.calls.filter(([key]) => key === 'messages_v2_conv1')).toHaveLength(0)
    spy.mockRestore()
    expect(stored()).toEqual([])
  })

  const onlyOnce = ($atom) => {
    let thrown = false
    return $atom.listen(() => { if (!thrown) { thrown = true; throw new Error('listener') } })
  }
  const nothingRunning = async () => {
    expect(R.$runningReviews.get()).toEqual([])
    expect(records().filter((r) => r.status === 'running')).toEqual([])
    const id = begin()
    expect(R.$runningReviews.get()).toEqual([id])
    R.endReview(id)
    expect(R.$runningReviews.get()).toEqual([])
    expect(records().map((r) => r.id)).toEqual([id])
  }

  it('SRS-24 FR-10.8: an error while a review that was asked for starts leaves nothing running', async () => {
    const off = onlyOnce(R.$pendingReviews)
    expect(begin({ auto: false })).toBeNull()
    off()
    expect(pending()).toEqual([])
    say('assistant')
    await nothingRunning()
  })

  it('SRS-24 FR-10.8: an error while a review goes on its message leaves nothing running', async () => {
    say('assistant')
    const off = onlyOnce(A.$activeConversationMessages)
    expect(begin()).toBeNull()
    off()
    expect(storedReviews()).toEqual([])
    await nothingRunning()
  })
})
