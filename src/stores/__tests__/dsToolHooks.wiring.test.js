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
const { CODE_MODE_AGENTS, codeModeOf, resolveAgentToolset } = await import('@/codeMode/agentMode')
const { componentBuilderAgent } = await import('@/assets/agents/componentBuilderAgent')
const { PluginMessageType } = await import('@/types/types')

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

// SRS-34 plan 6.8: with scripts alone, the ComponentBuilder still opens pages by tool calls only
describe('a listed ComponentBuilder and the way back', () => {
  beforeEach(() => { CODE_MODE_AGENTS.push('component-builder') })
  afterEach(() => { CODE_MODE_AGENTS.length = 0; onStream = async () => {} })

  const newPage = async () => (await execute('create-page', { name: 'Design system', open: true })).payload.pageId
  const build = () => queryAgent({ id: 'component-builder', query: { query: 'build' } })
  const userOpens = async (pageId) => {
    b.f.setActivePage(pageId)
    window.dispatchEvent(new MessageEvent('message', { data: { type: PluginMessageType.PAGE_CHANGE, payload: { pageId } } }))
    await new Promise((resolve) => setTimeout(resolve))
  }

  it('SRS-25 AC-4: create-page is a tool call for it, not a function of a script', () => {
    expect(resolveAgentToolset(componentBuilderAgent).toolIds).toContain('create-page')
    expect(codeModeOf(componentBuilderAgent).apiToolIds).not.toContain('create-page')
  })

  it.each([
    ['ends', null],
    ['is stopped', Object.assign(new Error('stopped'), { name: 'AbortError' })],
    ['fails', new Error('the model is gone')],
  ])('SRS-25 AC-4: the user is back on their page when the run %s', async (_name, thrown) => {
    let during
    let made
    onStream = async () => {
      made = await newPage()
      during = b.f.activePageId()
      if (thrown) throw thrown
    }
    await build().catch(() => {})
    expect(during).toBe(made)
    expect(made).not.toBe(b.pageIds[0])
    expect(b.f.activePageId()).toBe(b.pageIds[0])
  })

  it('SRS-25 AC-4: a user who opens another page during the run is not pulled back', async () => {
    onStream = async () => {
      await newPage()
      await userOpens(b.pageIds[1])
    }
    await build()
    expect(b.f.activePageId()).toBe(b.pageIds[1])
  })

  it('SRS-25 AC-4: a second run takes the user back to the page they are on then', async () => {
    let made
    onStream = async () => { made = await newPage() }
    await build()
    expect(b.f.activePageId()).toBe(b.pageIds[0])
    b.f.setActivePage(b.pageIds[1])
    onStream = async () => { await execute('open-page', { pageId: made }) }
    await build()
    expect(b.f.activePageId()).toBe(b.pageIds[1])
  })
})
