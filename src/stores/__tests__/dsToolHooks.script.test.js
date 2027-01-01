// SRS-25 FR-1.6: the result of a script that made components outside the home says so, on the real runner.
import './beautyMemoryStorage'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { setRelocationBuilt } from '@/utils/relocationSwitch'

// SRS-25 §9.4: built and switched off; on for these tests
setRelocationBuilt(true)

let onScript
vi.mock('@/utils/pluginUtils', async () => {
  const realm = await import('@/plugin/inRealmPluginUtils')
  return { ...realm, sendMessageToPlugin: (type, payload) => (type.startsWith('SCRIPT_') ? onScript(type, payload) : realm.sendMessageToPlugin(type, payload)) }
})

const { createCodeModeTools } = await import('@/assets/tools/codeModeTools')
const { createScriptRunner } = await import('@/plugin/script/scriptRunner')
const { configureUndoSession, beginSession, endSession } = await import('@/plugin/script/undoSession')
const { scriptableTools } = await import('@/assets/tools/scriptableTools')
const { resetTurnState } = await import('@/plugin/api10/turnState')
const { dispatchClientQuery } = await import('@/plugin/dispatch')
const { readHome, __setDsHomeTransport, resetDsHomeStoreForTests } = await import('@/stores/dsHomeStore')
const { __setDsHooksTransport, resetDsToolHooksForTests, returnToUserPage, OUTSIDE_HOME } = await import('@/stores/dsToolHooks')
const { resetTurnBudget } = await import('@/stores/turnBudget')
const { buildFile, names } = await import('@/utils/__tests__/dsHomeFixtures')
const { CODE_MODE_AGENTS, codeModeOf } = await import('@/codeMode/agentMode')
const { componentBuilderAgent } = await import('@/assets/agents/componentBuilderAgent')

const [runScript] = createCodeModeTools({})
const run = (code, extra) => runScript.function({ code, ...extra }, {})
let b
let reads
const send = async (type, payload) => { reads.push(payload.part ?? type); return dispatchClientQuery(type, payload) }
const full = () => reads.filter((r) => r === 'places').length
const MANY = (n) => `${n} of these components are outside the home. Do not move them. Tell the user to use Plan the move.`

const use = (pages) => {
  b = buildFile(pages)
  globalThis.penpot = b.f.penpot
  configureUndoSession({ getPenpot: () => b.f.penpot })
}
const PAGES = [
  { name: 'Page 1', boards: [{ name: 'Screen', other: 1 }, { name: 'Forms' }] },
  { name: 'Design system', boards: [{ name: 'COMPONENTS', units: names('Button', 1) }] },
]
const inside = (board, name) => b.f.childOf(b.ids[board], 'board', { name })
const convert = (id) => `penpot.library.local.createComponent([penpot.currentPage.getShapeById(${JSON.stringify(id)})]);`

beforeEach(() => {
  resetDsHomeStoreForTests()
  resetDsToolHooksForTests()
  resetTurnState()
  resetTurnBudget()
  use(PAGES)
  reads = []
  __setDsHooksTransport(send)
  __setDsHomeTransport(send)
  const runner = createScriptRunner({ tools: scriptableTools, caps: { evaluator: 'function' } })
  onScript = async (type, payload) => {
    if (type === 'SCRIPT_CAPS') return { success: true, payload: { evaluator: 'function', fetchRemoved: true, undoBlock: true, waitForSave: true } }
    if (type === 'SCRIPT_RUN') return runner.handleScriptRun(payload)
    if (type === 'SCRIPT_BEGIN') return { success: true, payload: beginSession(payload) }
    if (type === 'SCRIPT_END') return { success: true, payload: endSession(payload) }
    return runner.handleScriptAbort(payload)
  }
})
afterEach(() => { resetDsHomeStoreForTests(); resetDsToolHooksForTests(); delete globalThis.penpot })

describe('the note on a script that made components', () => {
  it('AC-4 (FR-1.6): one made with api.createComponent outside the home gets the sentence once', async () => {
    const card = inside('Page 1/Screen', 'Card')
    const out = await run(`await api.createComponent({ shapeIds: [${JSON.stringify(card)}], name: 'Card' }); return 1;`)
    expect(out).toMatchObject({ success: true, result: 1, note: OUTSIDE_HOME })
    expect(out.createdComponentIds).toHaveLength(1)
  })

  it('AC-4: shapes that were there before, converted with raw calls, are counted', async () => {
    const [x, y, z] = [inside('Page 1/Screen', 'X'), inside('Page 1/Screen', 'Y'), inside('Design system/COMPONENTS', 'Z')]
    b.f.setActivePage(b.pageIds[1])
    const home = await run(convert(z))
    expect(home.success).toBe(true)
    expect(home.note).toBeUndefined()
    b.f.setActivePage(b.pageIds[0])
    reads = []
    const out = await run(convert(x) + convert(y))
    expect(out).toMatchObject({ success: true, note: MANY(2) })
    // one read places the two components, and one read of the whole file decides that they are outside
    expect(reads.filter((r) => r === 'where')).toHaveLength(1)
    expect(full()).toBe(1)
  })

  it('AC-4: a script that makes no component reads nothing', async () => {
    const out = await run('penpot.createRectangle(); return 1;')
    expect(out.success).toBe(true)
    expect(out.createdComponentIds).toBeUndefined()
    expect(reads).toEqual([])
  })

  it('AC-4: a script that fails keeps its error and gets the note; a rolled back one gets none', async () => {
    const code = (id) => `${convert(id)} penpot.createRectangle(); throw new Error('x');`
    const kept = await run(code(inside('Page 1/Screen', 'X')))
    expect(kept).toMatchObject({ success: false, note: OUTSIDE_HOME })
    const back = await run(code(inside('Page 1/Screen', 'Y')), { onError: 'rollback' })
    expect(back.undo.rolledBack).toBe(true)
    expect(back.note).toBeUndefined()
  })

  it('AC-4: a home that did not exist at the last read is looked at again, so what was built in it has no note', async () => {
    use([{ name: 'Page 1', boards: [{ name: 'Screen', other: 1 }] }])
    await readHome()
    const page = (await dispatchClientQuery('CREATE_PAGE', { name: 'Design system', open: true })).payload.pageId
    const card = b.f.childOf(b.f.shapeOn(page, 'board', { name: 'COMPONENTS' }), 'board', { name: 'Card' })
    reads = []
    const out = await run(convert(card))
    expect(out.success).toBe(true)
    expect(out.note).toBeUndefined()
    expect(full()).toBe(0)
  })

  it('AC-4: a script that fills an empty COMPONENTS board has no note: the whole file is read once and decides', async () => {
    use([{ name: 'Page 1', boards: [{ name: 'Screen', other: 1 }, { name: 'COMPONENTS' }] }])
    await readHome()
    reads = []
    const out = await run(Array.from({ length: 6 }, (_, i) => convert(inside('Page 1/COMPONENTS', `Button ${i}`))).join(''))
    expect(out.success).toBe(true)
    expect(out.createdComponentIds).toHaveLength(6)
    expect(out.note).toBeUndefined()
    expect(full()).toBe(1)
  })

  it('AC-4: with no home read yet the file is read once', async () => {
    expect((await run(convert(inside('Page 1/Screen', 'X')))).note).toBe(OUTSIDE_HOME)
    expect(full()).toBe(1)
  })

  it('AC-4: a home chosen since the last read is taken from the file, without a read of all components', async () => {
    await readHome()
    b.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home',
      `{"v":1,"home":{"pageId":"${b.pageIds[0]}","boardId":"${b.ids['Page 1/Forms']}"}}`)
    reads = []
    const out = await run(convert(inside('Page 1/Forms', 'Card')))
    expect(out.success).toBe(true)
    expect(out.note).toBeUndefined()
    expect(full()).toBe(0)
  })

  it('AC-4: a check that fails leaves the result as it was, and at most 20 components are asked for', async () => {
    const ids = Array.from({ length: 22 }, (_, i) => inside('Page 1/Screen', `C${i}`))
    const many = await run(ids.map(convert).join(''))
    expect(many.createdComponentIds).toHaveLength(20)
    expect(many.note).toBe(MANY(20))
    __setDsHooksTransport(async () => { throw new Error('gone') })
    const out = await run(convert(inside('Page 1/Screen', 'Last')))
    expect(out.success).toBe(true)
    expect(out.note).toBeUndefined()
  })
})

describe('SRS-34 plan 6.8: no script of a listed ComponentBuilder moves the user', () => {
  it('SRS-25 AC-4: neither api.createPage nor the raw calls open a page', async () => {
    CODE_MODE_AGENTS.push('component-builder')
    const [script] = createCodeModeTools({ codeMode: codeModeOf(componentBuilderAgent), singleTools: false })
    CODE_MODE_AGENTS.length = 0
    const pages = () => globalThis.penpot.currentFile.pages.length
    const before = [b.f.activePageId(), pages()]
    for (const code of [
      "await api.createPage({ name: 'x', open: true })",
      "await api.openPage({ pageId: 'x' })",
      'penpot.createPage()',
      'await penpot.openPage(penpot.currentFile.pages[1])',
    ]) {
      expect((await script.function({ code }, {})).success, code).toBe(false)
      expect([b.f.activePageId(), pages()], code).toEqual(before)
    }
  })
})

// SRS-37 FR-7.1: through the real run-script tool
describe('a script that opens another page', () => {
  it('the turn goes back, and the result does not carry the note', async () => {
    use([
      { name: 'Page 1', boards: [{ name: 'Screen', other: 1 }] },
      { name: 'Design system', boards: [{ name: 'COMPONENTS', units: names('Button', 2) }] },
    ])
    const ids = b.f.components().map((c) => c.id)
    const values = Object.fromEntries(ids.map((id, i) => [id, String(i)]))
    const out = await run(`await api.createVariantSet(${JSON.stringify({ componentIds: ids, properties: [{ name: 'P', values }] })}); return 1;`)
    expect(out).toMatchObject({ success: true, result: 1 })
    expect(out).not.toHaveProperty('openedPage')
    expect(b.f.penpot.currentPage.id).toBe(b.pageIds[1])
    await returnToUserPage()
    expect(b.f.penpot.currentPage.id).toBe(b.pageIds[0])
  })
})
