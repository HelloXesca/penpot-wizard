// @covers SRS-14 AC-7: the session cost next to the title and its breakdown (FR-7.1 to FR-7.4, D-2, NFR-4).
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { SWITCHES } from '@/utils/switches'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/stores/agentsStore', () => ({
  getAgentById: (id) => ({ director: { name: 'Director' }, drawer: { name: 'Drawer' } }[id] || null),
}))

const { $activeConversationId } = await import('@/stores/activeConversationStore')
const { recordUsage, loadUsage, resetUsageStoreForTests } = await import('@/stores/usageStore')
const { default: SessionCost } = await import('../SessionCost')
const { default: AgentBadge } = await import('@/components/Chat/ChatMessages/AgentBadge/AgentBadge')

const CONV = 'conv-ui'
const add = (e) => act(() => recordUsage(CONV, { agentId: 'director', inputTokens: 100, outputTokens: 10, ...e }))

let container
let root
const render = (ui = <SessionCost />) => act(() => root.render(ui))
const q = (sel) => container.querySelector(sel)
const button = () => q('button')

beforeEach(() => {
  resetUsageStoreForTests()
  act(() => {
    $activeConversationId.set(CONV)
    loadUsage(CONV)
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('SRS-14 AC-7: the header amount (FR-7.1)', () => {
  it('shows nothing before the first call', () => {
    render()
    expect(button()).toBeNull()
  })

  it('shows the total, "<$0.01", "about", and "+" with how many calls lack a cost', () => {
    render()
    add({ id: 'a', cost: 0.004, costSource: 'provider' })
    expect(button().textContent).toBe('<$0.01')
    add({ id: 'b', cost: 0.42, costSource: 'provider' })
    expect(button().textContent).toBe('$0.42')
    add({ id: 'c', cost: 0.1, costSource: 'estimate', priceSource: 'openrouter-list', priceDate: '2026-12-20' })
    expect(button().textContent).toBe('~$0.52')
    add({ id: 'd', cost: null, costSource: 'unknown' })
    expect(button().textContent).toBe('~$0.52+')
    expect(button().title).toBe('Cost not reported for 1 call (stopped or not in the price list)')
    expect(button().getAttribute('aria-label')).toBe('Conversation cost: about $0.52+. Show the cost per agent')
  })
})

describe('SRS-14 AC-7: the breakdown (FR-7.2 to FR-7.4)', () => {
  it('opens a dialog with one row per agent, highest first, then the total and the sources', () => {
    add({ id: 'a', cost: 0.1, costSource: 'provider' })
    add({ id: 'b', agentId: 'drawer', cost: 0.3, costSource: 'estimate', priceSource: 'openai-table', priceDate: '2026-12-19' })
    add({ id: 'c', agentId: 'background', cost: null, costSource: 'unknown' })
    render()
    act(() => button().click())
    const dialog = q('[role="dialog"]')
    expect(dialog).not.toBeNull()
    expect(button().getAttribute('aria-expanded')).toBe('true')
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')).textContent).toBe('Cost of this conversation')
    const rows = [...dialog.querySelectorAll('tbody tr')].map((tr) => tr.querySelector('th').firstChild.textContent)
    expect(rows).toEqual(['Drawer', 'Director', SWITCHES.fastEdits ? 'Background (titles, images, design judge, fast edits)' : 'Background (titles, images, design judge)'])
    expect(dialog.querySelector('tbody tr:last-child').textContent).toContain('Cost not reported for 1 call')
    expect(dialog.querySelector('tbody tr:last-child td:last-child').textContent).toBe('—')
    expect(dialog.querySelector('tfoot').textContent).toContain('about $0.40+')
    expect(dialog.textContent).toContain("Reported by OpenRouter. Estimated from OpenAI's prices of 2026-12-19.")
  })

  it('closes with Escape and gives the focus back to the button', () => {
    add({ id: 'a', cost: 0.1, costSource: 'provider' })
    render()
    act(() => button().click())
    act(() => q('[role="dialog"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(q('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(button())
  })

  it('says when earlier messages have no cost data', () => {
    globalThis.localStorage.setItem('messages_v2_old', JSON.stringify([{ role: 'user', content: 'hi', timestamp: new Date().toISOString() }]))
    act(() => {
      $activeConversationId.set('old')
      loadUsage('old')
    })
    render()
    expect(button().textContent).toBe('—')
    act(() => button().click())
    expect(q('[role="dialog"]').textContent).toContain('No cost data for earlier messages.')
  })

  it('mentions the beauty review answers', () => {
    add({ id: 'a', cost: 0.2, costSource: 'provider', tag: 'beauty-review' })
    render()
    act(() => button().click())
    expect(q('[role="dialog"]').textContent).toContain('Agent answers to Page check: $0.20 (included above)')
  })
})

describe('SRS-14 D-2: the cost of one answer in its agent badge', () => {
  it('sums the answer\'s calls, sub-agents included', () => {
    add({ id: 'a', cost: 0.01, costSource: 'provider', costKey: 'k1' })
    add({ id: 'b', agentId: 'drawer', cost: 0.0023, costSource: 'provider', costKey: 'k1' })
    add({ id: 'c', cost: 5, costSource: 'provider', costKey: 'k2' })
    render(<AgentBadge agentId="director" costKey="k1" />)
    expect(q('span[title]').title).toBe('Cost of this answer: $0.0123')
  })

  it('no tooltip for an answer without a cost key', () => {
    render(<AgentBadge agentId="director" />)
    expect(container.querySelector('[title]')).toBeNull()
  })
})
