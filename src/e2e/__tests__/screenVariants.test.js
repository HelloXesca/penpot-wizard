// Spike 6.17, test build only: the variants of the Drawers of build-screens, and what is watched of their steps.
import { installStorage } from '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeAll } from 'vitest'
// first: the tool modules and the stores import each other; the app reaches them through the tools store
import '@/stores/toolsStore'
import { $combinedAgents, buildAgentRuntime } from '@/stores/agentsStore'
import { drawerQuery, DRAWER_RULES } from '@/utils/screenBuild'
import { panelScreensVariant, T1_RULES, T2_RULE, T1B_TOOLS } from '../screenVariants.js'
import { tapDrawer, readBoardIds } from '../drawerTap.js'

beforeAll(() => { installStorage() })

const rules = () => drawerQuery({ screen: {}, board: {}, style: '', others: [] }).rules
const tools = () => Object.keys(buildAgentRuntime($combinedAgents.get().find((a) => a.id === 'drawer'), { engineAvailable: true }).tools)

describe('panel-screens-variant', () => {
  const shipped = [...DRAWER_RULES]

  it('off by default, and off again gives the shipped rules and tools', () => {
    expect(tools()).toEqual(expect.arrayContaining(T1B_TOOLS))
    panelScreensVariant({ t1: 'tools', t2: true })
    expect(panelScreensVariant({ t1: 'off', t2: false })).toMatchObject({ t1: 'off', t2: false, drawerTools: T1B_TOOLS })
    expect(rules()).toEqual(shipped)
    expect(tools()).toEqual(expect.arrayContaining(T1B_TOOLS))
  })

  it('T1 adds the one review round, T1b also takes the two tools away, T2 replaces the script rule', () => {
    panelScreensVariant({ t1: 'rules' })
    expect(rules()).toEqual([...shipped.slice(0, -1), ...T1_RULES, shipped.at(-1)])
    expect(tools()).toEqual(expect.arrayContaining(T1B_TOOLS))
    panelScreensVariant({ t1: 'tools' })
    for (const id of T1B_TOOLS) expect(tools()).not.toContain(id)
    panelScreensVariant({ t1: 'off', t2: true })
    expect(rules()).toHaveLength(shipped.length)
    expect(rules()).toContain(T2_RULE)
    expect(rules().join()).not.toContain('2 to 4')
    panelScreensVariant({ t2: false })
  })

  it('refuses another value of t1', () => {
    expect(panelScreensVariant({ t1: 'yes' })).toEqual({ error: 't1 is off, rules or tools' })
  })
})

describe('the watch on the Drawer', () => {
  it('keeps the board and the token counts of each step, and gives the agent back', async () => {
    const parts = [{ type: 'start-step' }, { type: 'text-delta', text: 'secret' }, { type: 'finish-step', usage: { inputTokens: 7, outputTokens: 3 } }]
    class Agent {
      async stream() {
        return { fullStream: (async function* () { yield* parts })(), other: 1 }
      }
    }
    const instance = new Agent()
    let agents = [{ id: 'drawer', instance }]
    const tap = tapDrawer({ getAgents: () => agents, setAgents: (v) => { agents = v } }, () => 50)
    const result = await agents[0].instance.stream({ messages: [{ role: 'user', content: '{"screen":{},"board":{"id":"b-1"}}' }] })
    const seen = []
    for await (const part of result.fullStream) seen.push(part)
    expect(seen).toEqual(parts)
    expect(result.other).toBe(1)
    expect(tap.streams).toEqual([{ boardId: 'b-1', steps: [{ startAt: 50, inputTokens: 7, outputTokens: 3 }] }])
    tap.restore()
    expect(agents[0].instance).toBe(instance)
  })

  it('reads the ids in each board of the open page, from the left', async () => {
    const board = (id, x, children = []) => ({ id, type: 'board', box: { x }, children })
    const pages = [{ isCurrent: false, children: [board('no', 0)] }, { isCurrent: true, children: [board('right', 500), board('left', 0, [{ id: 'in' }]), { id: 'loose', type: 'rectangle' }] }]
    expect(await readBoardIds(async () => ({ success: true, payload: { pages } }))).toEqual([['left', 'in'], ['right']])
    expect(await readBoardIds(async () => ({ success: false }))).toBeNull()
  })
})
