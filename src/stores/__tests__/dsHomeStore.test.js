// SRS-25 FR-1.2, FR-1.5, NFR-1: the panel's home of the design system, on the plugin's own handlers.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { $dsHome, readHome, chooseHome, __setDsHomeTransport, resetDsHomeStoreForTests, WORK_MS } from '../dsHomeStore.js'
import { dispatchClientQuery } from '../../plugin/dispatch.js'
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
})
