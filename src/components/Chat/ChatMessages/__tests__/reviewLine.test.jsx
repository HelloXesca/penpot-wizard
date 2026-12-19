// SRS-15 AC-18 (FR-21.4): the review is one muted line, never a bubble.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

vi.mock('../SafeMarkdown', () => ({ default: ({ children }) => <span>{children}</span> }))
vi.mock('../ToolCallDetails/ToolCallDetails', () => ({ default: () => null }))
vi.mock('../AgentBadge/AgentBadge', () => ({ default: () => null }))

const { default: MessageHistory } = await import('../MessageHistory')

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let roots = []
function render(messages) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  act(() => root.render(<MessageHistory messages={messages} />))
  roots.push([root, container])
  return container
}
afterEach(() => {
  for (const [root, c] of roots) { act(() => root.unmount()); c.remove() }
  roots = []
})

const msg = (extra) => ({ id: Math.random().toString(36), role: 'system', content: 'SECRET TEXT <beauty-suggestions>', hidden: true, timestamp: new Date(), ...extra })

describe('SRS-15 AC-18 the review line (FR-21.4)', () => {
  it('SRS-15 AC-18: one suggestion', () => {
    const c = render([msg({ beautyReview: true, reviewCount: 1 })])
    expect(c.textContent).toBe('Beauty review: 1 suggestion sent to the agent')
    expect(c.querySelector('[role="note"]')).toBeTruthy()
  })

  it('SRS-15 AC-18: three suggestions, and the review text is not in the page', () => {
    const c = render([msg({ beautyReview: true, reviewCount: 3 })])
    expect(c.textContent).toContain('3 suggestions')
    expect(c.textContent).not.toContain('SECRET')
  })

  it('SRS-15 AC-18: other hidden messages still render nothing', () => {
    expect(render([msg({}), msg({ role: 'user' })]).textContent).toBe('')
  })
})
