// SRS-34 AC-7: a new message in a chat of 120 formats one message (FR-4.7), also with search notices in it.
// @covers SRS-34 FR-4.7
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

const formatted = vi.hoisted(() => vi.fn())
vi.mock('react-markdown', () => ({
  default: ({ children }) => { formatted(children); return <div>{children}</div> },
  defaultUrlTransform: (url) => url,
}))

import MessageHistory from '../MessageHistory'
import { NOTICE_TEXTS } from '@/projectSearch/uiTexts'
import { $reuseLines } from '@/stores/reuseLineStore'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const made = (i, role = i % 2 ? 'assistant' : 'user') => ({ id: `m${i}`, role, content: `text ${i}`, timestamp: new Date(0) })
/** A reply whose search of the design left a library out. */
const withNotice = (i) => ({
  ...made(i, 'assistant'),
  toolCalls: [{ toolCallId: `c${i}`, toolName: 'glob', input: { pattern: '/project/**' }, state: 'success', output: { payload: { status: 'ok', notConnected: ['Icons'] } } }],
})

let container
let root
const show = (messages) => act(() => root.render(<MessageHistory messages={messages} />))

beforeEach(() => {
  container = document.createElement('div')
  root = createRoot(container)
  formatted.mockClear()
})
afterEach(() => act(() => root.unmount()))

describe('SRS-34 AC-7: MessageHistory', () => {
  it.each([
    ['plain messages', made(1, 'assistant')],
    ['a reply with a search notice', withNotice(1)],
  ])('SRS-34 AC-7: with %s, a new message in a chat of 120 formats only itself', (name, second) => {
    const messages = Array.from({ length: 120 }, (_, i) => (i === 1 ? second : made(i)))
    show(messages)
    expect(formatted).toHaveBeenCalledTimes(60)
    const noticed = () => container.textContent.includes(NOTICE_TEXTS.unconnected(['Icons'], 1))
    expect(noticed()).toBe(Boolean(second.toolCalls))

    formatted.mockClear()
    const answered = [...messages, made(121, 'assistant')]
    show(answered)
    expect(formatted.mock.calls).toEqual([['text 121']])

    formatted.mockClear()
    show([...answered, made(122, 'user')])
    show([...answered, made(122, 'user')]) // only the array is new
    expect(formatted).not.toHaveBeenCalled()
    expect(noticed()).toBe(Boolean(second.toolCalls))
    expect(container.textContent).toContain('text 122')
  })
})

describe('SRS-26 FR-4.3: MessageHistory', () => {
  it('a message without a line is not drawn again when another gets one', () => {
    const messages = Array.from({ length: 6 }, (_, i) => made(i))
    messages.forEach((m) => { m.timestamp = new Date(0); vi.spyOn(m.timestamp, 'toLocaleTimeString') }) // one call per draw
    show(messages)
    messages.forEach((m) => m.timestamp.toLocaleTimeString.mockClear())
    act(() => $reuseLines.set({ m5: { count: 2, keys: ['k'], closed: false } }))
    expect(messages.map((m) => m.timestamp.toLocaleTimeString.mock.calls.length)).toEqual([0, 0, 0, 0, 0, 1])
    expect(container.textContent).toContain('This reply left 2 parts that do not use your library.')
    act(() => $reuseLines.set({}))
  })
})
