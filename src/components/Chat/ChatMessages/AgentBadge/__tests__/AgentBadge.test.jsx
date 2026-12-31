// SRS-7: the agent badge shows the intelligence level the answer ran on.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

vi.mock('@/stores/agentsStore', () => ({ getAgentById: () => ({ name: 'PenpotWizard', icon: null }) }))
vi.mock('@/utils/agentIcons', () => ({ AgentIcon: () => null }))

const { default: AgentBadge } = await import('../AgentBadge')

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let container
let root
beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('AgentBadge level (SRS-7)', () => {
  it('shows the level next to the agent name, with the model in the tooltip', () => {
    act(() => root.render(<AgentBadge agentId="penpot-wizard" level="high" modelId="gpt-6.2-sol" />))
    expect(container.textContent).toBe('PenpotWizardHigh')
    const level = [...container.querySelectorAll('span')].find((s) => s.textContent === 'High')
    expect(level.getAttribute('title')).toBe('High · gpt-6.2-sol')
  })

  it('shows no level for messages saved before levels existed, or an unknown level', () => {
    act(() => root.render(<AgentBadge agentId="penpot-wizard" />))
    expect(container.textContent).toBe('PenpotWizard')
    act(() => root.render(<AgentBadge agentId="penpot-wizard" level="max" />))
    expect(container.textContent).toBe('PenpotWizard')
  })
})

describe('AgentBadge fast edit (SRS-34)', () => {
  it('SRS-34 AC-25: an answer done by code says so', () => {
    act(() => root.render(<AgentBadge agentId="penpot-wizard" fastEdit />))
    expect(container.textContent).toBe('PenpotWizardFast edit')
  })
})
