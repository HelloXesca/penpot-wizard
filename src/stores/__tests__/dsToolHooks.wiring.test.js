// SRS-25 FR-1.6: the hooks are reached from a tool's execute and from the run of a sub-agent.
import './beautyMemoryStorage'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

let onStream = async () => {}
const agent = { instance: { stream: async () => { await onStream(); return { fullStream: (async function* () {})() } } } }

vi.mock('@/stores/agentsStore', async () => {
  const { atom } = await import('nanostores')
  return {
    getAgentById: () => agent, initializeAgents: () => {}, setActiveAgent: () => {},
    $activeAgent: atom('penpot-wizard'), $agentsData: atom([]), $combinedAgents: atom([]),
  }
})
vi.mock('@/utils/pluginUtils', async (original) => {
  const { dispatchClientQuery } = await import('@/plugin/dispatch')
  return { ...(await original()), sendMessageToPlugin: (type, payload) => dispatchClientQuery(type, payload) }
})

const { initializeTools, getToolById } = await import('@/stores/toolsStore')
const { queryAgent } = await import('@/utils/agentUtils')
const { resetDsHomeStoreForTests } = await import('@/stores/dsHomeStore')
const { resetDsToolHooksForTests, OUTSIDE_HOME } = await import('@/stores/dsToolHooks')
const { buildFile } = await import('@/utils/__tests__/dsHomeFixtures')

const { enterOuterUndo, leaveOuterUndo } = await import('@/plugin/api10/undoDepth')

const builder = { toolCallId: 't', experimental_context: { delegationChain: ['penpot-wizard', 'component-builder'] } }
const execute = (id, input) => getToolById(id).instance.execute(input, builder)
let b

beforeEach(async () => {
  resetDsHomeStoreForTests()
  resetDsToolHooksForTests()
  b = buildFile([{ name: 'Page 1', boards: [{ name: 'Screen', other: 1 }] }, { name: 'Two' }])
  globalThis.penpot = b.f.penpot
  await initializeTools()
})
afterEach(() => { resetDsHomeStoreForTests(); resetDsToolHooksForTests(); delete globalThis.penpot })

describe('the wiring of the hooks', () => {
  it('AC-4 (FR-1.6): create-component as the agents call it carries the sentence', async () => {
    const card = b.f.childOf(b.ids['Page 1/Screen'], 'board', { name: 'Card' })
    const out = await execute('create-component', { shapeIds: [card], name: 'Card' })
    expect(out.message).toContain(OUTSIDE_HOME)
  })

  it('SRS-38 FR-1.4: a chat tool used while a script runs does not give the agent the ids noted for it', async () => {
    const card = b.f.childOf(b.ids['Page 1/Screen'], 'board', { name: 'Card' })
    enterOuterUndo()
    const out = await execute('create-component', { shapeIds: [card], name: 'Card' })
    leaveOuterUndo()
    expect(out.payload.componentId).toBeTruthy()
    expect(out.payload).not.toHaveProperty('madeIds')
  })

  it('AC-4 (FR-1.6): a run of the Component Builder that opened a page ends on the user\'s page', async () => {
    let during
    onStream = async () => {
      await execute('open-page', { pageId: b.pageIds[1] })
      during = b.f.activePageId()
    }
    await queryAgent({ id: 'component-builder', query: { query: 'build' } })
    expect(during).toBe(b.pageIds[1])
    expect(b.f.activePageId()).toBe(b.pageIds[0])
  })
})
