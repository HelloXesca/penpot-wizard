// SRS-18 FR-18.6.1: a failed library import falls back to the code block.
import { describe, it, expect, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

vi.mock('mermaid', () => {
  throw new Error('chunk failed to load')
})

import SafeMarkdown from '../SafeMarkdown'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

describe('SRS-18 MermaidDiagram load failure', () => {
  it('SRS-18 AC-18.5: a failed import shows the code block and the load error line, and does not throw', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const md = '```mermaid\nflowchart TD\nA-->B\n```\n\n```mermaid\ngraph LR\nC-->D\n```'
    act(() => root.render(<SafeMarkdown>{md}</SafeMarkdown>))
    for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    expect(container.querySelectorAll('pre code')).toHaveLength(2)
    const notes = [...container.querySelectorAll('[role="note"]')].map((n) => n.textContent)
    expect(notes).toEqual(Array(2).fill("Couldn't load the diagram tool, so the code is shown instead. Reopen the plugin to try again."))
    act(() => root.unmount())
    warn.mockRestore()
  })
})
