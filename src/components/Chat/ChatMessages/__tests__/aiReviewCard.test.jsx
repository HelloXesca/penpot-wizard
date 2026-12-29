// SRS-24 FR-10, FR-12 (AC-40 to AC-50): the AI review card in the chat, drawn from real stores.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/assets/agents/agents', () => ({ agents: [] }))
vi.mock('@/stores/conversationActionsStore', () => ({ sendUserMessage: vi.fn() }))
vi.mock('../SafeMarkdown', () => ({ default: ({ children }) => <span>{children}</span> }))
vi.mock('../AgentBadge/AgentBadge', () => ({ default: () => null }))

const drawn = vi.hoisted(() => ({ n: 0 }))
vi.mock('@/utils/aiReviewView', async (original) => {
  const real = await original()
  return { ...real, reviewCardView: (...args) => { drawn.n += 1; return real.reviewCardView(...args) } }
})

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const R = await import('@/stores/aiReviewStore')
const A = await import('@/stores/activeConversationStore')
const J = await import('@/stores/judgeStore')
const { takeTurnBudget, resetTurnBudget } = await import('@/stores/turnBudget')
const { sendUserMessage } = await import('@/stores/conversationActionsStore')
const { $draftRequest } = await import('@/stores/messageDraftStore')
const { $streamingMessage } = await import('@/stores/streamingMessageStore')
const { emptyGuardrailsV2, withLevelSwitch } = await import('@/utils/guardrailSettings')
const { loadMessagesFromStorage } = await import('@/utils/messagesStorageUtils')
const { ClientQueryType, PluginMessageType } = await import('@/types/types')
const { CONTENT_SAVE } = await import('@/utils/beautyEvents')
const N = await import('@/stores/checksNoteStore')
const { default: ChatMessages } = await import('../ChatMessages')

const item = (question, over = {}) => ({
  rule: `J:${question}`, question, outcome: 'perceptual', level: 'warning', key: `j${question}`, ignoreKey: `J:${question}@u1`, at: 1, ...over,
})
let seq = 0
const review = (items = [item('structure')], over = {}) => ({
  v: 1, id: `rv${(seq += 1)}`, toolCallId: null, auto: false, conversationId: 'conv', session: R.REVIEW_SESSION,
  epoch: store.$designWatch.get().epoch, fileId: 'f1', pageId: 'p', screenId: 'u1', screenName: 'Pricing', startedAt: Date.now(),
  pictureAt: Date.now() + 1000, cut: false, status: 'finished', failure: null, reason: null, provider: 'openai', notJudged: false, items, ...over,
})
const call = (id, toolName = 'beauty-judge', over = {}) => ({ toolCallId: id, toolName, state: 'success', input: { screenId: 'u1' }, output: { success: true, message: 'm' }, ...over })
const msg = (id, over = {}) => ({ id, role: 'assistant', content: `text ${id}`, timestamp: new Date(), toolCalls: [], ...over })
const user = (id) => msg(id, { role: 'user' })

let container
let root
const show = (messages) => {
  act(() => A.$activeConversationMessages.set(messages))
  if (!root) {
    root = createRoot(container)
    act(() => root.render(<ChatMessages />))
  }
}
const cards = () => [...container.querySelectorAll('[data-testid="ai-review"]')]
const card = (i = 0) => cards()[i]
const inCard = (text, c = card()) => [...c.querySelectorAll('button')].find((b) => b.textContent.trim() === text)
const click = (el) => act(() => { el.click() })
const scopeOf = (c) => c.querySelector('h3 + p').textContent
const findings = (c = card()) => [...c.querySelectorAll('[data-testid="beauty-finding"]')]
const toolBoxes = () => [...container.querySelectorAll('[role="button"][aria-expanded]')].map((b) => b.textContent)
const post = (type, payload) => act(() => { window.dispatchEvent(new MessageEvent('message', { data: { type, payload } })) })

beforeEach(() => {
  store.__resetBeautyLint()
  R.__resetAiReviews()
  resetTurnBudget()
  localStorage.clear()
  store.__reloadBeautyFile('f1')
  settings.$guardrailsV2.set(emptyGuardrailsV2())
  $streamingMessage.set(null)
  $draftRequest.set(null)
  A.$activeConversationId.set('conv')
  A.$activeConversationMessages.set([])
  container = document.createElement('div')
  document.body.appendChild(container)
})
afterEach(() => {
  if (root) act(() => root.unmount())
  root = null
  container.remove()
  J.__resetJudgeStore()
})
// nanostores unmounts a persistent store 1 s after its last read; let that happen before jsdom is torn down
afterAll(() => new Promise((r) => setTimeout(r, 1100)))

describe('SRS-24 AC-40 where a card is (FR-10.1)', () => {
  it('SRS-24 AC-40: a call with its record is one card and no beauty-judge box; a refused call keeps the tool box', () => {
    show([msg('m1', { toolCalls: [call('c1'), call('refused')], aiReviews: [review(undefined, { toolCallId: 'c1' })] })])
    expect(cards()).toHaveLength(1)
    expect(toolBoxes().filter((t) => t.includes('beauty-judge'))).toHaveLength(1)
    expect(card().querySelector('h3').textContent).toBe('AI review: Pricing')
    expect(card().textContent).not.toMatch(/Opinion, can be wrong|May be out of date/)
  })

  it('SRS-24 AC-40: a review of a sub-agent is a card after its box, not inside it; the other nested calls stay', () => {
    const sub = call('s1', 'drawing-agent', { toolCalls: [call('c1'), call('x1', 'run-script', { input: {} })] })
    show([msg('m1', { toolCalls: [sub], aiReviews: [review(undefined, { toolCallId: 'c1' })] })])
    expect(cards()).toHaveLength(1)
    const box = container.querySelector('[role="button"][aria-expanded]').parentElement
    expect(box.textContent).toContain('Nested Tool Calls (1)')
    expect(box.textContent).not.toContain('beauty-judge')
    expect(box.contains(card())).toBe(false)
    expect(box.nextElementSibling).toBe(card())
  })

  it('SRS-24 AC-40: a review at the end of a turn is a card right after its message; no message is added', () => {
    const messages = [user('u'), msg('m1', { aiReviews: [review(undefined, { auto: true })] }), msg('m2')]
    show(messages)
    expect(card().previousElementSibling.textContent).toContain('text m1')
    expect(card().nextElementSibling.textContent).toContain('text m2')
    expect(A.$activeConversationMessages.get()).toHaveLength(3)
  })

  it('SRS-24 AC-40: a review on a hidden message is drawn too', () => {
    show([msg('m1', { hidden: true, aiReviews: [review()] }), msg('m2', { role: 'system', hidden: true, aiReviews: [review(undefined, { auto: true })] })])
    expect(cards()).toHaveLength(2)
    expect(container.textContent).not.toContain('text m1')
  })

  it('SRS-24 AC-40: while streaming the card takes the place of the running box; a record whose call is elsewhere is above the text', () => {
    show([user('u')])
    act(() => $streamingMessage.set({ role: 'assistant', content: 'working', isStreaming: true, toolCalls: [call('c1', 'beauty-judge', { state: 'started', output: undefined })] }))
    const going = review(undefined, { toolCallId: 'c1', status: 'running', items: [] })
    act(() => { R.$runningReviews.set([going.id]); R.$pendingReviews.set([going]) })
    expect(cards()).toHaveLength(1)
    expect(toolBoxes().join()).not.toContain('beauty-judge')
    expect(card().textContent).toContain('Reviewing this screen\u2026')
    act(() => R.$pendingReviews.set([...R.$pendingReviews.get(), review([], { toolCallId: 'gone' }), review([], { auto: true })]))
    expect(cards()).toHaveLength(3)
    const streamed = [...container.querySelectorAll('span')].find((s) => s.textContent === 'working')
    expect(cards().filter((c) => c.compareDocumentPosition(streamed) & Node.DOCUMENT_POSITION_FOLLOWING)).toHaveLength(3)
  })
})

describe('SRS-24 AC-41 to AC-44 what a card says', () => {
  it('SRS-24 AC-41: the scope line is there collapsed, open, running, failed and stopped', () => {
    const going = review([], { screenId: 'c', status: 'running', pictureAt: null })
    R.$runningReviews.set([going.id])
    show([msg('m1', {
      aiReviews: [
        review(undefined, { screenId: 'a' }), review(undefined, { screenId: 'b', auto: true }),
        going, review([], { screenId: 'd', status: 'failed', failure: 'timeout' }),
        review([], { screenId: 'e', status: 'stopped', reason: 'stopped', pictureAt: null }),
      ],
    })])
    for (const c of cards()) expect(scopeOf(c)).toMatch(/^Covers this screen only.*AI opinions, so they can be wrong\.$/)
    const [open, running, failed, stopped, collapsed] = cards() // the automatic one is after the message
    expect([findings(open).length, findings(collapsed).length]).toEqual([1, 0])
    expect(running.textContent).toContain('Reviewing this screen\u2026')
    expect(failed.textContent).toContain('OpenAI did not answer in time, so there are no opinions on this screen. Your design is unchanged.')
    expect(stopped.textContent).toContain('Review stopped')
    for (const c of [running, failed, stopped]) expect(inCard('Show findings', c)).toBeUndefined()
    expect(inCard('Try again', failed)).toBeTruthy()
  })

  it('SRS-24 AC-42: Show findings has aria-expanded and toggles; the choice survives a re-render and a newer review', () => {
    const first = review(undefined, { auto: true })
    show([msg('m1', { aiReviews: [first] })])
    expect(card().textContent).toContain('1 warning')
    const toggle = inCard('Show findings')
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    click(toggle)
    expect(inCard('Hide findings').getAttribute('aria-expanded')).toBe('true')
    show([msg('m1', { aiReviews: [first] }), msg('m2', { aiReviews: [review()] })])
    expect(findings(card(0))).toHaveLength(1)
  })

  it('SRS-24 AC-43: the older card says so, keeps Show, has no Ignore, Ask or Review again; a failed later one changes nothing', () => {
    const first = review()
    show([msg('m1', { aiReviews: [first] })])
    expect(inCard('Ignore')).toBeTruthy()
    show([msg('m1', { aiReviews: [first] }), msg('m2', { aiReviews: [review([], { status: 'failed', failure: 'error' })] })])
    expect(inCard('Ignore', card(0))).toBeTruthy()
    expect(inCard('Ask the agent to fix this one', card(0))).toBeTruthy()
    show([msg('m1', { aiReviews: [first] }), msg('m2', { aiReviews: [review()] })])
    expect(card(0).textContent).toContain('A newer review of this screen is further down')
    expect(findings(card(0))).toHaveLength(0) // collapsed
    click(inCard('Show findings', card(0)))
    expect(inCard('Show', card(0))).toBeTruthy()
    for (const label of ['Ignore', 'Ask the agent to fix this one', 'Review again']) expect(inCard(label, card(0))).toBeUndefined()
  })

  it('SRS-24 AC-44: an edit after the picture tags the card and offers Review again; another session says "may have changed"', () => {
    store.initBeautyLint()
    store.__reloadBeautyFile('f1')
    show([msg('m1', { aiReviews: [review(undefined, { pictureAt: Date.now(), epoch: store.$designWatch.get().epoch })] })])
    expect(card().textContent).not.toContain('changed since this review')
    post(CONTENT_SAVE)
    expect(card().textContent).toContain('The page has changed since this review')
    expect(inCard('Review again')).toBeTruthy()
    show([msg('m2', { aiReviews: [review(undefined, { session: 'before' })] })])
    expect(card().textContent).toContain('The page may have changed since this review')
    post(PluginMessageType.FILE_CHANGE, { event: 'filechange' })
  })
})

describe('SRS-24 AC-45, AC-46, AC-49 the buttons of a card', () => {
  it('SRS-24 AC-45: "fix these 2" writes two lines with the AI review header', () => {
    show([msg('m1', { aiReviews: [review([item('structure'), item('similarity')])] })])
    click(inCard('Ask the agent to fix these 2'))
    const lines = $draftRequest.get().text.split('\n')
    expect(lines).toHaveLength(3)
    expect(lines[0]).toBe('Fix these AI review warnings:')
  })

  it('SRS-24 AC-45: one finding says "this one"; only unconfirmed says to review again and has no Ask', () => {
    show([msg('m1', { aiReviews: [review()] })])
    expect(inCard('Ask the agent to fix this one')).toBeTruthy()
    show([msg('m2', { aiReviews: [review([item('structure', { unconfirmed: true })])] })])
    expect(card().textContent).toContain('Review again to confirm these')
    expect(card().textContent).toContain('Not confirmed by the latest review')
    expect(card().textContent).not.toContain('Ask the agent')
    expect(inCard('Review again')).toBeTruthy()
  })

  it('SRS-24 AC-46: Ignore moves the finding under "Show 1 ignored" at once, in a second card of the screen too; Restore brings it back', () => {
    show([msg('m1', { aiReviews: [review()] }), msg('m2', { aiReviews: [review()] })])
    click(inCard('Show findings', card(0)))
    click(inCard('Ignore', card(1)))
    click(inCard('Not a problem', card(1)))
    expect(cards().map((c) => findings(c).length)).toEqual([0, 0])
    expect(card(1).textContent).toContain('No open issues or warnings on this screen.')
    click(inCard('Show 1 ignored', card(1)))
    click(inCard('Restore', card(1)))
    expect(cards().map((c) => findings(c).length)).toEqual([1, 1])
  })

  it('SRS-24 AC-49: Ask, Review again and Try again only write in the message box; no request, no budget', () => {
    const decide = vi.fn()
    const picture = vi.fn()
    J.__setJudgeDeps({ decide, picture })
    const before = takeTurnBudget('judgeRuns', 100)
    show([msg('m1', { aiReviews: [review(undefined, { session: 'before' })] }), msg('m2', { aiReviews: [review([], { screenId: 'u2', screenName: 'Sign up', status: 'failed', failure: 'error' })] })])
    click(inCard('Show findings', card(0)) ?? card(0))
    click(inCard('Ask the agent to fix this one', card(0)))
    click(inCard('Review again', card(0)))
    expect($draftRequest.get().text).toBe('Review the "Pricing" screen again.')
    click(inCard('Try again', card(1)))
    expect($draftRequest.get().text).toBe('Review the "Sign up" screen again.')
    expect([decide.mock.calls.length, picture.mock.calls.length, sendUserMessage.mock.calls.length]).toEqual([0, 0, 0])
    expect(takeTurnBudget('judgeRuns', 100)).toBe(before)
  })

  it('SRS-24 AC-49: the buttons that write are aria-disabled while the agent streams', () => {
    show([msg('m1', { aiReviews: [review(undefined, { session: 'before' })] })])
    act(() => $streamingMessage.set({ role: 'assistant', content: '', isStreaming: true, toolCalls: [] }))
    for (const label of ['Ask the agent to fix this one', 'Review again']) {
      expect(inCard(label).getAttribute('aria-disabled')).toBe('true')
      click(inCard(label))
    }
    expect($draftRequest.get()).toBeNull()
  })
})

describe('SRS-24 AC-50, FR-12 stored chats and the rest', () => {
  it('SRS-24 AC-50: a chat stored before this version keeps the tool box; a reloaded chat draws its cards from storage', () => {
    show([msg('old', { toolCalls: [call('c1')] })])
    expect(cards()).toHaveLength(0)
    expect(toolBoxes().join()).toContain('beauty-judge')
    localStorage.setItem('messages_v2_conv', JSON.stringify([msg('m1', { toolCalls: [call('c1')], aiReviews: [review(undefined, { toolCallId: 'c1', session: 'before' })] })]))
    show(loadMessagesFromStorage('conv'))
    expect(cards()).toHaveLength(1)
    expect(findings()).toHaveLength(1)
    expect(container.querySelector('[role="status"]').textContent).toBe('')
  })

  it('SRS-24 FR-12.2: a dismissed opinion is under "Dismissed by the agent", not counted and not in the request', () => {
    store.$beautyFile.set({ ...store.$beautyFile.get(), dismissed: { jsimilarity: { rule: 'J:similarity', level: 'judge', reason: 'meant', at: 1 } } })
    show([msg('m1', { aiReviews: [review([item('structure'), item('similarity')])] })])
    expect(card().textContent).toContain('1 warning')
    expect(inCard('Ask the agent to fix this one')).toBeTruthy()
    click(inCard('Dismissed by the agent (1)'))
    expect(card().textContent).toContain('Reason: meant')
    click(inCard('Restore'))
    expect(card().textContent).toContain('2 warnings')
  })

  it('SRS-24 FR-10.4: unsure opinions are behind a link, and only with Show me for Hint', () => {
    settings.$guardrailsV2.set(withLevelSwitch(emptyGuardrailsV2(), 'J:structure', 'hint', 'show', true))
    show([msg('m1', { aiReviews: [review([item('structure', { level: 'hint' })])] })])
    expect(card().textContent).toContain('No issues or warnings on this screen.')
    expect(findings()).toHaveLength(0)
    click(inCard('Show 1 unsure opinion'))
    expect(findings()).toHaveLength(1)
    expect(inCard('Hide unsure opinions')).toBeTruthy()
  })

  it('SRS-24 FR-12.5: one status announcement when a run of this session ends; Technical details only with a tool call', () => {
    show([msg('m1', { toolCalls: [call('c1')], aiReviews: [review(undefined, { toolCallId: 'c1' })] }), msg('m2', { aiReviews: [review([], { auto: true, screenId: 'u2' })] })])
    const status = () => container.querySelector(':scope > div > [role="status"]').textContent
    expect(status()).toBe('')
    const { id } = A.$activeConversationMessages.get()[0].aiReviews[0]
    act(() => R.$reviewAnnouncement.set({ n: 1, id, status: 'finished' }))
    expect(status()).toBe('AI review of Pricing finished: 1 warning.')
    act(() => R.$reviewAnnouncement.set({ n: 2, id: 'another-chat', status: 'finished' }))
    expect(status()).toBe('')
    expect(card(1).textContent).not.toContain('Technical details')
    const details = inCard('Technical details', card(0))
    expect(details.getAttribute('aria-expanded')).toBe('false')
    click(details)
    expect(card(0).textContent).toContain('beauty-judge')
    expect(card(0).textContent).toContain('"screenId": "u1"')
  })

  it('SRS-24 A21: what Show could not do is said on the card, not in the list', async () => {
    store.__setBeautyTransport(async () => ({ success: false, message: 'gone' }))
    show([msg('m1', { aiReviews: [review()] })])
    await act(async () => { inCard('Show').click() })
    expect(card().textContent).toContain("Couldn't show these shapes. They may have been deleted.")
    expect(store.$beautyLint.get().notice).toBeNull()
  })

  it('SRS-24 AC-14, AC-27: the parts of a finding in reading order; Show goes to the place; two faults of one place are one', async () => {
    const send = vi.fn(async () => ({ success: true }))
    store.__setBeautyTransport(send)
    const detail = { cause: 'no_groups', place: { id: 'p1', name: 'Pro', path: ['Plans', 'Pro'] }, whole: false, impact: 'high', sharper: false }
    show([msg('m1', { aiReviews: [review([item('structure', { detail })])] })])
    expect([...findings()[0].children].map((c) => c.textContent)).toEqual([
      'Unclear structureWarning',
      'Pricing \u203a Plans \u203a Pro',
      'What: It is not clear what belongs together.',
      'Why it matters: People cannot see how the content is organised.',
      'Impact: High, one of the first things you see.',
      'Try: Group related parts and separate the groups.',
      'ShowIgnore',
    ])
    await act(async () => { inCard('Show').click() })
    expect(send).toHaveBeenCalledWith(ClientQueryType.FOCUS_SHAPES, expect.objectContaining({ shapeIds: ['p1'] }))
    click(inCard('Ask the agent to fix this one'))
    expect($draftRequest.get().text).toContain('- Unclear structure (opinion, can be wrong), Pricing \u203a Plans \u203a Pro: It is not clear what belongs together. Impact: High. Try: Group related parts and separate the groups. Place: "Pro" (id p1)')
    show([msg('m2', { aiReviews: [review([item('uneven', { rule: 'J:uneven', detail }), item('placeholder', { rule: 'J:placeholder', detail })])] })])
    expect(findings()).toHaveLength(1)
    const what = [...findings()[0].querySelectorAll('p')].find((p) => p.textContent.startsWith('What:'))
    expect(what.textContent.match(/\./g)).toHaveLength(2)
  })

  it('SRS-24 AC-14, AC-37: a Warning without follow-up has the general Try and no number; an Issue has the hidden word', () => {
    show([msg('m1', { aiReviews: [review([item('clash', { level: 'issue', outcome: 'breaker' }), item('structure')])] })])
    const [issue, warning] = findings()
    expect(issue.querySelector('svg ~ span:last-of-type').textContent).toBe('Issue')
    expect([...warning.children].map((c) => c.textContent)).toEqual([
      'Unclear structureWarning',
      'Pricing',
      'What: The layout has no clear, orderly structure, or looks too dense.',
      'Why it matters: People cannot see how the content is organised.',
      'Try: Group related parts and line the groups up.',
      'ShowIgnore',
    ])
    expect(warning.textContent).not.toMatch(/\d|J:|structure_twin/)
  })

  it('SRS-24 AC-26, AC-32: the lines of the first look are on the card while the page is unchanged, and have no button', () => {
    store.initBeautyLint()
    store.__reloadBeautyFile('f1')
    const r = review([], { pictureAt: Date.now() + 5, epoch: store.$designWatch.get().epoch })
    act(() => R.$reviewInfo.set({ [r.id]: ['Judged as: a form.', 'No button is seen.'] }))
    show([msg('m1', { aiReviews: [r] })])
    const lines = () => [...card().querySelectorAll('p')].filter((p) => /^(Judged as|No button)/.test(p.textContent))
    expect(lines().map((p) => p.textContent)).toEqual(['Judged as: a form.', 'No button is seen.'])
    expect(lines().every((p) => !p.querySelector('button, a'))).toBe(true)
    act(() => store.$designWatch.set({ ...store.$designWatch.get(), lastEditAt: Date.now() + 10 }))
    expect(lines()).toHaveLength(0)
  })

  it('SRS-24 AC-44 FR-11.6: Show in chat opens the card, focuses its heading, and auto-scroll does not undo it while a message streams', () => {
    const r = review(undefined, { auto: true })
    show([user('u'), msg('m1', { aiReviews: [r] })])
    const chat = container.firstElementChild
    Object.defineProperty(chat, 'scrollHeight', { configurable: true, get: () => 1000 })
    act(() => R.showInChat(r.id))
    expect(document.activeElement).toBe(card().querySelector('h3'))
    expect(findings()).toHaveLength(1)
    expect(R.$reviewFocus.get()).toBeNull()
    chat.scrollTop = 40
    act(() => $streamingMessage.set({ role: 'assistant', content: 'a', isStreaming: true, toolCalls: [] }))
    expect(chat.scrollTop).toBe(40)
    show([user('u'), msg('m1', { aiReviews: [r] }), user('u2')])
    expect(chat.scrollTop).toBe(1000)
  })
})

describe('SRS-24 FR-12.4 the note and the scroll of the chat', () => {
  it('SRS-24 FR-12.4 FR-11.6: "Show in chat" still keeps the card in view while the note appears and goes', () => {
    N.__resetChecksNote()
    const r = review(undefined, { auto: true })
    show([user('u'), msg('m1', { aiReviews: [r] })])
    const chat = container.firstElementChild
    Object.defineProperty(chat, 'scrollHeight', { configurable: true, get: () => 1000 })
    act(() => N.closeChecksNote())
    expect(chat.scrollTop).toBe(1000) // the box changed height: back to the end
    act(() => R.showInChat(r.id))
    chat.scrollTop = 40
    act(() => N.__resetChecksNote())
    act(() => N.closeChecksNote())
    expect(chat.scrollTop).toBe(40)
  })
})

describe('SRS-24 FR-12.4 the note does not move a reader', () => {
  // a chat of 1000 px in a box of 400 px: the end is at scrollTop 600
  const chatAt = () => {
    N.__resetChecksNote()
    act(() => N.closeChecksNote())
    show([user('u'), msg('m1', { aiReviews: [review()] })])
    const chat = container.firstElementChild
    Object.defineProperty(chat, 'scrollHeight', { configurable: true, get: () => 1000 })
    Object.defineProperty(chat, 'clientHeight', { configurable: true, get: () => 400 })
    const scrollTo = (top) => act(() => {
      chat.scrollTop = top
      chat.dispatchEvent(new Event('scroll', { bubbles: true }))
    })
    scrollTo(600)
    return { chat, scrollTo }
  }
  const appear = () => act(() => N.__resetChecksNote())
  const go = () => act(() => N.closeChecksNote())

  it('SRS-24 FR-12.4: scrolled up stays where it is when the note appears and when it goes', () => {
    const { chat, scrollTo } = chatAt()
    scrollTo(100)
    appear()
    expect(chat.scrollTop).toBe(100)
    go()
    expect(chat.scrollTop).toBe(100)
  })

  it('SRS-24 FR-12.4: at the end stays at the end when the note appears and when it goes', () => {
    const { chat } = chatAt()
    appear()
    expect(chat.scrollTop).toBe(1000)
    chat.scrollTop = 580 // the box changed height; no scroll of the reader
    go()
    expect(chat.scrollTop).toBe(1000)
  })

  it('SRS-24 FR-12.4: the smooth scroll to the end, not there yet, still counts as at the end', () => {
    const { chat, scrollTo } = chatAt()
    scrollTo(100)
    act(() => A.$activeConversationMessages.set([...A.$activeConversationMessages.get(), user('u2')]))
    scrollTo(300) // on its way down
    appear()
    expect(chat.scrollTop).toBe(1000)
  })
})

describe('SRS-24 review round 1', () => {
  it('SRS-24 FR-12.5: chunks of a streaming answer do not redraw a stored card', () => {
    show([user('u'), msg('m1', { aiReviews: [review()] })])
    const chunk = (content) => act(() => $streamingMessage.set({ role: 'assistant', content, isStreaming: true, toolCalls: [] }))
    chunk('a')
    const before = drawn.n
    chunk('ab')
    chunk('abc')
    expect(drawn.n).toBe(before)
  })

  it('SRS-24 AC-41: after ignoring everything the card and the announcement say "no open issues or warnings"', () => {
    store.$beautyFile.set({ ...store.$beautyFile.get(), ignored: { 'J:structure@u1': { rule: 'J:structure', level: 'warning', reason: 'hide', at: 1 } } })
    const r = review()
    show([msg('m1', { aiReviews: [r] })])
    expect(card().textContent).toContain('No open issues or warnings on this screen.')
    act(() => R.$reviewAnnouncement.set({ n: 9, id: r.id, status: 'finished' }))
    expect(container.querySelector(':scope > div > [role="status"]').textContent).toBe('AI review of Pricing finished: no open issues or warnings.')
  })

  it('SRS-24 FR-10.3: the level word is visible text beside the name', () => {
    show([msg('m1', { aiReviews: [review()] })])
    const word = [...findings()[0].querySelectorAll('span')].find((s) => s.textContent === 'Warning')
    expect(word.className).not.toContain('visuallyHidden')
    expect(word.previousElementSibling.textContent).toBe('Unclear structure')
  })

  it('SRS-24 FR-12.5: the chat scroller contains its absolutely placed labels', async () => {
    const { readFileSync } = await import('node:fs')
    const { resolve } = await import('node:path')
    const css = readFileSync(resolve(process.cwd(), 'src/components/Chat/ChatMessages/ChatMessages.module.css'), 'utf8')
    expect(css.match(/\.chatMessages \{[^}]*\}/)[0]).toContain('position: relative;')
  })
})

describe('SRS-24 review round 2', () => {
  it('SRS-24 AC-49: a message that is there but no longer streams leaves the buttons usable', () => {
    show([msg('m1', { aiReviews: [review()] })])
    act(() => $streamingMessage.set({ role: 'assistant', content: '', isStreaming: false, toolCalls: [] }))
    expect(inCard('Ask the agent to fix this one').getAttribute('aria-disabled')).toBe('false')
    click(inCard('Ask the agent to fix this one'))
    expect($draftRequest.get()).not.toBeNull()
  })
})
