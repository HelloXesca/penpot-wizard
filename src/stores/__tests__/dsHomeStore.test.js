// SRS-25 FR-1.2, FR-1.5, NFR-1: the panel's home of the design system, on the plugin's own handlers.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { $dsHome, readHome, readPages, chooseHome, __setDsHomeTransport, resetDsHomeStoreForTests, WORK_MS } from '../dsHomeStore.js'
import { dispatchClientQuery } from '../../plugin/dispatch.js'
import { setWriteNotifier } from '../../plugin/projectAssets.js'
import { runGetDesignSystemHome } from '../../assets/tools/designSystemTools.js'
import { ClientQueryType as T, PluginMessageType } from '../../types/types.js'
import { homeText, HOME_TEXTS } from '../../utils/dsHome.js'
import { buildFile, names } from '../../utils/__tests__/dsHomeFixtures.js'

let calls
const connect = (f) => {
  globalThis.penpot = f.penpot
  __setDsHomeTransport(async (type, payload) => {
    calls.push({ type, payload })
    return dispatchClientQuery(type, payload)
  })
}
const file = (options) => buildFile([{ name: 'Page 1', boards: [{ name: 'COMPONENTS', units: names('Button', 6) }, { name: 'Forms' }] }], options)
const forms = (b) => ({ pageId: b.pageIds[0], boardId: b.ids['Page 1/Forms'] })
const post = (type, payload = {}) => window.dispatchEvent(new MessageEvent('message', { data: { type, payload } }))
const reads = () => calls.filter((c) => c.type === T.READ_DS && c.payload.part === 'home').length
const text = () => homeText($dsHome.get().home)
const STRUCTURE = "Home: board COMPONENTS on page Page 1 (this file's own structure)"

beforeEach(() => { calls = []; resetDsHomeStoreForTests() })
afterEach(() => { resetDsHomeStoreForTests(); delete globalThis.penpot })

describe('dsHomeStore', () => {
  it('AC-4: a choice is saved in the file and the home follows it', async () => {
    const b = file()
    connect(b.f)
    await readHome()
    expect(text()).toBe(STRUCTURE)
    await chooseHome(forms(b))
    expect(b.f.penpot.currentFile.getSharedPluginData('penpot-ai-wizard', 'ds.home'))
      .toBe(`{"v":1,"home":{"pageId":"${b.pageIds[0]}","boardId":"${b.ids['Page 1/Forms']}"}}`)
    expect(text()).toBe('Home: board Forms on page Page 1 (your choice)')
    expect($dsHome.get().notice).toBeNull()
    await chooseHome('default')
    expect(text()).toBe('Home: board COMPONENTS on page Design system (your choice)')
  })

  it('AC-4: what one user saved is read by the next read', async () => {
    const b = file()
    connect(b.f)
    await chooseHome(forms(b))
    resetDsHomeStoreForTests()
    connect(b.f)
    await readHome()
    expect(text()).toBe('Home: board Forms on page Page 1 (your choice)')
  })

  it('AC-4: a file that cannot be edited keeps the choice for the session and says so', async () => {
    const b = file({ readOnly: true })
    connect(b.f)
    await chooseHome(forms(b))
    expect($dsHome.get()).toMatchObject({ stored: '', notice: HOME_TEXTS.sessionOnly })
    expect(text()).toBe('Home: board Forms on page Page 1 (your choice)')
    await readHome({ force: true })
    expect(text()).toBe('Home: board Forms on page Page 1 (your choice)')
  })

  it('AC-4: Cancel saves nothing: a read sends no write', async () => {
    connect(file().f)
    await readHome()
    expect(calls.map((c) => c.type)).not.toContain(T.SAVE_DS_HOME)
  })

  it('AC-4: a choice another user saved meanwhile is not written over', async () => {
    const b = file()
    connect(b.f)
    await readHome()
    b.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home', '{"v":1,"home":"default"}')
    await chooseHome(forms(b))
    expect($dsHome.get().notice).toMatch(/changed in this file/)
    expect(text()).toBe('Home: board COMPONENTS on page Design system (your choice)')
  })

  it('FR-1.2: a write marks the home old and the next call reads again', async () => {
    connect(file().f)
    await readHome()
    await readHome()
    expect(reads()).toBe(1)
    post(PluginMessageType.PROJECT_WRITE, { comments: true })
    await readHome()
    expect(reads()).toBe(1)
    for (const [type, payload] of [[PluginMessageType.PROJECT_WRITE, {}], ['CONTENT_SAVE', {}], [PluginMessageType.FILE_CHANGE, { event: 'contentrollback' }]]) {
      const before = reads()
      post(type, payload)
      await new Promise((r) => setTimeout(r))
      await readHome()
      expect(reads()).toBe(before + 1)
    }
  })

  it('FR-1.2: a read made during a write is not kept', async () => {
    connect(file().f)
    const running = readHome()
    post(PluginMessageType.PROJECT_WRITE)
    await new Promise((r) => setTimeout(r))
    await running
    await readHome()
    expect(reads()).toBe(2)
  })

  it('NFR-1: the panel never asks for more than 12 ms of work', async () => {
    connect(file().f)
    await readHome()
    const steps = calls.filter((c) => c.payload.part === 'places')
    expect(WORK_MS).toBe(12)
    expect(steps.length).toBeGreaterThan(0)
    expect(steps.every((c) => c.payload.workMs <= 12 && c.payload.fromPanel)).toBe(true)
  })

  it('FR-1.5: another file drops the session choice', async () => {
    const b = file({ readOnly: true })
    connect(b.f)
    await chooseHome(forms(b))
    post(PluginMessageType.FILE_CHANGE, { event: 'filechange' })
    await new Promise((r) => setTimeout(r))
    expect($dsHome.get()).toMatchObject({ status: 'idle', session: null })
    await readHome()
    expect(text()).toBe(STRUCTURE)
  })

  it('FR-4.8: a read that fails says so', async () => {
    __setDsHomeTransport(async () => ({ success: false, message: 'x' }))
    await readHome()
    expect($dsHome.get().status).toBe('error')
  })

  it('FR-1.5: a read that runs while another file is opened shows the new file', async () => {
    const a = file()
    const other = buildFile([{ name: 'B page', boards: [{ name: 'COMPONENTS', units: names('Tag', 7) }] }])
    let release
    const hold = new Promise((r) => { release = r })
    globalThis.penpot = a.f.penpot
    __setDsHomeTransport(async (type, payload) => {
      const res = await dispatchClientQuery(type, payload)
      if (payload.part === 'places' && globalThis.penpot === a.f.penpot) await hold
      return res
    })
    const running = readHome()
    await new Promise((r) => setTimeout(r))
    globalThis.penpot = other.f.penpot
    post(PluginMessageType.FILE_CHANGE, { event: 'filechange' })
    await new Promise((r) => setTimeout(r))
    const again = readHome()
    release()
    for (const state of [await running, await again, $dsHome.get()]) {
      expect(homeText(state.home)).toBe("Home: board COMPONENTS on page B page (this file's own structure)")
    }
  })

  it('FR-1.5: a choice made as another file opens is not saved in it', async () => {
    const a = file()
    connect(a.f)
    const saving = chooseHome(forms(a))
    post(PluginMessageType.FILE_CHANGE, { event: 'filechange' })
    await new Promise((r) => setTimeout(r))
    await saving
    expect(calls.map((c) => c.type)).not.toContain(T.SAVE_DS_HOME)
  })

  it('FR-1.6: the page changed during a read is the open page', async () => {
    const b = file()
    globalThis.penpot = b.f.penpot
    __setDsHomeTransport(async (type, payload) => {
      const res = await dispatchClientQuery(type, payload)
      if (payload.part === 'places') {
        post(PluginMessageType.PAGE_CHANGE, { pageId: 'p9' })
        await new Promise((r) => setTimeout(r))
      }
      return res
    })
    await readHome()
    expect($dsHome.get().openPageId).toBe('p9')
    post(PluginMessageType.PAGE_CHANGE, { pageId: 'p10' })
    await new Promise((r) => setTimeout(r))
    expect($dsHome.get().openPageId).toBe('p10')
  })

  it('AC-4: a save that failed for another reason is said, and the file is read again', async () => {
    const b = file()
    connect(b.f)
    __setDsHomeTransport(async (type, payload) => (type === T.SAVE_DS_HOME
      ? { success: false, message: 'The plugin did not answer in time.', payload: { error: 'timeout', outcomeUnknown: true } }
      : (calls.push({ type, payload }), dispatchClientQuery(type, payload))))
    await chooseHome(forms(b))
    expect($dsHome.get()).toMatchObject({ session: null, notice: HOME_TEXTS.notSaved })
    expect(reads()).toBe(2)
    expect(text()).toBe(STRUCTURE)
  })

  it('AC-4: the notice of a conflict goes at the next read', async () => {
    const b = file()
    connect(b.f)
    await readHome()
    b.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home', '{"v":1,"home":"default"}')
    await chooseHome(forms(b))
    expect($dsHome.get().notice).not.toBeNull()
    await readHome({ force: true })
    expect($dsHome.get().notice).toBeNull()
  })

  it('AC-4: a save that timed out after the file kept it is not called a failure', async () => {
    const b = file()
    connect(b.f)
    __setDsHomeTransport(async (type, payload) => {
      const res = await dispatchClientQuery(type, payload)
      return type === T.SAVE_DS_HOME
        ? { success: false, message: 'The plugin did not answer in time.', payload: { error: 'timeout', outcomeUnknown: true } }
        : res
    })
    await chooseHome(forms(b))
    expect($dsHome.get()).toMatchObject({ session: null, notice: null })
    expect(text()).toBe('Home: board Forms on page Page 1 (your choice)')
  })

  const builder = { experimental_context: { delegationChain: ['component-builder'] } }

  it('FR-1.2: the home tool answers from a new read after each write of an agent', async () => {
    const b = buildFile([{ name: 'Page 1' }])
    connect(b.f)
    setWriteNotifier((lists) => post(PluginMessageType.PROJECT_WRITE, { lists }))
    try {
      await dispatchClientQuery(T.DRAW_SHAPE, { shapeType: 'rectangle', params: { name: 'x', x: 0, y: 0, width: 9, height: 9 } })
      expect((await runGetDesignSystemHome({}, builder)).message).toContain('create page "Design system"')
      await dispatchClientQuery(T.CREATE_PAGE, { name: 'Design system', open: true })
      expect((await runGetDesignSystemHome({}, builder)).message).toContain('The page exists')
    } finally {
      setWriteNotifier(null)
    }
  })

  it('FR-1.2: a forced read asked while a read runs is a new one', async () => {
    const b = file()
    connect(b.f)
    const first = readHome()
    await Promise.all([first, readHome({ force: true }), readHome({ force: true })])
    expect(reads()).toBe(2)
  })

  it('NFR-1: a page deleted between two steps does not hide the next one: the read begins again', async () => {
    const steps = { all: ['a', 'b', 'c'] }
    const step = async ({ from }) => {
      const read = { file: { id: 'f' }, total: steps.all.length, pages: [{ id: steps.all[from] }], next: from + 1 < steps.all.length ? from + 1 : null }
      if (from === 1 && steps.all.length === 3) steps.all = ['b', 'c']
      return read
    }
    // the first two steps read three pages; the third would be past the end of two
    expect((await readPages(step)).pages.map((p) => p.id)).toEqual(['b', 'c'])
    let n = 0
    expect(await readPages(async ({ from }) => ({ file: { id: `f${(n += 1)}` }, total: 2, pages: [], next: from ? null : 1 }))).toBeNull()
  })

  it('NFR-1: the pages of several steps are put together, and a step that fails gives no home without boards', async () => {
    const b = buildFile([{ name: 'Page 1' }, { name: 'Page 2', boards: [{ name: 'COMPONENTS', units: names('Button', 6) }] }])
    globalThis.penpot = b.f.penpot
    let broken = false
    __setDsHomeTransport(async (type, payload) => {
      calls.push({ type, payload })
      if (broken && payload.part === 'home' && payload.from) return { success: false, message: 'x' }
      return dispatchClientQuery(type, { ...payload, workMs: -1 })
    })
    await readHome()
    expect(calls.filter((c) => c.payload.part === 'home').map((c) => c.payload.from)).toEqual([0, 1])
    expect($dsHome.get().pages.map((p) => p.name)).toEqual(['Page 1', 'Page 2'])
    const read = text()
    broken = true
    await readHome({ force: true })
    expect($dsHome.get().status).toBe('error')
    expect($dsHome.get().pages).toHaveLength(2)
    expect(text()).toBe(read)
  })

  it('NFR-1: the places of several steps are put together', async () => {
    const b = file()
    globalThis.penpot = b.f.penpot
    __setDsHomeTransport(async (type, payload) => (calls.push({ type, payload }),
      dispatchClientQuery(type, { ...payload, workMs: -1 })))
    await readHome()
    expect(calls.filter((c) => c.payload.part === 'places').map((c) => c.payload.from)).toEqual([0, 1, 2, 3, 4, 5])
    expect($dsHome.get().units).toHaveLength(6)
    expect(text()).toBe(STRUCTURE)
  })
})
