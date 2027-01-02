// @vitest-environment node
// SRS-38 AC-9 (FR-5): a no on a deletion card holds for the whole turn, whichever agent tries.
import './beautyMemoryStorage'
import { readFileSync } from 'node:fs'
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
      expect(again.message).toContain('already declined "Button"')
      expect(again.message).toContain('"I did not do it, because you chose Don’t allow."')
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

describe('SRS-38 FR-5.4: the agent is told that the no was the user\'s, in the words of the card', () => {
  it('after Don’t allow', async () => {
    const answer = await declineOne('delete-component', { componentId: component })
    expect(answer.message).toContain('The user declined this action')
    expect(answer.message).toContain('not Penpot')
    expect(answer.message).toContain('"I did not do it, because you chose Don’t allow."')
    // the words of the button are those of the card
    expect(readFileSync('src/components/Chat/ToolApproval/ToolApproval.jsx', 'utf8')).toContain("'Don’t allow'")
  })
})

describe('SRS-38 FR-5.4: the card for an image address', () => {
  it('says whose no it was', async () => {
    const answer = await declineOne('set-image-from-url', { shapeId: main, imageUrl: 'https://example.org/a.png' })
    expect(answer.payload).toEqual({ declined: true })
    expect(answer.message).toContain('"I did not do it, because you chose Don’t allow."')
  })
})

describe('SRS-38 FR-5.2: only what was declined is held', () => {
  const answerCard = async (toolId, input) => {
    const answer = call(toolId, input)
    await card()
    const { id, summary } = $pendingApprovals.get()[0]
    respondToApproval(id, false)
    await answer
    return summary
  }
  const refused = async (toolId, input) => {
    const answer = await call(toolId, input)
    expect(answer.payload).toEqual({ declined: true })
    expect($pendingApprovals.get()).toHaveLength(0)
    return answer.message
  }

  it('a comment goes by its number, not by the page', async () => {
    const pageId = fake.penpot.currentPage.id
    for (const content of ['first', 'second']) await call('add-comment', { position: { x: 0, y: 0 }, content })
    await answerCard('delete-comment', { seqNumber: 1, pageId })
    expect(await answerCard('delete-comment', { seqNumber: 2, pageId })).toContain('#2')
    resetTurnBudget()
    await answerCard('delete-comment', { seqNumber: 1, pageId })
    await refused('delete-comment', { seqNumber: 1 })
  })

  it('a refusal without a card holds no more than the no did', async () => {
    const set = fake.penpot.library.local.tokens.addSet({ name: 's' })
    for (const name of ['a', 'b', 'c']) set.addToken({ type: 'color', name, value: '#111111' })
    const tokens = (...tokensToRemove) => ['modify-tokens-set', { setId: set.id, tokensToRemove }]
    await answerCard(...tokens('a', 'b'))
    const said = declinedWatch()
    const message = await refused(...tokens('b', 'c'))
    expect(message).toContain('already declined "b" in this turn')
    expect(message).toContain('Not declined: "c"')
    expect(message.indexOf('not Penpot')).toBeLessThan(message.indexOf('Not declined'))
    expect(said({ message: '' }).declinedByUser).toEqual(['Delete the tokens "a", "b" from set "s".'])
    expect(await answerCard(...tokens('c'))).toBe('Delete the tokens "c" from set "s".')
  })

  it('a no on a board covers the originals its card named, and no other', async () => {
    const holder = fake.penpot.createBoard()
    holder.name = 'Screen'
    const logo = fake.penpot.createBoard()
    logo.name = 'Logo'
    const made = fake.penpot.library.local.createComponent([logo])
    holder.appendChild(logo)
    await answerCard('delete-shape', { shapeId: holder.id })
    const message = await refused('delete-component', { componentId: made.id })
    expect(message).toContain('"Logo"')
    expect(message).not.toContain('Not declined')
    expect(message).toContain('Then ask how to continue.')
    expect(await answerCard('delete-component', { componentId: component })).toContain('"Button"')
  })

  it('what holds a declined original and another one is refused, and nothing is offered alone', async () => {
    const holder = fake.penpot.createBoard()
    holder.name = 'Screen'
    const logo = fake.penpot.createBoard()
    logo.name = 'Logo'
    const made = fake.penpot.library.local.createComponent([logo])
    holder.appendChild(logo)
    holder.appendChild(fake.penpot.currentPage.getShapeById(main))
    await answerCard('delete-component', { componentId: made.id })
    const message = await refused('delete-shape', { shapeId: holder.id })
    expect(message).toContain('already declined "Logo"')
    expect(message).not.toContain('Not declined')
    expect(message).toContain('ask how to continue')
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
