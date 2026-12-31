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
