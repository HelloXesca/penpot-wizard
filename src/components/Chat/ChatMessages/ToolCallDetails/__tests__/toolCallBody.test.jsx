// SRS-24 FR-12: the keyboard does not reach into a closed tool row.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/stores/toolsStore', () => ({ getToolById: () => null }))
vi.mock('@/stores/agentsStore', () => ({ getAgentById: () => null }))

const { default: ToolCallDetails } = await import('../ToolCallDetails.jsx')

let container
let root
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('SRS-24 FR-12 closed tool rows', () => {
  it('SRS-24 FR-12: a closed tool row\'s body is inert, an open one is not', () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    const call = { toolCallId: 't1', toolName: 'read', state: 'success', input: { path: '/x' }, output: { success: true, message: 'm', payload: { a: 1 } } }
    act(() => root.render(<ToolCallDetails toolCall={call} />))
    const header = container.querySelector('[aria-expanded]')
    const body = header.parentElement.lastElementChild
    expect(body.hasAttribute('inert')).toBe(true)
    act(() => header.click())
    expect(body.hasAttribute('inert')).toBe(false)
    act(() => header.click())
    expect(body.hasAttribute('inert')).toBe(true)
  })
})
