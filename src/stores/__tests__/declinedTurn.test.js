// @vitest-environment node
// SRS-38 AC-9 (FR-5): a no on a deletion card holds for the whole turn, whichever agent tries.
import './beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { resetTurnState } from '@/plugin/api10/turnState'
import { takeRefused } from '@/plugin/script/protected'

vi.mock('@/utils/pluginUtils', () => import('@/plugin/inRealmPluginUtils'))
vi.mock('@/utils/streamingMessageUtils', () => ({}))
vi.mock('@/utils/agentUtils', () => ({ queryAgent: vi.fn() }))

const { queryAgent } = await import('@/utils/agentUtils')
const { initializeTools, getToolById } = await import('@/stores/toolsStore')
const { sendQueryToAgentTool } = await import('@/assets/tools/agentsTools')
const { $pendingApprovals, respondToApproval, declineAllApprovals } = await import('@/stores/approvalStore')
const { resetTurnBudget, declinedWatch } = await import('@/stores/turnBudget')

let fake
let component
let main
beforeEach(async () => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
  takeRefused()
  declineAllApprovals()
  resetTurnBudget()
  const board = fake.penpot.createBoard()
  board.name = 'Button'
  const made = fake.penpot.library.local.createComponent([board])
  component = made.id
  main = made.mainInstance().id
  await initializeTools()
})
afterEach(() => { declineAllApprovals(); delete globalThis.penpot; queryAgent.mockReset() })

const call = (toolId, input, options = {}) => getToolById(toolId).instance.execute(input, { toolCallId: 't', ...options })
const card = () => vi.waitFor(() => expect($pendingApprovals.get()).toHaveLength(1))
async function declineOne(toolId, input) {
  const answer = call(toolId, input)
  await card()
  respondToApproval($pendingApprovals.get()[0].id, false)
  return answer
}
const there = () => !!fake.penpot.currentPage.getShapeById(main)

describe('SRS-38 FR-5.2: no second card for what was declined', () => {
  it('the same component, by the same tool or by its layer', async () => {
    await declineOne('delete-component', { componentId: component })
    for (const [toolId, input] of [['delete-component', { componentId: component }], ['delete-shape', { shapeId: main }]]) {
      const again = await call(toolId, input)
      expect(again.payload).toEqual({ declined: true })
      expect(again.message).toContain('already declined')
      expect($pendingApprovals.get()).toHaveLength(0)
    }
    expect(there()).toBe(true)
  })

  it('also in the review turn; the next message of the user asks again', async () => {
    await declineOne('delete-shape', { shapeId: main })
    resetTurnBudget({ keepLookAts: true })
    expect((await call('delete-component', { componentId: component })).message).toContain('already declined')
    resetTurnBudget()
    const next = call('delete-component', { componentId: component })
    await card()
    respondToApproval($pendingApprovals.get()[0].id, true)
    expect((await next).success).toBe(true)
  })

  it('a card closed by Stop is not a no', async () => {
    const stop = new AbortController()
    const answer = call('delete-component', { componentId: component }, { abortSignal: stop.signal })
    await card()
    stop.abort()
    await answer
    const next = call('delete-component', { componentId: component })
    await card()
    respondToApproval($pendingApprovals.get()[0].id, false)
    await next
  })
})

describe('SRS-38 FR-5.1: the caller is told by code, through two levels', () => {
  const ask = (agentId, chain) => sendQueryToAgentTool.function({ agentId, query: 'delete Button' }, { toolCallId: agentId, experimental_context: { delegationChain: chain } })

  it('the words of the called agents do not count', async () => {
    let inner
    queryAgent.mockImplementationOnce(async () => {
      inner = await ask('modifier', ['penpot-wizard', 'designer'])
      return 'All fine.'
    }).mockImplementationOnce(async () => {
      await declineOne('delete-shape', { shapeId: main })
      return 'The delete action was declined'
    })
    const outer = await ask('designer', ['penpot-wizard'])
    for (const answer of [inner, outer]) {
      expect(answer.success).toBe(true)
      expect(answer.declinedByUser).toHaveLength(1)
      expect(answer.declinedByUser[0]).toContain('"Button"')
      expect(answer.message).toContain('The user said no to this:')
      expect(answer.message).toContain('Do not pass it to another agent')
    }
  })

  it('also when the called agent failed, and nothing is said when nothing was declined', async () => {
    queryAgent.mockImplementationOnce(async () => {
      await declineOne('delete-component', { componentId: component })
      throw new Error('cut')
    }).mockResolvedValueOnce('done')
    const failed = await ask('modifier', ['penpot-wizard'])
    expect(failed.success).toBe(false)
    expect(failed.declinedByUser).toHaveLength(1)
    expect((await ask('modifier', ['penpot-wizard'])).declinedByUser).toBeUndefined()
    expect(declinedWatch()({ message: 'x' })).toEqual({ message: 'x' })
  })
})
