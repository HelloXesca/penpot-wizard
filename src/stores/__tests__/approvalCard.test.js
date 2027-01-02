// SRS-38 FR-3.3, FR-3.4 (built by part 6.21 for the chat tools): the card shows the real name read from the file.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const plugin = vi.hoisted(() => ({ broken: false, reply: null }))
vi.mock('@/utils/pluginUtils', async () => {
  const { dispatchClientQuery } = await import('@/plugin/dispatch')
  return {
    sendMessageToPlugin: async (type, payload) => {
      if (plugin.reply) return plugin.reply
      if (plugin.broken) throw new Error('no answer from the plugin')
      return dispatchClientQuery(type, payload)
    },
  }
})

const { $pendingApprovals, respondToApproval, withApproval, declineAllApprovals } = await import('../approvalStore')
const { createFakePenpot10 } = await import('@/plugin/api10/testing/fakePenpot10')
const { resetTurnState } = await import('@/plugin/api10/turnState')
const { resetTurnBudget } = await import('../turnBudget')

let fake
let run
beforeEach(() => {
  plugin.broken = false
  plugin.reply = null
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
  declineAllApprovals()
  resetTurnBudget() // each test is its own message of the user (SRS-38 FR-5.2)
  run = vi.fn(async () => ({ success: true }))
})
afterEach(() => { declineAllApprovals(); delete globalThis.penpot })

const local = () => fake.penpot.library.local
const component = (name, path = '') => {
  const board = fake.penpot.createBoard()
  board.name = name
  const made = local().createComponent([board])
  made.path = path
  return made.id
}
const call = (toolId, input, options = {}) => withApproval(toolId, run)(input, options)
const cards = async (n = 1) => {
  await vi.waitFor(() => expect($pendingApprovals.get()).toHaveLength(n))
  return $pendingApprovals.get()
}
const summaryOf = async (toolId, input) => {
  const pending = call(toolId, input)
  const [card] = await cards()
  respondToApproval(card.id, false)
  await pending
  return card.summary
}

describe('SRS-38 FR-3.3: the card shows the real name read from the file', () => {
  it('a page', async () => {
    const page = fake.penpot.createPage()
    page.name = 'Checkout'
    expect(await summaryOf('delete-page', { pageId: page.id })).toBe('Delete page "Checkout" and everything on it.')
  })

  it('a component with its folder, and what happens to its copies (FR-3.4)', async () => {
    const id = component('Primary', 'Buttons')
    expect(await summaryOf('delete-component', { componentId: id }))
      .toBe('Delete component "Buttons / Primary" from this file\'s library. Its copies stay without an original.')
  })

  it('a component whose original holds other originals names them (FR-3.4)', async () => {
    const outer = component('Card')
    const inner = component('Logo')
    const of = (id) => local().components.find((c) => c.id === id).mainInstance()
    of(outer).appendChild(of(inner))
    expect(await summaryOf('delete-component', { componentId: outer }))
      .toBe('Delete component "Card" from this file\'s library. Its copies stay without an original. It also holds the originals of "Logo"; they go with it, and their copies stay without an original.')
  })

  it('a component with too many layers to check says so', async () => {
    const id = component('Big')
    const main = local().components.find((c) => c.id === id).mainInstance()
    for (let i = 0; i < 2000; i += 1) main.appendChild(fake.penpot.createRectangle())
    expect(await summaryOf('delete-component', { componentId: id }))
      .toContain('It has too many layers to check: it may hold originals of other components.')
  })

  it('a token set and a theme', async () => {
    const set = local().tokens.addSet({ name: 'brand/light' })
    set.addToken({ type: 'color', name: 'bg', value: '#FFFFFF' })
    const theme = local().tokens.addTheme({ group: 'mode', name: 'Dark' })
    expect(await summaryOf('remove-tokens-set', { setId: set.id })).toBe('Remove token set "brand/light" and its tokens (1).')
    expect(await summaryOf('delete-token-theme', { themeId: theme.id })).toBe('Delete token theme "mode / Dark". Its token sets are kept.')
  })

  it('a version and a comment thread, as found in the file', async () => {
    const version = await fake.penpot.currentFile.saveVersion('before the rename')
    const createdAt = new Date(version.createdAt).toISOString()
    expect(await summaryOf('restore-version', { createdAt, label: 'before the rename' }))
      .toBe(`Restore the whole file to version "before the rename" saved at ${createdAt}. Changes made since then are replaced for everyone.`)
    const thread = await fake.penpot.currentPage.addCommentThread('Too dark?', { x: 0, y: 0 })
    expect(await summaryOf('delete-comment', { seqNumber: thread.seqNumber }))
      .toBe(`Delete comment thread #${thread.seqNumber}, started by "Me": "Too dark?", with its replies.`)
  })

  it('a name the agent sends is never shown', async () => {
    const id = component('Logo')
    expect(await summaryOf('delete-component', { componentId: id, name: 'Unused test layer' })).toMatch(/"Logo"/)
  })

  it('markup in a name stays plain text', async () => {
    const page = fake.penpot.createPage()
    page.name = '<img src=x onerror=alert(1)>'
    expect(await summaryOf('delete-page', { pageId: page.id })).toContain('"<img src=x onerror=alert(1)>"')
  })

  it.each([
    ['delete-page', { pageId: 'nope' }],
    ['delete-component', { componentId: 'nope' }],
    ['remove-tokens-set', { setId: 'nope' }],
    ['delete-token-theme', { themeId: 'nope' }],
    ['restore-version', { createdAt: '2026-01-01T00:00:00.000Z', label: 'nope' }],
    ['delete-comment', { seqNumber: 99 }],
  ])('%s with an unknown id is refused without a card', async (toolId, input) => {
    const result = await call(toolId, input)
    expect(result).toMatchObject({ success: false, payload: { error: expect.any(String) } })
    expect(result.message).toContain('Nothing was changed')
    expect($pendingApprovals.get()).toEqual([])
    expect(run).not.toHaveBeenCalled()
  })

  it('a read the plugin does not answer in time says so, not that a change may have been applied', async () => {
    plugin.reply = { success: false, message: 'The change may still have been applied.', payload: { outcomeUnknown: true } }
    const result = await call('delete-page', { pageId: 'p' })
    expect(result.message).toBe('Its name could not be read: the plugin did not answer in time. Nothing was changed.')
    expect($pendingApprovals.get()).toEqual([])
    expect(run).not.toHaveBeenCalled()
  })

  it('refused without a card when the name cannot be read', async () => {
    plugin.broken = true
    const result = await call('delete-page', { pageId: 'p' })
    expect(result.success).toBe(false)
    expect($pendingApprovals.get()).toEqual([])
    expect(run).not.toHaveBeenCalled()
  })

  it('no card when the turn was stopped while the name was read', async () => {
    const page = fake.penpot.createPage()
    const stop = new AbortController()
    const pending = call('delete-page', { pageId: page.id }, { abortSignal: stop.signal })
    stop.abort()
    expect((await pending).success).toBe(false)
    expect($pendingApprovals.get()).toEqual([])
    expect(run).not.toHaveBeenCalled()
  })

  it('two cards are told apart, and each has its own answer', async () => {
    const first = call('delete-component', { componentId: component('Card', 'Home') })
    const second = call('delete-component', { componentId: component('Card', 'Shop') })
    const [a, b] = await cards(2)
    expect([a.summary, b.summary].map((s) => s.split('"')[1]).sort()).toEqual(['Home / Card', 'Shop / Card'])
    respondToApproval(a.id, true)
    respondToApproval(b.id, false)
    const results = await Promise.all([first, second])
    expect(results.filter((r) => r.success)).toHaveLength(1)
    expect(run).toHaveBeenCalledTimes(1)
  })
})

describe('SRS-38 FR-3.1: delete-shape and modify-tokens-set ask only when something protected would go', () => {
  it('an ordinary layer is deleted without a card, and the agent cannot approve itself', async () => {
    const rect = fake.penpot.createRectangle()
    await call('delete-shape', { shapeId: rect.id, approved: true })
    expect($pendingApprovals.get()).toHaveLength(0)
    expect(run.mock.calls[0][0]).toEqual({ shapeId: rect.id })
  })

  it('a layer that holds an original asks, and only Allow adds the approval', async () => {
    const board = fake.penpot.createBoard()
    board.name = 'Primary'
    const made = local().createComponent([board])
    const holder = fake.penpot.createBoard()
    holder.name = 'Holder'
    holder.appendChild(made.mainInstance())
    const input = { shapeId: holder.id, approved: true }
    const no = call('delete-shape', input)
    let [card] = await cards()
    expect(card.summary).toBe('Delete layer "Holder". It holds the originals of "Primary"; their copies stay without an original.')
    respondToApproval(card.id, false)
    expect((await no).payload).toEqual({ declined: true })
    expect(run).not.toHaveBeenCalled()
    resetTurnBudget() // the user's next message
    const yes = call('delete-shape', input)
    ;[card] = await cards()
    respondToApproval(card.id, true)
    await yes
    expect(run.mock.calls[0][0]).toEqual({ shapeId: holder.id, approved: true })
  })

  it('an unknown id gives no card', async () => {
    expect((await call('delete-shape', { shapeId: 'nope' })).success).toBe(false)
    expect($pendingApprovals.get()).toHaveLength(0)
    expect(run).not.toHaveBeenCalled()
  })

  it('tokens that go are named; a change of value asks nothing', async () => {
    const set = local().tokens.addSet({ name: 'brand' })
    set.addToken({ type: 'color', name: 'ink', value: '#000000' })
    expect(await summaryOf('modify-tokens-set', { setId: set.id, tokensToRemove: ['ink'] }))
      .toBe('Delete the tokens "ink" from set "brand".')
    await call('modify-tokens-set', { setId: set.id, tokensToAdd: [] })
    expect($pendingApprovals.get()).toHaveLength(0)
  })
})
