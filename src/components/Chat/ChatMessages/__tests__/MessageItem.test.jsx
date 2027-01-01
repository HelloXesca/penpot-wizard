// SRS-34 AC-7: a new message in a chat of 120 formats one message (FR-4.7).
// @covers SRS-34 FR-4.7
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

const formatted = vi.hoisted(() => vi.fn())
vi.mock('react-markdown', () => ({
  default: ({ children }) => { formatted(children); return <div>{children}</div> },
  defaultUrlTransform: (url) => url,
}))

// not memoised itself, so it counts the drawings of the message it is in
const badges = vi.hoisted(() => vi.fn())
vi.mock('../AgentBadge/AgentBadge', () => ({ default: ({ agentId }) => { badges(agentId); return null } }))
vi.mock('../AiReviewCard', () => ({ default: ({ review }) => <div>card {review.id}</div> }))

import MessageItem from '../MessageItem'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const made = (i, role = i % 2 ? 'assistant' : 'user') => ({ id: `m${i}`, role, content: `text ${i}`, timestamp: new Date(0) })
const list = (messages) => <>{messages.map((m) => <MessageItem key={m.id} message={m} />)}</>

let container
let root
beforeEach(() => {
  container = document.createElement('div')
  root = createRoot(container)
  formatted.mockClear()
})
afterEach(() => act(() => root.unmount()))

describe('SRS-34 AC-7: MessageItem', () => {
  it('SRS-34 AC-7: a new message in a chat of 120 formats only itself', () => {
    const messages = Array.from({ length: 120 }, (_, i) => made(i))
    act(() => root.render(list(messages)))
    expect(formatted).toHaveBeenCalledTimes(60)

    formatted.mockClear()
    const answered = [...messages, made(121, 'assistant')]
    act(() => root.render(list(answered)))
    expect(formatted.mock.calls).toEqual([['text 121']])

    formatted.mockClear()
    act(() => root.render(list([...answered, made(122, 'user')])))
    act(() => root.render(list([...answered, made(122, 'user')])))
    expect(formatted).not.toHaveBeenCalled()
    expect(container.textContent).toContain('text 122')
  })

  it('SRS-34 AC-7: a new message draws only itself, not the others', () => {
    const messages = [1, 3, 5].map((i) => ({ ...made(i), agentId: `agent ${i}` }))
    act(() => root.render(list(messages)))
    badges.mockClear()
    act(() => root.render(list([...messages, { ...made(7), agentId: 'agent 7' }])))
    expect(badges.mock.calls).toEqual([['agent 7']])
  })

  it('draws a message again when only its AI reviews change, without formatting its text again', () => {
    const answer = made(1)
    act(() => root.render(list([answer])))
    formatted.mockClear()
    act(() => root.render(list([{ ...answer, aiReviews: [{ id: 'r1', auto: true }] }])))
    expect(container.textContent).toContain('card r1')
    expect(formatted).not.toHaveBeenCalled()
    act(() => root.render(list([{ ...answer, aiReviews: [{ id: 'r1', auto: true }, { id: 'r2', auto: true }] }])))
    expect(container.textContent).toContain('card r2')
    expect(formatted).not.toHaveBeenCalled()
  })

  it('draws a changed message again, a hidden one not at all, and the page check as one line', () => {
    const answer = made(1)
    act(() => root.render(list([answer])))
    act(() => root.render(list([{ ...answer, content: 'changed' }])))
    expect(formatted.mock.calls).toEqual([['text 1'], ['changed']])

    act(() => root.render(list([{ ...made(2, 'system'), hidden: true }])))
    expect(container.textContent).toBe('')
    act(() => root.render(list([{ ...made(3, 'system'), hidden: true, beautyReview: true, reviewCount: 1 }])))
    expect(container.textContent).toBe('Page check: 1 suggestion sent to the agent')
  })
})

describe('SRS-20 FR-8.5: the stop line of an answer', () => {
  it('SRS-20 FR-8.5: one saved wrapped in JSON is shown as the line; other texts stay as they are', () => {
    const old = { ...made(1), content: JSON.stringify({ text: '⚠️ _Stopped by you._' }) }
    const other = { ...made(3), content: '{"text":"mine"}' }
    act(() => root.render(list([old, other])))
    expect(formatted.mock.calls).toEqual([['⚠️ _Stopped by you._'], ['{"text":"mine"}']])
  })
})
