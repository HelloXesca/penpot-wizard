// SRS-18 FR-18.5: a diagram is drawn only once the message has finished streaming.
import { describe, it, expect, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

const render = vi.fn(async (id) => ({ svg: `<svg id="${id}"><text>ok</text></svg>` }))
vi.mock('mermaid', () => ({ default: { initialize: vi.fn(), render } }))

import StreamingMessageView from '../StreamingMessageView'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

describe('SRS-18 StreamingMessageView', () => {
  it('SRS-18 AC-18.3: StreamingMessageView gates diagrams on isStreaming', async () => {
    const content = '```mermaid\nflowchart TD\nA-->B\n```'
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const flush = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)) }) }
    act(() => root.render(<StreamingMessageView message={{ content, isStreaming: true }} />))
    await flush()
    expect(container.querySelector('pre code.language-mermaid')).not.toBeNull()
    expect(container.querySelector('[role="img"]')).toBeNull()
    expect(render).not.toHaveBeenCalled()
    act(() => root.render(<StreamingMessageView message={{ content, isStreaming: false }} />))
    await flush()
    expect(render).toHaveBeenCalledTimes(1)
    expect(container.querySelector('[role="img"] svg')).not.toBeNull()
    act(() => root.unmount())
    container.remove()
  })
})
