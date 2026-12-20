// SRS-18 NFR-18.3: mermaid is not imported unless a mermaid block renders.
import { describe, it, expect, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

const factoryRuns = vi.hoisted(() => ({ count: 0 }))
vi.mock('mermaid', () => {
  factoryRuns.count += 1
  return { default: { initialize: vi.fn(), render: vi.fn() } }
})

import SafeMarkdown from '../SafeMarkdown'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

describe('SRS-18 MermaidDiagram lazy loading', () => {
  it('SRS-18 AC-18.2: a message without a mermaid block never loads mermaid', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    act(() => root.render(<SafeMarkdown>{'```js\nx\n```\n\nhello'}</SafeMarkdown>))
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    expect(factoryRuns.count).toBe(0)
    act(() => root.unmount())
  })
})
