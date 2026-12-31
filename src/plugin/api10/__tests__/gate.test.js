import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createFakePenpot10 } from '../testing/fakePenpot10'
import { runGated, targetIds } from '../gate'
import { handleReadProjectAssets, setWriteNotifier } from '../../projectAssets'
import { handleApplyTokens } from '../../drawHandlers/tokenHandlers'
import { beginTurn, endTurn, getTurnState, noteRollback, resetTurnState, CHECKPOINT_PREFIX, pruneCheckpoints } from '../turnState'
import { enterOuterUndo, resetOuterUndo } from '../undoDepth'
import { dispatchClientQuery } from '../../dispatch'
import { ClientQueryType as T } from '@/types/types'

let fake
beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
  resetOuterUndo()
})
afterEach(() => {
  delete globalThis.penpot
  resetTurnState()
  resetOuterUndo()
})

const page2 = () => fake.pages()[1].id
const write = { pageWrite: true, undo: true }
const okHandler = vi.fn(async (input) => ({ success: true, message: 'done', payload: { input } }))

describe('wrong-page guard (FR-2.6, FR-2.7)', () => {
  it('refuses a write after the user switched page, and accepts after a page read', async () => {
    beginTurn({ label: 'draw a card' })
    fake.setActivePage(page2())
    const r = await runGated('X', {}, okHandler, write)
    expect(r.success).toBe(false)
    expect(r.message).toMatch(/switched to page "Page 2" since you last read the page/)
    expect(okHandler).not.toHaveBeenCalled()

    await dispatchClientQuery(T.GET_CURRENT_PAGE, {})
    const r2 = await runGated('X', {}, okHandler, write)
    expect(r2.success).toBe(true)
  })

  it('SRS-10 FR-2.6: the refusal names no field that a tool may lack', async () => {
    beginTurn({ label: 'draw a card' })
    fake.setActivePage(page2())
    const r = await runGated('X', {}, okHandler, write)
    expect(r.message).toBe('The user switched to page "Page 2" since you last read the page. Read it again, then repeat the call.')
  })

  it('a late TURN_END from an earlier turn does not switch the guard off (PYA VULN-007)', async () => {
    beginTurn({ label: 'old', turnId: 1 })
    beginTurn({ label: 'new', turnId: 2 })
    expect(endTurn({ turnId: 1 })).toEqual({ ignored: true })
    expect(getTurnState()).toMatchObject({ active: true, turnId: 2 })
    fake.setActivePage(page2())
    const r = await runGated('X', {}, okHandler, write)
    expect(r.success).toBe(false)
    endTurn({ turnId: 2 })
    expect(getTurnState().active).toBe(false)
  })

  it('refuses a pageId that is not the open page, and strips pageId before the handler', async () => {
    beginTurn({})
    const r = await runGated('X', { pageId: page2() }, okHandler, write)
    expect(r.message).toMatch(/Page "Page 2" is not open. Call open-page first/)
    const here = fake.pages()[0].id
    const r2 = await runGated('X', { pageId: here, params: { pageId: here, name: 'a' } }, okHandler, write)
    expect(r2.success).toBe(true)
    expect(r2.payload.input).toEqual({ params: { name: 'a' } })
  })

  it('refuses a shape that is on another page (Penpot would ignore the write, S-2)', async () => {
    beginTurn({})
    const other = fake.shapeOn(page2(), 'rect', { name: 'Far' })
    const r = await runGated('X', { shapeIds: [other] }, okHandler, write)
    expect(r.message).toBe('Shape "Far" is on page "Page 2". Call open-page first, or ask the user to open it.')
    const r2 = await runGated('X', { params: { parentId: other } }, okHandler, write)
    expect(r2.success).toBe(false)
  })

  it('leaves unknown ids to the handler', async () => {
    beginTurn({})
    const r = await runGated('X', { shapeId: 'nope' }, okHandler, write)
    expect(r.success).toBe(true)
  })

  it('a turn-less call (tests, E2E) is not refused', async () => {
    fake.setActivePage(page2())
    expect((await runGated('X', {}, okHandler, write)).success).toBe(true)
  })

  it('collects target ids from the top level and params', () => {
    expect(targetIds({ shapeId: 'a', shapeIds: ['b', 'a'], params: { parentId: 'c' }, boardId: 'd' }).sort()).toEqual(['a', 'b', 'c', 'd'])
  })
})

describe('undo (FR-1.3)', () => {
  it('opens and closes exactly one block per write, also when the handler throws', async () => {
    await runGated('X', {}, okHandler, write)
    await runGated('X', {}, async () => { throw new Error('boom') }, write)
    expect(fake.history).toMatchObject({ begun: 2, finished: 2, open: 0 })
  })
  it('does not open a block inside a script run (the run has one)', async () => {
    enterOuterUndo()
    await runGated('X', {}, okHandler, write)
    expect(fake.history.begun).toBe(0)
  })
  it('turns a thrown error into success: false', async () => {
    const r = await runGated('X', {}, async () => { throw new Error('boom') }, {})
    expect(r).toMatchObject({ success: false, message: 'boom' })
  })
})

describe('checkpoint (FR-9.4, FR-9.5)', () => {
  const destructive = { undo: true, destructive: true, operation: 'delete-page' }
  it('saves one version before the first destructive call of a turn', async () => {
    beginTurn({ label: 'clean up the file and remove the old pages please' })
    await runGated('X', {}, okHandler, destructive)
    await runGated('X', {}, okHandler, destructive)
    expect(fake.versionsRaw).toHaveLength(1)
    expect(fake.versionsRaw[0].label).toBe(CHECKPOINT_PREFIX + 'clean up the file and remove the old pages please')
    endTurn()
    beginTurn({ label: 'again' })
    await runGated('X', {}, okHandler, destructive)
    expect(fake.versionsRaw).toHaveLength(2)
  })
  it('refuses the operation when the version cannot be saved', async () => {
    fake = createFakePenpot10({ failSaveVersion: true })
    globalThis.penpot = fake.penpot
    beginTurn({ label: 'x' })
    const h = vi.fn()
    const r = await runGated('X', {}, h, destructive)
    expect(r.message).toMatch(/^Could not save a version before delete-page, so nothing was changed/)
    expect(h).not.toHaveBeenCalled()
    expect(getTurnState().checkpoint).toBe(null)
  })
  it('keeps the newest 10 own checkpoints and never touches other versions', async () => {
    for (let i = 0; i < 12; i += 1) fake.addVersion(`${CHECKPOINT_PREFIX}${i}`)
    fake.addVersion('Release 1')
    fake.addVersion(`${CHECKPOINT_PREFIX}by someone else`, { by: fake.otherUser })
    const r = await pruneCheckpoints()
    expect(r.removed).toBe(2)
    const labels = fake.versionsRaw.map((v) => v.label)
    expect(labels).toContain('Release 1')
    expect(labels).toContain(`${CHECKPOINT_PREFIX}by someone else`)
    expect(labels).not.toContain(`${CHECKPOINT_PREFIX}0`)
    expect(labels).not.toContain(`${CHECKPOINT_PREFIX}1`)
  })
})

describe('rollback notice (FR-12.3)', () => {
  it('is added to the next result once and requires a new page read', async () => {
    beginTurn({})
    noteRollback()
    const r = await runGated('X', {}, okHandler, write)
    expect(r.success).toBe(false)
    expect(r.message).toMatch(/Read page "Page 1" again/)
    expect(r.payload.notice).toMatch(/Penpot undid recent changes/)
    const r2 = await dispatchClientQuery(T.GET_PAGES, {})
    expect(r2.payload.notice).toBeUndefined()
    expect((await runGated('X', {}, okHandler, write)).success).toBe(true)
  })
})

describe('rollback notice and the panel (SRS-15 R-1)', () => {
  it('SRS-15 AC-6: a request marked fromPanel does not take the rollback notice; the next agent call does', async () => {
    beginTurn({})
    noteRollback()
    const r = await runGated('X', { fromPanel: true }, okHandler, {})
    expect(r.payload.notice).toBeUndefined()
    const r2 = await runGated('X', {}, okHandler, {})
    expect(r2.payload.notice).toMatch(/Penpot undid recent changes/)
  })
})

describe('turn queries', () => {
  it('TURN_BEGIN records the page the user is on; TURN_END clears the turn', async () => {
    await dispatchClientQuery(T.TURN_BEGIN, { label: 'hello' })
    expect(getTurnState()).toMatchObject({ active: true, label: 'hello', observedPageId: fake.pages()[0].id })
    await dispatchClientQuery(T.TURN_END, {})
    expect(getTurnState().active).toBe(false)
  })
})

describe('apply-tokens and its undo block (FR-1.3)', () => {
  it('SRS-10 FR-1.3: the undo block of APPLY_TOKENS closes after the tokens are applied, exactly once', async () => {
    const tokens = {}
    const shape = { id: 's1', tokens, applyToken: (token, [attr]) => { setTimeout(() => { tokens[attr] = token.name }, 30) } }
    const history = { begun: 0, finished: 0 }
    globalThis.penpot = {
      library: { local: { tokens: { sets: [{ active: true, tokens: [{ name: 'brand' }] }] } } },
      currentPage: { getShapeById: () => shape },
      history: { undoBlockBegin: () => { history.begun += 1; return 1 }, undoBlockFinish: () => { history.finished += 1 } },
    }
    const pending = runGated('APPLY_TOKENS', { shapeIds: ['s1'], assignments: [{ tokenName: 'brand', attr: 'fill' }] }, handleApplyTokens, { undo: true })
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(history).toEqual({ begun: 1, finished: 0 })
    expect((await pending).success).toBe(true)
    expect(tokens.fill).toBe('brand')
    expect(history).toEqual({ begun: 1, finished: 1 })
  })
})

describe('apply-tokens on a slow file (FR-1.3)', () => {
  it('SRS-10 FR-1.3: one layer that lands after 1.5 s is a success, and the undo block stays open until then', async () => {
    const tokens = {}
    const shape = { id: 's1', tokens, applyToken: (token, [attr]) => { setTimeout(() => { tokens[attr] = token.name }, 1500) } }
    const history = { begun: 0, finished: 0 }
    globalThis.penpot = {
      library: { local: { tokens: { sets: [{ active: true, tokens: [{ name: 'brand' }] }] } } },
      currentPage: { getShapeById: () => shape },
      history: { undoBlockBegin: () => { history.begun += 1; return 1 }, undoBlockFinish: () => { history.finished += 1 } },
    }
    const pending = runGated('APPLY_TOKENS', { shapeIds: ['s1'], assignments: [{ tokenName: 'brand', attr: 'fill' }] }, handleApplyTokens, { undo: true })
    await new Promise((resolve) => setTimeout(resolve, 1200))
    expect(history).toEqual({ begun: 1, finished: 0 })
    const r = await pending
    expect(r.success, r.message).toBe(true)
    expect(tokens.fill).toBe('brand')
    expect(history).toEqual({ begun: 1, finished: 1 })
  }, 10000)
})

describe('SRS-23 FR-2.4: every write marks the project index', () => {
  const marks = []
  beforeEach(() => {
    marks.length = 0
    setWriteNotifier((lists) => marks.push(lists))
  })
  afterEach(() => setWriteNotifier(null))
  const read = () => handleReadProjectAssets({}, globalThis.penpot)

  it.each([['pageWrite', { pageWrite: true }], ['undo', { undo: true }], ['destructive', { destructive: true }]])(
    'SRS-23 AC-3 a %s handler is marked before it runs and again after a read in between',
    async (_name, meta) => {
      await runGated('X', {}, async () => {
        expect(marks).toHaveLength(1)
        read()
        return { success: true }
      }, meta)
      expect(marks).toHaveLength(2)
    }
  )

  it('SRS-23 AC-3 a write that fails is marked, a read is not', async () => {
    await runGated('X', {}, async () => ({ success: true }), {})
    expect(marks).toEqual([])
    await runGated('X', {}, async () => { throw new Error('boom') }, { undo: true })
    expect(marks).toEqual([false])
  })

  it('SRS-23 FR-2.4 connecting a library asks for the lists after the handler', async () => {
    await runGated('X', {}, async () => ({ success: true }), { undo: true, projectLists: true })
    expect(marks).toEqual([false, true])
  })
})
