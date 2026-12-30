// SRS-23 FR-2.12, AC-19(3), AC-19(4): the question before creating a reusable asset.
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { CREATE_ASSET_TOOL_IDS, createSummary, needsCreateCard, withCreateCheck } from '../createGuard.js'
import { beginSearchTurn, noteSearch } from '../turn.js'
import { $pendingApprovals, respondToApproval, declineAllApprovals, withApproval } from '@/stores/approvalStore'
import { createConversationMetadata, deleteConversationMetadata, getCreateWithoutAsking } from '@/stores/conversationsMetadataStore'

const status = (more = {}) => ({ status: 'partial', dirty: [], notConnected: [], notConnectedTotal: 0, notRead: [], ...more })
const indexing = status({ dirty: [{ source: '/project', name: 'this file', state: 'still being indexed' }] })
const stale = status({ dirty: [{ source: '/project', name: 'this file', state: 'may be out of date' }] })
const OTHERS = {
  complete: status({ status: 'complete' }),
  'an unconnected library': status({ notConnected: ['Kit'], notConnectedTotal: 1 }),
  'the lists still being read': status({ dirty: [{ source: 'library lists', state: 'still being read' }] }),
  'unreadable lists': status({ listsUnreadable: true }),
  'a library that is not read': status({ notRead: [{ source: '/libraries', name: 'DS', part: 'all' }] }),
}

let chat
const run = vi.fn(async () => ({ success: true }))
const ask = (toolId = 'create-component', input = { name: 'Date picker' }, options) => withCreateCheck(toolId, run)(input, options)
const card = async () => {
  await vi.waitFor(() => expect($pendingApprovals.get()).toHaveLength(1))
  return $pendingApprovals.get()[0]
}

beforeEach(() => {
  declineAllApprovals()
  run.mockClear()
  chat = createConversationMetadata('a')
  beginSearchTurn(chat)
  return () => deleteConversationMetadata(chat)
})

describe('SRS-23 FR-2.12: when the card is shown', () => {
  it('SRS-23 AC-19(3): each of the eight tools asks after a search that was partial for indexing', () => {
    expect([...CREATE_ASSET_TOOL_IDS]).toHaveLength(8)
    for (const toolId of CREATE_ASSET_TOOL_IDS) {
      expect(needsCreateCard({ toolId, last: indexing }), toolId).toBe(true)
      expect(needsCreateCard({ toolId, last: stale }), toolId).toBe(true)
    }
    expect(needsCreateCard({ toolId: 'place-component', last: indexing })).toBe(false)
    expect(withCreateCheck('place-component', run)).toBe(run)
  })

  it.each(Object.entries(OTHERS))('SRS-23 AC-19(4): no card after %s', async (_, last) => {
    noteSearch(last)
    await ask()
    expect(run).toHaveBeenCalledOnce()
    expect($pendingApprovals.get()).toEqual([])
  })

  it('SRS-23 FR-2.12: no search in this turn gives no card', async () => {
    noteSearch(indexing)
    beginSearchTurn(chat)
    await ask()
    expect(run).toHaveBeenCalledOnce()
  })
})

describe('SRS-23 FR-2.12: the three answers', () => {
  beforeEach(() => noteSearch(indexing))

  it('SRS-23 AC-19(3): the card names the asset and the source', async () => {
    const running = ask()
    const request = await card()
    expect(request).toMatchObject({
      title: 'A similar one may already exist',
      summary: 'Create component "Date picker"? This file was still being indexed, so a similar one may exist.',
      denyLabel: 'Do not create',
      approveLabel: 'Create',
      alwaysLabel: 'Create, and do not ask again in this chat',
    })
    respondToApproval(request.id, true)
    await running
    expect(run).toHaveBeenCalledOnce()
    expect(getCreateWithoutAsking(chat)).toBe(false)
  })

  it('SRS-23 AC-19(3): "Do not create" creates nothing and tells the agent', async () => {
    const running = ask()
    respondToApproval((await card()).id, false)
    const out = await running
    expect(out).toMatchObject({ success: false, payload: { declined: true } })
    expect(out.message).toContain('Tell the user what you left out')
    expect(run).not.toHaveBeenCalled()
  })

  it('SRS-23 AC-19(3): "do not ask again" creates, holds for the chat, and a new chat asks again', async () => {
    const running = ask()
    respondToApproval((await card()).id, 'always')
    await running
    expect(getCreateWithoutAsking(chat)).toBe(true)
    await ask('create-tokens-set', { name: 'light' })
    expect(run).toHaveBeenCalledTimes(2)

    const other = createConversationMetadata('a')
    beginSearchTurn(other)
    noteSearch(indexing)
    const next = ask()
    respondToApproval((await card()).id, false)
    await next
    expect(run).toHaveBeenCalledTimes(2)
    deleteConversationMetadata(other)
  })

  it('SRS-23 AC-19(3): Stop while the card waits counts as "Do not create"', async () => {
    const stop = new AbortController()
    const running = ask('create-component', {}, { abortSignal: stop.signal })
    await card()
    stop.abort()
    expect((await running).success).toBe(false)
    expect(run).not.toHaveBeenCalled()
    expect($pendingApprovals.get()).toEqual([])
  })

  it('SRS-23 FR-2.12: works together with the approval wrapper of the tools store', async () => {
    const wrapped = withApproval('create-component', withCreateCheck('create-component', run))
    const running = wrapped({ name: 'x' })
    respondToApproval((await card()).id, true)
    await running
    expect(run).toHaveBeenCalledOnce()
  })
})

describe('SRS-23 FR-2.12: the wait before the question, and cards already waiting', () => {
  const file = { key: 'project', root: '/project', name: '' }
  const viewOf = (dirty) => () => ({ sources: [], state: { sources: { project: { dirty, indexed: true } }, lists: { phase: 'done', connected: [], notConnected: [] } } })
  const searched = (waitForFresh, state) =>
    noteSearch(indexing, { sources: [file], view: () => viewOf(state.dirty)(), waitForFresh })

  it('SRS-23 AC-19(3): no card when the index catches up, for example after the agent own write', async () => {
    const state = { dirty: true }
    const wait = vi.fn(async () => { state.dirty = false })
    searched(wait, state)
    await ask()
    expect(wait).toHaveBeenCalledOnce()
    expect(run).toHaveBeenCalledOnce()
    expect($pendingApprovals.get()).toEqual([])
  })

  it('SRS-23 AC-19(3): the card after the wait when the source is still not up to date; Stop during the wait declines', async () => {
    const state = { dirty: true }
    searched(async () => false, state)
    const running = ask()
    respondToApproval((await card()).id, false)
    await running
    const stop = new AbortController()
    searched(async () => stop.abort(), state)
    expect((await ask('create-component', {}, { abortSignal: stop.signal })).success).toBe(false)
    expect(run).not.toHaveBeenCalled()
  })

  it('SRS-23 AC-19(3): "do not ask again" also answers the cards already waiting', async () => {
    noteSearch(indexing)
    const both = Promise.all([ask('create-component', { name: 'a' }), ask('create-tokens-set', { name: 'b' })])
    await vi.waitFor(() => expect($pendingApprovals.get()).toHaveLength(2))
    respondToApproval($pendingApprovals.get()[0].id, 'always')
    await both
    expect(run).toHaveBeenCalledTimes(2)
    expect($pendingApprovals.get()).toEqual([])
  })
})

describe('SRS-23 FR-2.12: what the card says', () => {
  it.each([
    ['duplicate-component', {}, 'Copy a component?'],
    ['duplicate-component', { name: 'B' }, 'Create component "B" as a copy?'],
    ['create-library-colors', { colors: [1, 2, 3, 4, 5].map((i) => ({ name: `c${i}` })) }, 'Create colours "c1", "c2", "c3" and 2 more?'],
    ['create-library-typographies', { typographies: [{ name: 'H1' }] }, 'Create typographies "H1"?'],
    ['create-tokens-set', { name: 'dark' }, 'Create token set "dark"?'],
    ['duplicate-tokens-set', { setId: 'x' }, 'Copy a token set?'],
    ['create-design-system', { name: 'Acme' }, 'Create design system "Acme"?'],
    ['promote-to-library', { colors: [{ name: 'Accent' }] }, 'Create library styles "Accent"?'],
  ])('SRS-23 FR-2.12: %s', (toolId, input, question) => {
    expect(createSummary(toolId, input, stale)).toBe(`${question} This file had changed since it was last indexed, so a similar one may exist.`)
  })

  it('SRS-23 FR-2.12: a failed index is said to be so, and names are one line of at most 80 characters', () => {
    const failed = status({ dirty: [{ source: '/project', name: 'this file', state: 'still being indexed', failed: true }] })
    const out = createSummary('create-component', { name: `a\n${'b'.repeat(200)}` }, failed)
    expect(out).toBe(`Create component "a ${'b'.repeat(78)}"? This file could not be indexed, so a similar one may exist.`)
  })
})
