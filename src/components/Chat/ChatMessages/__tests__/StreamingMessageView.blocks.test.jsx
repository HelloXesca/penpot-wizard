// SRS-34 NFR-2: while an answer streams, finished blocks are formatted once; the finished answer is formatted whole.
// @covers SRS-34 NFR-2
import { describe, it, expect, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

const formatted = vi.hoisted(() => vi.fn())
vi.mock('react-markdown', () => ({
  default: ({ children }) => { formatted(children); return <div>{children}</div> },
  defaultUrlTransform: (url) => url,
}))

import StreamingMessageView from '../StreamingMessageView'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

describe('SRS-34 StreamingMessageView', () => {
  it('formats each finished block once over 100 updates of a 20-block answer, then the whole answer once', () => {
    const blocks = Array.from({ length: 20 }, (_, i) => `Paragraph ${i} with some words in it.\n\n`)
    const whole = blocks.join('')
    const root = createRoot(document.createElement('div'))
    const show = (content, isStreaming) => act(() => root.render(<StreamingMessageView message={{ content, isStreaming }} />))
    for (let i = 1; i <= 100; i += 1) show(whole.slice(0, Math.ceil((whole.length * i) / 100)), true)

    const calls = formatted.mock.calls.map(([t]) => t)
    for (const block of blocks.slice(0, -1)) expect(calls.filter((t) => t === block)).toHaveLength(1)
    // never more than the last two blocks at a time
    expect(Math.max(...calls.map((t) => t.length))).toBeLessThanOrEqual(2 * blocks[19].length)

    formatted.mockClear()
    show(whole, false)
    expect(formatted.mock.calls).toEqual([[whole]])
    act(() => root.unmount())
  })
})
