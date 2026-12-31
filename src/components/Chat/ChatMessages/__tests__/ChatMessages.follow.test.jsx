// SRS-34 FR-4: the chat follows the end of an answer only while the reader is at the end. jsdom has no
// layout, so the sizes of the box are set by the test.
// @covers SRS-34 FR-4.1
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

vi.mock('@/assets/agents/agents', () => ({ agents: [] }))
vi.mock('@/stores/conversationActionsStore', () => ({ sendUserMessage: vi.fn() }))
vi.mock('../AgentBadge/AgentBadge', () => ({ default: () => null }))

const A = await import('@/stores/activeConversationStore')
const S = await import('@/stores/streamingMessageStore')
const P = await import('@/stores/approvalStore')
const R = await import('@/stores/aiReviewStore')
const { default: ChatMessages } = await import('../ChatMessages')

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const msg = (id, role = 'assistant') => ({ id, role, content: `text ${id}`, timestamp: new Date(0) })
const HEIGHT = 400
let container
let root
let chat
let height

/** A scroll of the reader, or one step of a smooth scroll. */
const scrollTo = (top) => act(() => {
  chat.scrollTop = top
  chat.dispatchEvent(new Event('scroll', { bubbles: true }))
})
/** The answer gets longer by 100 px. */
const grow = () => act(() => {
  height += 100
  S.updateStreamingContent(`${S.$streamingMessage.get().content}more `)
})
const end = () => height - HEIGHT
// the browser keeps scrollTop within the content; jsdom does not, so "at the end" is scrollTop >= end
const atEnd = () => chat.scrollTop >= end()

beforeEach(() => {
  height = 1000
  A.$activeConversationId.set('c1')
  A.$activeConversationMessages.set([msg('u1', 'user'), msg('a1')])
  S.startStreaming('s1', null)
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  act(() => root.render(<ChatMessages />))
  chat = container.firstChild
  Object.defineProperty(chat, 'scrollHeight', { configurable: true, get: () => height })
  Object.defineProperty(chat, 'clientHeight', { configurable: true, get: () => HEIGHT })
  grow()
  scrollTo(end())
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  R.$reviewFocus.set(null)
  S.finalizeStreaming()
  P.$pendingApprovals.set([])
  A.clearActiveConversation()
})

describe('SRS-34 FR-4: following the end of the chat', () => {
  it('follows while the reader is at the end', () => {
    grow()
    grow()
    expect(atEnd()).toBe(true)
  })

  it.each([[200], [10], [3]])('does not pull back a reader who scrolled up %s px', (up) => {
    scrollTo(end() - up)
    const where = chat.scrollTop
    grow()
    grow()
    expect(chat.scrollTop).toBe(where)
  })

  it('does not pull back a reader whose scroll event has not come yet', () => {
    act(() => { chat.scrollTop = end() - 10 })
    const where = chat.scrollTop
    grow()
    expect(chat.scrollTop).toBe(where)
  })

  const wheel = (target, deltaY, init) => act(() => {
    target.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, ...init }))
  })

  it('stops following on a wheel move up, before the box has moved', () => {
    wheel(chat, -40)
    const where = chat.scrollTop
    grow()
    expect(chat.scrollTop).toBe(where)
  })

  it('does not take the late event of its own move to the end for the reader coming back', () => {
    wheel(chat, -40)
    scrollTo(chat.scrollTop) // nothing has moved
    const where = chat.scrollTop
    grow()
    expect(chat.scrollTop).toBe(where)
  })

  it('goes on following on a wheel move down, or one up that a box inside the chat takes', () => {
    const inner = chat.appendChild(document.createElement('pre'))
    inner.scrollTop = 30
    wheel(inner, -40)
    wheel(chat, 40)
    grow()
    expect(atEnd()).toBe(true)
    inner.remove()
  })

  it.each([
    ['a zoom (Ctrl or pinch)', -40, { ctrlKey: true }],
    ['a mostly sideways move', -10, { deltaX: 40 }],
  ])('goes on following on %s', (_, deltaY, init) => {
    wheel(chat, deltaY, init)
    grow()
    expect(atEnd()).toBe(true)
  })

  const pressEnd = (target) => act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }))
  })

  it.each([
    ['the chat', () => chat],
    ['an element inside the chat', () => chat.firstElementChild],
    ['the page, with nothing focused', () => document.body],
  ])('goes to the end and follows on the End key from %s', (_, target) => {
    scrollTo(100)
    pressEnd(target())
    grow()
    expect(atEnd()).toBe(true)
  })

  it.each([
    ['a text field in the chat', () => chat.appendChild(document.createElement('textarea'))],
    ['an element outside the chat', () => document.body.appendChild(document.createElement('button'))],
    ['the page while a panel covers the chat', () => {
      container.setAttribute('inert', '')
      return document.body
    }],
  ])('leaves the End key alone from %s', (_, target) => {
    scrollTo(100)
    const element = target()
    pressEnd(element)
    grow()
    expect(chat.scrollTop).toBe(100)
    if (element !== document.body) element.remove()
  })

  it('stops listening for the End key when the chat is closed', () => {
    const remove = vi.spyOn(document, 'removeEventListener')
    act(() => root.render(null))
    expect(remove).toHaveBeenCalledWith('keydown', expect.any(Function))
    remove.mockRestore()
  })

  it('stays at the end at once, not smoothly', () => {
    chat.scrollTo = vi.fn()
    grow()
    expect(chat.scrollTo).toHaveBeenCalledWith({ top: height, behavior: 'instant' })
  })

  it('lets "Show in chat" go when the user sends a message', () => {
    act(() => R.$reviewFocus.set({ id: 'r1' }))
    const where = chat.scrollTop
    grow()
    expect(chat.scrollTop).toBe(where) // held
    act(() => A.$activeConversationMessages.set([...A.$activeConversationMessages.get(), msg('u2', 'user')]))
    grow()
    expect(chat.scrollTop).toBe(height) // jsdom keeps what is set: the new end was set after the growth
  })

  it('follows again when the reader scrolls back to the end', () => {
    scrollTo(100)
    grow()
    expect(chat.scrollTop).toBe(100)
    scrollTo(end() - 20) // near enough
    grow()
    expect(atEnd()).toBe(true)
  })

  it('does not take growth, or a smooth scroll still on its way, for a scroll up', () => {
    height += 500 // a diagram is drawn: no scroll of anyone
    scrollTo(chat.scrollTop + 50) // the smooth scroll has moved a bit and is far from the end
    grow()
    expect(atEnd()).toBe(true)
  })

  it('does not take shorter content, which the browser scrolls up to its new end, for a scroll up', () => {
    height -= 300
    scrollTo(end())
    grow()
    expect(atEnd()).toBe(true)
  })

  it("goes to the end for the user's own new message, not for another message", () => {
    scrollTo(100)
    act(() => A.$activeConversationMessages.set([...A.$activeConversationMessages.get(), msg('a2')]))
    expect(chat.scrollTop).toBe(100)
    act(() => A.$activeConversationMessages.set([...A.$activeConversationMessages.get(), msg('u2', 'user')]))
    expect(atEnd()).toBe(true)
  })

  it('goes to the end when another chat is opened, also one with no message of the user', () => {
    act(() => A.$activeConversationMessages.set([msg('g1')]))
    scrollTo(100)
    act(() => {
      A.$activeConversationId.set('c2')
      A.$activeConversationMessages.set([msg('g2')])
    })
    expect(atEnd()).toBe(true)
  })

  it('goes to the end for a new approval card, not when a card is answered', () => {
    scrollTo(100)
    act(() => P.$pendingApprovals.set([{ id: 'ap1' }]))
    expect(atEnd()).toBe(true)
    scrollTo(end()) // the browser reports where the jump arrived
    scrollTo(100)
    act(() => P.$pendingApprovals.set([]))
    grow()
    expect(chat.scrollTop).toBe(100)
  })
})
