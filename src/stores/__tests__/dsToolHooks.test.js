// SRS-25 FR-1.6: the note about a component outside the home, and the way back to the user's page.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  withHomeNote, withPageReturn, returnToUserPage, builderRun, scriptPages, turnStarts, __setDsHooksTransport, resetDsToolHooksForTests, OUTSIDE_HOME,
} from '../dsToolHooks.js'
import { readHome, __setDsHomeTransport, resetDsHomeStoreForTests } from '../dsHomeStore.js'
import { dispatchClientQuery } from '../../plugin/dispatch.js'
import { setWriteNotifier } from '../../plugin/projectAssets.js'
import { ClientQueryType as T, PluginMessageType } from '../../types/types.js'
import { buildFile, names } from '../../utils/__tests__/dsHomeFixtures.js'
import { setRelocationBuilt } from '@/utils/relocationSwitch'

// SRS-25 §9.4: built and switched off; on for these tests
setRelocationBuilt(true)

let b
let sent
const builder = { experimental_context: { delegationChain: ['penpot-wizard', 'component-builder'] } }
const other = { experimental_context: { delegationChain: ['penpot-wizard'] } }
const send = async (type, payload) => { sent.push({ type, payload }); return dispatchClientQuery(type, payload) }
const changePage = (pageId) => window.dispatchEvent(new MessageEvent('message', { data: { type: PluginMessageType.PAGE_CHANGE, payload: { pageId } } }))
const settle = () => new Promise((r) => setTimeout(r))
/** The open-page tool as the plugin does it: the page changes and says so while the call runs. */
const openPage = withPageReturn('open-page', async ({ pageId }) => {
  b.f.setActivePage(pageId)
  changePage(pageId)
  await settle()
  return { success: true, message: 'open', payload: { pageId } }
})
const opened = () => sent.filter((s) => s.type === T.OPEN_PAGE).map((s) => s.payload.pageId)

beforeEach(() => {
  resetDsHomeStoreForTests()
  resetDsToolHooksForTests()
  b = buildFile([
    { name: 'Page 1', boards: [{ name: 'Screen', units: ['Card'], other: 1 }] },
    { name: 'Design system', boards: [{ name: 'COMPONENTS', units: names('Button', 1) }] },
    { name: 'Third' },
  ])
  globalThis.penpot = b.f.penpot
  sent = []
  __setDsHooksTransport(send)
  __setDsHomeTransport(send)
})
afterEach(() => { resetDsHomeStoreForTests(); resetDsToolHooksForTests(); delete globalThis.penpot })

describe('the note about a component outside the home', () => {
  const result = (name) => ({
    success: true,
    message: 'Component created.',
    payload: { componentId: b.f.components().find((c) => c.mainId === b.ids[name])?.id },
  })
  const create = (made, toolId = 'create-component') => withHomeNote(toolId, async () => made)({}, other)

  it('AC-4 (FR-1.6): a component created in a screen gets the sentence, one created in the home does not', async () => {
    for (const id of ['create-component', 'convert-to-component']) {
      const made = result('Card')
      const out = await create(made, id)
      expect(out.message).toBe(`Component created. ${OUTSIDE_HOME}`)
      expect(out.payload).toEqual({ ...made.payload, outsideHome: true })
    }
    expect(OUTSIDE_HOME).toBe('This component is outside the home. Do not move it. Tell the user to use Plan the move.')
    const inside = result('Button / 1')
    expect(await create(inside)).toBe(inside)
  })

  it('AC-4: a component made after the last read is still checked', async () => {
    await readHome() // no change signal reaches the panel in this test
    const screen = b.ids['Page 1/Screen']
    const late = b.f.childOf(screen, 'board', { name: 'Late' })
    b.f.penpot.library.local.createComponent([b.f.penpot.currentPage.getShapeById(late)])
    b.ids.Late = late
    expect((await create(result('Late'))).payload.outsideHome).toBe(true)
  })

  it('AC-4: the creation is never blocked, also when the check fails', async () => {
    __setDsHomeTransport(async () => { throw new Error('gone') })
    const made = result('Card')
    expect(await create(made)).toBe(made)
    const failed = { success: false, message: 'no', payload: {} }
    expect(await create(failed)).toBe(failed)
  })

  it('FR-1.6: other tools are left as they are', () => {
    const fn = async () => ({})
    expect(withHomeNote('modify-shape', fn)).toBe(fn)
    expect(withPageReturn('modify-shape', fn)).toBe(fn)
  })
})

describe('the note in a large file', () => {
  const create = withHomeNote('create-component', (input) => dispatchClientQuery(T.CREATE_COMPONENT, input))
  /** A component in a board of the page that is opened for it; a creation that fails fails the test. */
  const make = async (name, board = 'Page 1/Screen', pageId = b.pageIds[0]) => {
    b.f.setActivePage(pageId)
    const made = await create({ shapeIds: [b.f.childOf(b.ids[board], 'board', { name })], name }, other)
    expect(made).toMatchObject({ success: true })
    return made
  }
  const full = () => sent.filter((s) => s.payload.part === 'places' && !s.payload.from).length

  beforeEach(() => setWriteNotifier((lists) =>
    window.dispatchEvent(new MessageEvent('message', { data: { type: PluginMessageType.PROJECT_WRITE, payload: { lists } } }))))
  afterEach(() => setWriteNotifier(null))

  const draw = () =>
    dispatchClientQuery(T.DRAW_SHAPE, { shapeType: 'rectangle', params: { name: 'x', x: 0, y: 0, width: 9, height: 9 } })

  it('AC-4 (FR-1.6): draw and convert inside the home, again and again: no full read after the first', async () => {
    for (const name of ['A', 'B', 'C']) {
      await draw()
      expect((await make(name, 'Design system/COMPONENTS', b.pageIds[1])).payload.outsideHome).toBeUndefined()
    }
    expect(full()).toBe(1)
    // the next question reads in full
    await readHome()
    expect(full()).toBe(2)
  })

  it('AC-4 (FR-1.6): a component that seems outside is decided on a full read', async () => {
    await readHome()
    await draw()
    expect((await make('A')).payload.outsideHome).toBe(true)
    expect(full()).toBe(2)
  })

  it('AC-4 (FR-1.6): a component in a home made after the last read has no note', async () => {
    b = buildFile([{ name: 'Page 1', boards: [{ name: 'Screen', other: 1 }] }])
    globalThis.penpot = b.f.penpot
    await readHome()
    const page = (await dispatchClientQuery(T.CREATE_PAGE, { name: 'Design system' })).payload.pageId
    b.ids.Home = b.f.shapeOn(page, 'board', { name: 'COMPONENTS' })
    expect((await make('A', 'Home', page)).payload.outsideHome).toBeUndefined()
    expect(full()).toBe(2)
  })
})

describe('the way back to the user\'s page', () => {
  const build = async (options = builder) => openPage({ pageId: b.pageIds[1] }, options)

  it('AC-4: after a build on another page the user is back on their page', async () => {
    await build()
    await returnToUserPage()
    expect(opened()).toEqual([b.pageIds[0]])
    expect(b.f.activePageId()).toBe(b.pageIds[0])
    await returnToUserPage()
    expect(opened()).toHaveLength(1)
  })

  it('AC-4: a new page that is created and opened is left the same way', async () => {
    let id
    const createPage = withPageReturn('create-page', async () => {
      id = b.f.penpot.createPage().id
      b.f.setActivePage(id)
      changePage(id)
      await settle()
      return { success: true, payload: { pageId: id } }
    })
    await createPage({ name: 'Design system', open: true }, builder)
    await returnToUserPage()
    expect(opened()).toEqual([b.pageIds[0]])
  })

  it('AC-4: a user who opened a third page meanwhile is left there', async () => {
    await build()
    b.f.setActivePage(b.pageIds[2])
    changePage(b.pageIds[2])
    await settle()
    await returnToUserPage()
    expect(opened()).toEqual([])
    expect(b.f.activePageId()).toBe(b.pageIds[2])
  })

  const move = async (index) => {
    b.f.setActivePage(b.pageIds[index])
    changePage(b.pageIds[index])
    await settle()
  }

  it('AC-4 (FR-1.6): a user who moved during the build is taken back to the page they chose last', async () => {
    await build()
    await move(2)
    // the agent opens a page again: the user's last page is the one to go back to
    await openPage({ pageId: b.pageIds[1] }, builder)
    await returnToUserPage()
    expect(opened()).toEqual([b.pageIds[2]])
    expect(b.f.activePageId()).toBe(b.pageIds[2])
  })

  it('AC-4: of several pages the user chose, the last one counts, also when it was chosen while a page was opening', async () => {
    await build()
    await move(2)
    await move(0)
    const slow = withPageReturn('open-page', async ({ pageId }) => {
      await move(2)
      b.f.setActivePage(pageId)
      changePage(pageId)
      await settle()
      return { success: true, payload: { pageId } }
    })
    await slow({ pageId: b.pageIds[1] }, builder)
    await returnToUserPage()
    expect(opened()).toEqual([b.pageIds[2]])
  })

  it('AC-4 (FR-1.6): a user who goes back to their first page while a page is opening is taken there', async () => {
    await build()
    await move(2)
    const slow = withPageReturn('open-page', async ({ pageId }) => {
      await move(0)
      b.f.setActivePage(pageId)
      changePage(pageId)
      await settle()
      return { success: true, payload: { pageId } }
    })
    await slow({ pageId: b.pageIds[1] }, builder)
    await returnToUserPage()
    expect(opened()).toEqual([b.pageIds[0]])
  })

  it('NFR-1: to remember and restore the page of the user no board is read', async () => {
    await build()
    await returnToUserPage()
    expect(sent.filter((s) => s.type === T.READ_DS).map((s) => s.payload.part)).toEqual(['open', 'open'])
  })

  it('AC-4: a user who changed page and came back is left alone too', async () => {
    await build()
    changePage(b.pageIds[2])
    changePage(b.pageIds[1])
    await settle()
    await returnToUserPage()
    expect(opened()).toEqual([])
  })

  it('AC-4: a build on the open page opens nothing', async () => {
    await openPage({ pageId: b.pageIds[0] }, builder)
    await returnToUserPage()
    expect(opened()).toEqual([])
  })

  it('AC-4: of two builds at once, only the end of the last one returns the user', async () => {
    const first = builderRun('component-builder')
    const second = builderRun('component-builder')
    await build()
    await build()
    await first()
    expect(opened()).toEqual([])
    await returnToUserPage() // the end of a turn does not end a build that still runs
    expect(opened()).toEqual([])
    await second()
    expect(opened()).toEqual([b.pageIds[0]])
  })

  it('AC-4: two open calls at once keep the page the user was on', async () => {
    await Promise.all([build(), build()])
    await returnToUserPage()
    expect(opened()).toEqual([b.pageIds[0]])
  })

  it('AC-4: a page that is no longer the one the build opened is left', async () => {
    await build()
    b.f.setActivePage(b.pageIds[2]) // no page message has arrived yet
    await returnToUserPage()
    expect(opened()).toEqual([])
  })

  it('AC-4: a page of the user that was deleted during the build is not opened', async () => {
    await build()
    b.f.penpot.currentFile.pages[0].remove()
    await returnToUserPage()
    expect(opened()).toEqual([])
  })
})

// SRS-37 FR-7: the same for every agent, and for every tool call that opens a page.
describe('SRS-37 AC-8: back on the page where the turn began', () => {
  const drawer = { experimental_context: { delegationChain: ['drawer'] } }
  const moves = (index, result) => async () => {
    b.f.setActivePage(b.pageIds[index])
    changePage(b.pageIds[index])
    await settle()
    return { success: true, payload: {}, ...result() }
  }
  const page = (index) => () => ({ payload: { pageId: b.pageIds[index] } })
  const openedPage = (index) => () => ({ payload: { openedPage: { id: b.pageIds[index] } } })
  const call = (toolId, index, result, input = {}, options = drawer) => withPageReturn(toolId, moves(index, result))(input, options)

  it('AC-8: a drawing agent that opened a page', async () => {
    await call('open-page', 1, page(1), { pageId: b.pageIds[1] })
    await returnToUserPage()
    expect(b.f.activePageId()).toBe(b.pageIds[0])
  })

  it('AC-8: a variant set made on another page (row 31)', async () => {
    await call('create-variant-set', 1, openedPage(1), {}, builder)
    await returnToUserPage()
    expect(b.f.activePageId()).toBe(b.pageIds[0])
  })

  it('AC-8: a variant set on the open page moves nobody', async () => {
    await call('create-variant-set', 0, () => ({}))
    await returnToUserPage()
    expect(opened()).toEqual([])
  })

  it('AC-8: a deleted page that was open: back from its neighbour', async () => {
    await call('open-page', 1, page(1), { pageId: b.pageIds[1] })
    await call('delete-page', 2, openedPage(2), { pageId: b.pageIds[1] })
    await returnToUserPage()
    expect(b.f.activePageId()).toBe(b.pageIds[0])
  })

  it('AC-8: a user who asked to see a page stays there', async () => {
    await call('open-page', 1, page(1), { pageId: b.pageIds[1], forUser: true })
    await returnToUserPage()
    expect(b.f.activePageId()).toBe(b.pageIds[1])
  })

  it('AC-8: and also after the agent had opened another page', async () => {
    await call('open-page', 1, page(1), { pageId: b.pageIds[1] })
    await call('open-page', 2, page(2), { pageId: b.pageIds[2], forUser: true })
    await returnToUserPage()
    expect(b.f.activePageId()).toBe(b.pageIds[2])
  })

  it('AC-8: shapes shown on another page: the user stays with them', async () => {
    await call('open-page', 1, page(1), { pageId: b.pageIds[1] })
    await call('focus-shapes', 2, openedPage(2))
    await returnToUserPage()
    expect(b.f.activePageId()).toBe(b.pageIds[2])
  })

  it('AC-8: the end of a build does not move the user while the turn that called it has its own page open', async () => {
    const end = builderRun('component-builder')
    await call('open-page', 1, page(1), { pageId: b.pageIds[1] })
    await end()
    expect(b.f.activePageId()).toBe(b.pageIds[1])
    await returnToUserPage()
    expect(b.f.activePageId()).toBe(b.pageIds[0])
  })
})

describe('SRS-37 FR-7.1: a turn that ends while something still runs', () => {
  const cur = () => b.pageIds.indexOf(globalThis.penpot.currentPage.id)
  const wait = async () => { for (let i = 0; i < 8; i++) await settle() }
  const go = (i) => { b.f.setActivePage(b.pageIds[i]); changePage(b.pageIds[i]) }

  it('the wizard opened a page and a build is still unwinding', async () => {
    await openPage({ pageId: b.pageIds[1] }, other)
    const end = builderRun('component-builder')
    await returnToUserPage()
    expect(cur()).toBe(1)
    await end(); await wait()
    expect(cur()).toBe(0)
  })

  it('Stop while open-page runs', async () => {
    const slow = withPageReturn('open-page', async ({ pageId }) => { await wait(); go(1); return { success: true, payload: { pageId } } })
    const call = slow({ pageId: b.pageIds[1] }, other)
    await settle(); await returnToUserPage(); await call; await wait()
    expect(cur()).toBe(0)
  })

  it('Stop before the call has read the open page', async () => {
    const slow = withPageReturn('open-page', async ({ pageId }) => { await wait(); go(1); return { success: true, payload: { pageId } } })
    const call = slow({ pageId: b.pageIds[1] }, other)
    await returnToUserPage(); await call; await wait()
    expect(cur()).toBe(0)
  })

  it('a new turn is not moved by what the turn before left running', async () => {
    await openPage({ pageId: b.pageIds[1] }, other)
    const end = builderRun('component-builder')
    await returnToUserPage()
    turnStarts()
    await end(); await wait()
    expect(cur()).toBe(1)
    await returnToUserPage(); await wait()
    expect(cur()).toBe(0)
  })

  it('a variant set that fails after it opened the page', async () => {
    const f = withPageReturn('create-variant-set', async () => { go(1); return { success: false, message: 'Penpot did not combine', payload: { openedPage: { id: b.pageIds[1] } } } })
    await f({}, builder); await returnToUserPage(); await wait()
    expect(cur()).toBe(0)
  })

  it('FR-7.2: create-page with forUser leaves the user on the new page', async () => {
    await openPage({ pageId: b.pageIds[1] }, other)
    const make = withPageReturn('create-page', async () => { go(2); return { success: true, payload: { pageId: b.pageIds[2] } } })
    await make({ name: 'X', open: true, forUser: true }, other)
    await returnToUserPage(); await wait()
    expect(cur()).toBe(2)
  })

  const script = (result) => scriptPages(other, async () => { go(1); await settle(); return result() })
  const out = () => ({ success: true, openedPage: { id: b.pageIds[1], from: b.pageIds[0], ids: [b.pageIds[1]] } })

  it('a script that opened a page: the turn goes back, and the agent does not get the note', async () => {
    expect(await script(out)).toEqual({ success: true })
    await returnToUserPage(); await wait()
    expect(cur()).toBe(0)
  })

  it('a script that opens a page after open-page is not taken for a move of the user', async () => {
    await openPage({ pageId: b.pageIds[2] }, other)
    await script(out)
    await returnToUserPage(); await wait()
    expect(cur()).toBe(0)
  })

  it('open-page earlier in the turn, then one script that opens two pages', async () => {
    await openPage({ pageId: b.pageIds[1] }, other)
    await scriptPages(other, async () => {
      go(2); go(1)
      await settle()
      return { success: true, openedPage: { id: b.pageIds[1], from: b.pageIds[1], ids: [b.pageIds[2], b.pageIds[1]] } }
    })
    await returnToUserPage(); await wait()
    expect(cur()).toBe(0)
  })

  it('Stop while the script runs', async () => {
    const call = scriptPages(other, async () => { await wait(); go(1); return out() })
    await returnToUserPage(); await call; await wait()
    expect(cur()).toBe(0)
  })
})
