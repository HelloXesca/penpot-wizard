// SRS-34 FR-11.5 to FR-11.7, FR-11.9: fast edits in real turns. Real: conversationActionsStore, the streaming and
// conversation stores, the settings, fastEditRun, the decision client and the fix engine. Fake: the agents, the plugin,
// the decision answer, and what runs when a turn ends.
// @covers SRS-34 FR-11.5 FR-11.6 FR-11.7 FR-11.9 AC-24 AC-25
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import './beautyMemoryStorage'
import { board, findNode, page, solid, text } from '../../plugin/__tests__/beautyFixtures'

const sent = [] // messages of each agent call
const agent = {
  id: 'modifier',
  instance: {
    stream: vi.fn(async ({ messages }) => {
      sent.push(messages)
      return { fullStream: (async function* () { yield { type: 'text-delta', text: 'ok' } })() }
    }),
  },
}
vi.mock('@/stores/agentsStore', async () => {
  const { atom } = await import('nanostores')
  const $activeAgent = atom('modifier')
  return { getAgentById: () => agent, initializeAgents: () => {}, $activeAgent, setActiveAgent: (id) => $activeAgent.set(id), $combinedAgents: atom([{ id: 'modifier' }]) }
})
const ends = vi.hoisted(() => ({ review: vi.fn(async () => null), cancel: vi.fn(), health: vi.fn(async () => null), line: vi.fn(async () => null), lint: vi.fn(), tried: vi.fn() }))
vi.mock('@/stores/beautyReview', () => ({
  beginSuggestionTurn: vi.fn(), endReviewTurn: vi.fn(), cancelReview: ends.cancel, commitReview: vi.fn(), makeReviewPicture: vi.fn(),
  rootTurnIdFor: (id) => id, endSuggestionTurn: ends.review,
}))
vi.mock('@/stores/dsAuditStore', async (original) => ({ ...(await original()), healthAfterTurn: ends.health }))
vi.mock('@/stores/reuseLineStore', async (original) => ({ ...(await original()), noteReuseLeft: ends.line }))
vi.mock('@/stores/beautyLintStore', async (original) => ({ ...(await original()), triggerLint: ends.lint }))
vi.mock('@/utils/fastEditRun', async (original) => {
  const real = await original()
  return { ...real, tryFastEdit: (...args) => { ends.tried(); return real.tryFastEdit(...args) } }
})

const plugin = { tree: null, sent: [], onWrite: null }
const screen = () => page([board('S', 0, 0, 400, 800, [
  text('a', 20, 20, 200, 20, { fills: [solid('#111111')] }),
  text('b', 20, 80, 200, 30, { fontSize: 24, fills: [solid('#333333')] }),
], { name: 'Home' })])
vi.mock('@/utils/pluginUtils', () => ({
  sendMessageToPlugin: vi.fn(async (type, payload) => {
    plugin.sent.push(type)
    if (type === 'PAGE_SUMMARY') return { success: true, payload: { boards: [{ id: 'S' }], moreBoards: 0 } }
    if (type === 'LINT_DESIGN') return { success: true, payload: { tree: structuredClone(plugin.tree), pageBackground: '#ffffff', libraryColours: [], layout: 'ok', scope: { pageId: 'p1' } } }
    if (type === 'PLAN_WRITE') {
      await plugin.onWrite?.()
      for (const { id, fill } of payload.writes) findNode(plugin.tree, id).fills[0].color = fill
      return { success: true, payload: { status: 'written' } }
    }
    if (type === 'PLAN_SETTLE') return { success: true, payload: { status: payload.keep ? 'kept' : 'back' } }
    return { success: true, payload: {} }
  }),
}))

const { sendUserMessage, sendSystemMessage, trySetActiveConversation, handleCancelStreaming } = await import('@/stores/conversationActionsStore')
const A = await import('@/stores/activeConversationStore')
const S = await import('@/stores/settingsStore')
const { createConversationMetadata, getMetadataById } = await import('@/stores/conversationsMetadataStore')
const { isStreaming, requestUserStop, resetUserStop, setPendingHandoff, abortCurrentStream, getAbortSignal, $streamingMessage } = await import('@/stores/streamingMessageStore')
const { loadMessagesFromStorage } = await import('@/utils/messagesStorageUtils')
const { setFastEditsBuilt } = await import('@/utils/fastEditSwitch')

const DONE = 'Done: colour of "a", #111111 to #333333. To undo, click the canvas and press Ctrl+Z (Cmd+Z on Mac).'
const choice = (name, value, confidence = 1) => ({ name, type: 'choice', value, confidence })
const noul = (name) => ({ name, type: 'predicate', probability: 0 })
const answer = ({ body }, sure = 1) => {
  const shape = JSON.parse(body).questions.find((q) => q.name === 'shape').choices.find((c) => c.description?.startsWith('a (')).value
  const answers = [
    choice('operation', 'colour', sure), choice('shape', shape), choice('goal', 'none'), choice('amount', 'clearly'), choice('colour', '#333333'),
    choice('edge', 'none'), noul('alike'), noul('several'), noul('words'), noul('deletes'),
  ]
  return new Response(JSON.stringify({ answers, usage: { input_tokens: 900, output_tokens: 10 } }), { status: 200 })
}
let decideWith
let decisions

const stored = () => A.getActiveMessages().map(({ role, content, fastEdit }) => ({ role, content, ...(fastEdit ? { fastEdit } : {}) }))
let conversationId

beforeEach(() => {
  conversationId = createConversationMetadata('modifier')
  A.loadActiveConversation(conversationId)
  plugin.tree = screen(); plugin.sent = []; plugin.onWrite = null
  sent.length = 0; decisions = 0
  Object.values(ends).forEach((f) => f.mockClear())
  decideWith = (request) => answer(request)
  vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    if (!String(url).includes('/decisions')) return new Response('{"data":[]}', { status: 200 })
    decisions += 1
    return decideWith(init)
  }))
  S.$primaryProvider.set('openai'); S.$openaiApiKey.set('sk-test-0123456789'); S.$isValidatedOpenai.set(true)
  S.$decisionModel.set('luna'); S.$fastEditsEnabled.set(true)
  setFastEditsBuilt(true)
  resetUserStop()
})
afterEach(() => { setFastEditsBuilt(false); vi.unstubAllGlobals() })

const edits = () => plugin.sent.filter((t) => /PLAN_|LINT_DESIGN|PAGE_SUMMARY/.test(t))
const noTurnEnd = () => {
  expect(ends.review).not.toHaveBeenCalled()
  expect(ends.health).not.toHaveBeenCalled()
  expect(ends.line).not.toHaveBeenCalled()
}

describe('SRS-34 AC-24: not built or off, the turn is the turn without fast edits', () => {
  const turn = async () => {
    A.loadActiveConversation(createConversationMetadata('modifier'))
    plugin.sent = []; sent.length = 0
    await sendUserMessage('make the title grey')
    return { plugin: plugin.sent, agent: structuredClone(sent), stored: stored() }
  }

  it('SRS-34 AC-24: not built: a stored "on" reads nothing, sends nothing and does not load the engine', async () => {
    setFastEditsBuilt(false)
    const out = await turn()
    expect(out.plugin.filter((t) => t !== 'GET_FILE_SKILLS')).toEqual(['TURN_BEGIN', 'TURN_END']) // file skills are read once, with or without this
    expect(out.agent).toEqual([[{ role: 'user', content: 'make the title grey' }]])
    expect(out.stored).toEqual([{ role: 'user', content: 'make the title grey' }, { role: 'assistant', content: 'ok' }])
    expect(ends.tried).not.toHaveBeenCalled()
    expect(decisions).toBe(0)
  })

  it('SRS-34 AC-24: built and off: the same calls and messages', async () => {
    setFastEditsBuilt(false)
    const without = await turn()
    setFastEditsBuilt(true)
    S.$fastEditsEnabled.set(false)
    expect(await turn()).toEqual(without)
    expect(decisions).toBe(0)
  })
})

describe('SRS-34 AC-25: code or the agent, never both', () => {
  it('SRS-34 AC-25: taken: the message and the sentence are stored, no agent call, no review, no line, no health check', async () => {
    await sendUserMessage('make the title grey')
    expect(stored()).toEqual([{ role: 'user', content: 'make the title grey' }, { role: 'assistant', content: DONE, fastEdit: true }])
    expect(A.getActiveMessages()[1]).toMatchObject({ agentId: 'modifier' })
    expect(sent).toEqual([])
    expect(isStreaming()).toBe(false)
    expect(getMetadataById(conversationId).messageCount).toBe(2)
    noTurnEnd()
    expect(ends.cancel).toHaveBeenCalledTimes(1)
    expect(ends.lint).toHaveBeenCalledTimes(1)
    expect(plugin.sent).toEqual(expect.arrayContaining(['TURN_BEGIN', 'PLAN_WRITE', 'PLAN_SETTLE', 'TURN_END']))
  })

  it('SRS-34 AC-25: the next turn sends the model what was done', async () => {
    await sendUserMessage('make the title grey')
    S.$fastEditsEnabled.set(false)
    await sendUserMessage('thanks, now the rest')
    expect(sent).toEqual([[
      { role: 'user', content: 'make the title grey' }, { role: 'assistant', content: DONE }, { role: 'user', content: 'thanks, now the rest' },
    ]])
    expect(ends.review).toHaveBeenCalledTimes(1)
  })

  it('SRS-34 AC-25: not taken: the agent gets the message unchanged, once, and the turn ends as always', async () => {
    decideWith = (request) => answer(request, 0.5)
    await sendUserMessage('make the title grey')
    expect(sent).toEqual([[{ role: 'user', content: 'make the title grey' }]])
    expect(stored()).toEqual([{ role: 'user', content: 'make the title grey' }, { role: 'assistant', content: 'ok' }])
    expect(plugin.sent).not.toContain('PLAN_WRITE')
    expect(ends.review).toHaveBeenCalledTimes(1)
    expect(decisions).toBe(1)
  })

  it('SRS-34 AC-25: Stop while deciding: nothing written, no agent', async () => {
    decideWith = (request) => { requestUserStop(); return answer(request) }
    await sendUserMessage('make the title grey')
    expect(sent).toEqual([])
    expect(plugin.sent).not.toContain('PLAN_WRITE')
    expect(stored()).toEqual([{ role: 'user', content: 'make the title grey' }, { role: 'assistant', content: expect.stringContaining('Stopped by you') }])
    expect(isStreaming()).toBe(false)
  })

  it('SRS-34 AC-25: Stop during the write: it is checked to its end and said, or put back and no agent', async () => {
    plugin.onWrite = requestUserStop
    await sendUserMessage('make the title grey')
    expect(stored().at(-1)).toEqual({ role: 'assistant', content: DONE, fastEdit: true })
    expect(sent).toEqual([])
    A.loadActiveConversation(createConversationMetadata('modifier'))
    plugin.tree = screen()
    // the check reads a page on which the write did nothing
    plugin.onWrite = () => {
      requestUserStop()
      findNode(plugin.tree, 'a').fills = [{ ...solid('#111111'), get color() { return '#111111' }, set color(v) {} }]
    }
    await sendUserMessage('make the title grey')
    expect(sent).toEqual([])
    expect(stored().at(-1).content).toContain('Stopped by you')
  })

  it('SRS-34 AC-25: a system message and a hidden one go to the agent without a request', async () => {
    await sendSystemMessage('note', true)
    await sendUserMessage('hidden', true)
    expect(sent).toHaveLength(2)
    expect(edits()).toEqual([])
    expect(decisions).toBe(0)
  })
})

// --- what else can happen while the switch is on ---

const gate = () => {
  let open
  const closed = new Promise((resolve) => { open = resolve })
  return { open, closed }
}
/** Sends the message and holds its write until `release` is called. */
async function holdWrite() {
  const written = gate()
  const release = gate()
  plugin.onWrite = () => { plugin.onWrite = null; written.open(); return release.closed }
  const done = sendUserMessage('make the title grey')
  await written.closed
  return { done, release: release.open }
}
const storedIn = (id) => loadMessagesFromStorage(id).map(({ role, content, fastEdit }) => ({ role, content, ...(fastEdit ? { fastEdit } : {}) }))

describe('SRS-34 AC-25: a fast edit that ends after its turn was left', () => {
  afterEach(() => vi.useRealTimers())

  /** The cancel dialog: the user goes to another conversation and the write does not end within its 5 s. */
  const leave = async () => {
    const other = createConversationMetadata('modifier')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    expect(trySetActiveConversation(other)).toBe(false)
    const cancelled = handleCancelStreaming()
    await vi.advanceTimersByTimeAsync(5000)
    await cancelled
    vi.useRealTimers()
    expect(A.getActiveConversationId()).toBe(other)
    return other
  }

  it('SRS-34 AC-25: the cancel dialog and a conversation switch: the sentence goes to the turn\'s own conversation', async () => {
    const { done, release } = await holdWrite()
    const other = await leave()
    release()
    await done
    expect(storedIn(other)).toEqual([])
    expect(storedIn(conversationId).at(-1)).toEqual({ role: 'assistant', content: DONE, fastEdit: true })
    expect(storedIn(conversationId)).toHaveLength(3) // the message, "Stopped by you" of the dialog, the sentence
    expect(sent).toEqual([])
    noTurnEnd()
  })

  it('SRS-34 AC-25: put back after the turn was left: no agent, nothing stored in either conversation', async () => {
    const { done, release } = await holdWrite()
    const other = await leave()
    findNode(plugin.tree, 'a').fills = [{ ...solid('#111111'), get color() { return '#111111' }, set color(v) {} }]
    release()
    await done
    expect(storedIn(other)).toEqual([])
    expect(storedIn(conversationId)).toHaveLength(2)
    expect(sent).toEqual([])
  })

  it.each([['kept', ['make the title grey', 'and the note', DONE, 'second']], ['put back', ['make the title grey', 'and the note', 'second']]])(
    'SRS-34 AC-25: a second message during a fast edit that is %s keeps its own answer and Stop', async (end, contents) => {
    const { done, release } = await holdWrite()
    const answering = gate()
    const finish = gate()
    agent.instance.stream.mockImplementationOnce(async ({ messages }) => {
      sent.push(messages)
      return { fullStream: (async function* () { answering.open(); await finish.closed; yield { type: 'text-delta', text: 'second' } })() }
    })
    decideWith = (request) => answer(request, 0.5)
    const second = sendUserMessage('and the note')
    await answering.closed
    const bubble = $streamingMessage.get().id
    const signal = getAbortSignal()
    if (end === 'put back') findNode(plugin.tree, 'a').fills = [{ ...solid('#111111'), get color() { return '#111111' }, set color(v) {} }]
    release()
    await done
    expect($streamingMessage.get()?.id).toBe(bubble)
    expect(getAbortSignal()).toBe(signal)
    expect(signal.aborted).toBe(false)
    finish.open()
    await second
    expect(stored().map((m) => m.content)).toEqual(contents)
    expect(sent).toHaveLength(1)
  })

  it('SRS-34 AC-25: a handoff: the next agent starts without a second request', async () => {
    decideWith = (request) => answer(request, 0.5)
    agent.instance.stream.mockImplementationOnce(async ({ messages }) => {
      sent.push(messages)
      return { fullStream: (async function* () { setPendingHandoff({ agentId: 'drawer', handoffContent: 'go on' }); abortCurrentStream(); yield { type: 'text-delta', text: '' } })() }
    })
    await sendUserMessage('make the title grey')
    expect(sent).toHaveLength(2)
    expect(decisions).toBe(1)
    expect(stored().at(-1)).toEqual({ role: 'assistant', content: 'ok' })
  })

  it('SRS-34 AC-24: a /skill message goes to the agent without a read of the design or a request', async () => {
    await sendUserMessage('/tidy-up the title')
    expect(sent).toHaveLength(1)
    expect(edits()).toEqual([])
    expect(decisions).toBe(0)
  })
})

// --- the turn's walk: whatever happens before and during the edit, the agent and code never both do it ---

function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('SRS-34 AC-25: seeded turns (FR-11.7)', () => {
  it('SRS-34 AC-25: the agent is called only when no edit is on the page and nothing stopped the turn', async () => {
    const reached = new Set()
    for (let seed = 1; seed <= 60; seed += 1) {
      const r = rng(seed)
      A.loadActiveConversation(createConversationMetadata('modifier'))
      plugin.tree = screen(); plugin.sent = []; sent.length = 0; resetUserStop()
      const kind = ['good', 'unsure', 'error'][Math.floor(r() * 3)]
      const stop = ['never', 'never', 'deciding', 'writing'][Math.floor(r() * 4)]
      decideWith = (request) => {
        if (stop === 'deciding') requestUserStop()
        return kind === 'error' ? new Response('{}', { status: 500 }) : answer(request, kind === 'good' ? 1 : 0.5)
      }
      plugin.onWrite = stop === 'writing' ? requestUserStop : null
      await sendUserMessage('make the title grey')
      const at = `seed ${seed}: ${kind}, stop ${stop}`
      const changed = findNode(plugin.tree, 'a').fills[0].color !== '#111111'
      const stopped = stop === 'deciding' || (stop === 'writing' && kind === 'good')
      expect(sent.length, at).toBe(changed || stopped ? 0 : 1)
      expect(changed, at).toBe(kind === 'good' && stop !== 'deciding')
      expect(stored(), at).toHaveLength(2)
      expect(isStreaming(), at).toBe(false)
      reached.add(changed ? 'code' : sent.length ? 'agent' : 'stopped')
    }
    expect([...reached].sort()).toEqual(['agent', 'code', 'stopped'])
  }, 30000)
})
