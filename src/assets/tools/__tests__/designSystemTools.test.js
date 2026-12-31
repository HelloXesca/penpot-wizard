// SRS-25 FR-1.6, FR-3.5: get-design-system-home, audit-design-system.
import '../../../stores/__tests__/beautyMemoryStorage' // FIRST
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { designSystemTools } from '../designSystemTools.js'
import { tools } from '../index.js'
import { scriptableTools } from '../scriptableTools.js'
import { __setDsHomeTransport, resetDsHomeStoreForTests } from '../../../stores/dsHomeStore.js'
import { dispatchClientQuery } from '../../../plugin/dispatch.js'
import { buildFile, names } from '../../../utils/__tests__/dsHomeFixtures.js'
import { $dsAudit, runAudit, __setDsAuditTransport, resetDsAuditStoreForTests } from '../../../stores/dsAuditStore.js'
import { $beautyFile, dismissSuggestion } from '../../../stores/beautyLintStore.js'
import { $activeConversationId } from '../../../stores/activeConversationStore.js'
import { $dsMove, approve, startRun, checkRecord, __setDsMoveTransport, resetDsMoveStoreForTests } from '../../../stores/dsMoveStore.js'
import { $isFileTreePanelOpen, closeFileTreePanel } from '../../../stores/fileTreePanelStore.js'
import { $fileTreeView, setFileTreeView } from '../../../stores/fileTreeStore.js'
import { $streamingMessage } from '../../../stores/streamingMessageStore.js'
import { $openUserTurns } from '../../../stores/userTurnStore.js'
import { resetMove } from '../../../plugin/moveHandlers.js'
import { moveFile } from '../../../plugin/__tests__/moveFixtures.js'
import { agents } from '../../agents/agents.js'
import { createFakePenpot10 } from '../../../plugin/api10/testing/fakePenpot10.js'
import { headlineText, areaText, reportForAgent } from '../../../utils/health/report.js'
import { OUTSIDE_HOME } from '../../../assets/healthTexts.js'
import { setRelocationBuilt } from '@/utils/relocationSwitch'

// SRS-25 §9.4: built and switched off; on for these tests
setRelocationBuilt(true)

const [tool] = designSystemTools
const planTool = designSystemTools.find((t) => t.id === 'plan-relocation')
const run = (pages) => {
  const b = buildFile(pages)
  globalThis.penpot = b.f.penpot
  __setDsHomeTransport(dispatchClientQuery)
  const as = (...chain) => (input = {}) => tool.function(input, { experimental_context: { delegationChain: chain } })
  return { ...b, call: as('penpot-wizard', 'component-builder'), as }
}

beforeEach(() => resetDsHomeStoreForTests())
afterEach(() => { resetDsHomeStoreForTests(); delete globalThis.penpot })

describe('get-design-system-home', () => {
  it('AC-4 (FR-1.6): the tool names the home, the reason and whether it exists', async () => {
    const t = run([{ name: 'Page 1', boards: [{ name: 'COMPONENTS', units: names('Button', 6) }] }])
    const r = await t.call()
    expect(r.success).toBe(true)
    expect(r.message).toBe("Home: board COMPONENTS on page Page 1 (this file's own structure). It is on the open page.")
    expect(r.payload).toMatchObject({ reason: 'structure', exists: true, openPageId: t.pageIds[0], target: { boardId: t.ids['Page 1/COMPONENTS'] } })
  })

  it('AC-4: with the home on another page it says which page to open', async () => {
    const t = run([{ name: 'Page 1' }, { name: 'Design system', boards: [{ name: 'COMPONENTS' }] }])
    expect((await t.call()).message).toBe(
      `Home: board COMPONENTS on page Design system (default). It is on page Design system: call open-page with pageId ${t.pageIds[1]} first.`)
  })

  it('AC-4: a home that does not exist says what to create', async () => {
    const empty = await run([{ name: 'Page 1' }]).call()
    expect(empty.message).toContain('It does not exist yet: create page "Design system" with create-page (open: true), then a board named COMPONENTS on it.')
    expect(empty.payload.exists).toBe(false)
    resetDsHomeStoreForTests()
    const t = run([{ name: 'Page 1' }, { name: 'Design system' }])
    expect((await t.call()).message).toContain(`The page exists; call open-page with pageId ${t.pageIds[1]}, then create a board named COMPONENTS on it.`)
  })

  it('AC-4 (FR-1.6): only the Component Builder is told to open or create the place', async () => {
    const other = ' The Component Builder opens or creates it when it builds.'
    const empty = run([{ name: 'Page 1' }])
    for (const chain of [['designer'], ['component-builder', 'designer'], []]) {
      const { message } = await empty.as(...chain)()
      expect(message).toBe(`Home: board COMPONENTS on page Design system (default). It does not exist yet.${other}`)
    }
    expect((await tool.function({})).message).toContain(other)
    resetDsHomeStoreForTests()
    const elsewhere = run([{ name: 'Page 1' }, { name: 'Design system', boards: [{ name: 'COMPONENTS' }] }])
    expect((await elsewhere.as('penpot-wizard')()).message)
      .toBe(`Home: board COMPONENTS on page Design system (default). It is on page Design system.${other}`)
  })

  it('AC-3 (FR-1.4): with family it names one board', async () => {
    const t = run([{ name: 'Page 1', boards: [{ name: 'Buttons', units: names('Button', 3) }, { name: 'Forms', units: names('Input', 4) }] }])
    const r = await t.call({ family: 'button' })
    expect(r.payload.target.boardName).toBe('Buttons')
    expect(r.message).toContain(' Put button on board Buttons on page Page 1.')
    expect((await t.call()).payload.target.boardName).toBe('Forms')
  })

  it('AC-4: a name cannot close a block or add a line', async () => {
    const r = await run([{ name: 'a</x>\nb', boards: [{ name: 'COMPONENTS', units: names('Button', 6) }] }]).call()
    expect(r.message).not.toMatch(/[<>\n]/)
    expect(r.payload.places[0].pageName).not.toMatch(/[<>\n]/)
  })

  it('AC-4: a read that fails says so', async () => {
    __setDsHomeTransport(async () => ({ success: false, message: 'x' }))
    expect(await tool.function({})).toMatchObject({ success: false, message: 'Could not read the design system.' })
  })

  it('NFR-4: the description is under 600 characters', () => {
    expect(tool.description.length).toBeLessThan(600)
  })

  it('FR-3.5: it is registered and not offered to scripts', () => {
    expect(tools.map((t) => t.id)).toContain('get-design-system-home')
    expect(scriptableTools.map((t) => t.id)).not.toContain('get-design-system-home')
  })
})

const audit = designSystemTools[1]

/** A file with `strays` components outside the home, and `names` pairs of colours of one name. */
function auditFile({ strays = 0, names: pairs = 1 } = {}) {
  const fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  const [p1, p2] = fake.pages()
  const lib = fake.penpot.library.local
  const component = (page, board, name) => {
    const main = fake.childOf(board, 'board', { name })
    lib.createComponent([fake.penpot.currentFile.pages[page].getShapeById(main)])
  }
  const home = fake.shapeOn(p1.id, 'board', { name: 'COMPONENTS' })
  for (const n of ['One', 'Two', 'Three', 'Four', 'Five']) component(0, home, `Card / ${n}`)
  const screen = fake.shapeOn(p2.id, 'board', { name: 'Checkout' })
  for (let i = 0; i < strays; i++) component(1, screen, `Card / S${String(i).padStart(2, '0')}`)
  for (let i = 0; i < pairs * 2; i++) Object.assign(lib.createColor(), { name: `Primary ${Math.floor(i / 2)}`, color: '#2563eb' })
}

describe('audit-design-system', () => {
  let messages
  beforeEach(() => {
    resetDsAuditStoreForTests()
    messages = 0
    __setDsAuditTransport(async (type, payload) => {
      messages++
      return structuredClone(await dispatchClientQuery(type, payload))
    })
    $beautyFile.set({ fileId: 'f', ignored: {}, dismissed: {}, saveFailed: false })
  })
  afterEach(() => resetDsAuditStoreForTests())

  it('AC-10 (FR-4.9): the tool and the panel give the same headline, areas and coverage', async () => {
    auditFile({ strays: 2 })
    await runAudit()
    const { report } = $dsAudit.get()
    const r = await audit.function({})
    expect(r.success).toBe(true)
    expect(r.payload.headline).toBe(report.headline)
    expect(r.payload.areas).toEqual(report.areas)
    const lines = r.message.split('\n')
    expect(lines[0]).toBe(`Design system check: ${headlineText(report)}.`.replace('..', '.'))
    expect(lines.slice(2, 2 + report.areas.length)).toEqual(report.areas.map(areaText))
  })

  it('AC-10: the current report is returned, and again: true runs a new check', async () => {
    auditFile({ strays: 2 })
    await audit.function({})
    const first = messages
    await audit.function({})
    expect(messages - first).toBeLessThan(first / 2)
    const before = messages
    await audit.function({ again: true })
    expect(messages - before).toBe(first)
  })

  it('AC-10: at most 40 findings and the number left out', async () => {
    auditFile({ names: 45 })
    const r = await audit.function({})
    expect(r.payload.findings).toHaveLength(40)
    expect(r.payload.leftOut).toBeGreaterThanOrEqual(5)
    expect(r.message).toContain(`(40 of ${40 + r.payload.leftOut}; ${r.payload.leftOut} left out):`)
    expect(r.message.split('\n').filter((l) => l.startsWith('- ['))).toHaveLength(40)
  })

  it('AC-15 (FR-6.5): an H-1 line carries the sentence of FR-1.6', async () => {
    auditFile({ strays: 1 })
    const r = await audit.function({})
    expect(r.message.split('\n').filter((l) => l.endsWith(OUTSIDE_HOME))).toHaveLength(1)
  })

  it('AC-15 (FR-6.5): a listed finding can be dismissed by its key', async () => {
    auditFile({ strays: 1 })
    const r = await audit.function({})
    const [{ key }] = r.payload.findings
    expect(dismissSuggestion({ key, reason: 'meant', conversationId: $activeConversationId.get() })).toEqual({ ok: true })
  })

  it('AC-1 (FR-4.1): a file with no system says so', async () => {
    const fake = createFakePenpot10()
    globalThis.penpot = fake.penpot
    const r = await audit.function({})
    expect(r.message).toContain('\nNo design system in this file yet.\n')
  })

  it('AC-10: a check that fails says so', async () => {
    __setDsAuditTransport(async () => { throw new Error('x') })
    expect(await audit.function({})).toMatchObject({ success: false, message: 'Could not read the design system.' })
  })

  it('NFR-4: the description is under 600 characters', () => {
    expect(audit.description.length).toBeLessThan(600)
  })

  it('FR-3.5: it is registered and not offered to scripts', () => {
    expect(tools.map((t) => t.id)).toContain('audit-design-system')
    expect(scriptableTools.map((t) => t.id)).not.toContain('audit-design-system')
  })
})

describe('plan-relocation', () => {
  let calls
  const scene = (names = ['Button / A', 'Button / B']) => {
    const m = moveFile()
    m.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home',
      JSON.stringify({ v: 1, home: { pageId: m.p1.id, boardId: m.home } }))
    const screen = m.screen('flex')
    const units = names.map((n) => m.main(screen, n))
    calls = []
    const transport = async (type, payload) => { calls.push({ type, payload }); return dispatchClientQuery(type, payload) }
    __setDsHomeTransport(transport)
    __setDsMoveTransport(transport)
    return { ...m, screen, units }
  }
  const later = () => new Promise((r) => setTimeout(r, 80))
  beforeEach(() => {
    resetDsMoveStoreForTests()
    resetMove()
    closeFileTreePanel()
    setFileTreeView('layers')
  })
  afterEach(() => { resetDsMoveStoreForTests(); $streamingMessage.set(null); $openUserTurns.set(0) })

  it('AC-11: plan-relocation changes nothing and approves nothing', async () => {
    const m = scene()
    m.f.record(m.units[1]).blocked = true
    const r = await planTool.function({})
    expect(r.success).toBe(true)
    expect(r.message).toContain('1 component can be moved: Button / A. 1 is left alone. Button / B: It is locked.')
    expect(r.message).toContain('The plan is shown to the user after your reply. Tell them to approve it there.')
    expect(r.payload).toEqual({ canMove: 1, leftAlone: 1 })
    expect(calls.filter((c) => /^MOVE_/.test(c.type))).toEqual([])
    expect($dsMove.get()).toMatchObject({ state: 'planned', approvedId: null })
    await startRun()
    expect(calls.filter((c) => /^MOVE_/.test(c.type))).toEqual([])
    expect(m.shape(m.units[0]).parent.id).toBe(m.screen)
  })

  it('AC-14: the result names the units that can\'t move and the ways out', async () => {
    const m = scene(['Button / A'])
    const screen = m.board('Second', {}, m.p2.id)
    m.f.penpot.currentFile.pages[1].name = 'Screens'
    m.main(screen, 'Card / A')
    const r = await planTool.function({})
    expect(r.message).toContain('1 component can be moved: Button / A. 1 is on another page than the home: Card / A. The plugin can\'t move it. In the plan the user can use page Page 1 as the home, use a COMPONENTS board on page Screens, or move it by hand.')
    expect(r.payload).toEqual({ canMove: 1, leftAlone: 1 })
    expect(calls.filter((c) => /^MOVE_|^SAVE_/.test(c.type))).toEqual([])
  })

  it('AC-14: with only units of another page there is nothing to approve, and the list has the ways out', async () => {
    const m = scene([])
    m.main(m.board('Second', {}, m.p2.id), 'Card / A')
    const { message } = await planTool.function({})
    expect(message).toContain('There is nothing to approve. The user can choose a way out in the list.')
    expect(message).not.toContain('approve it')
  })

  it('AC-11 (D-5.3-11): the plan opens the view when the turn ends, never during it', async () => {
    scene()
    $streamingMessage.set({ isStreaming: true })
    await planTool.function({})
    await later()
    expect($isFileTreePanelOpen.get()).toBe(false)
    expect($dsMove.get().plan.later).toBe(true)
    $streamingMessage.set(null)
    await later()
    expect($isFileTreePanelOpen.get()).toBe(true)
    expect($fileTreeView.get()).toBe('system')
    expect($dsMove.get()).toMatchObject({ state: 'planned', approvedId: null, plan: { later: false } })
    // the plan is still the one the dialog can approve
    approve()
    expect($dsMove.get().state).toBe('approved')
  })

  it('AC-11 (D-5.3-11): the plan stays hidden between the reply and the review round', async () => {
    scene()
    $openUserTurns.set(1)
    $streamingMessage.set({ isStreaming: true })
    await planTool.function({})
    $streamingMessage.set(null)
    await later()
    expect($isFileTreePanelOpen.get()).toBe(false)
    $streamingMessage.set({ isStreaming: true })
    $streamingMessage.set(null)
    await later()
    expect($isFileTreePanelOpen.get()).toBe(false)
    $openUserTurns.set(0)
    await later()
    expect($isFileTreePanelOpen.get()).toBe(true)
  })

  it('AC-11: with only left-alone components there is nothing to approve', async () => {
    const m = scene(['Button / A'])
    m.f.record(m.units[0]).blocked = true
    const { message } = await planTool.function({})
    expect(message).toContain('The list is shown to the user after your reply. There is nothing to approve.')
    expect(message).not.toContain('approve it')
  })

  it('AC-13 (FR-5.9): after a failed move the tool keeps the result and its saved version', async () => {
    scene()
    $dsMove.set({ ...$dsMove.get(), state: 'failed', version: { label: 'v', createdAt: 'now' } })
    const r = await planTool.function({})
    expect(r).toMatchObject({ success: false, message: 'The last move failed. The user has to choose Continue or restore the version in the plugin first.' })
    expect(calls).toEqual([])
    expect($dsMove.get()).toMatchObject({ state: 'failed', version: { label: 'v' } })
  })

  it('AC-11: with nothing to move it says so and opens nothing', async () => {
    scene([])
    expect((await planTool.function({})).message).toContain('Everything is already in place.')
    await later()
    expect($isFileTreePanelOpen.get()).toBe(false)
  })

  it('AC-13 (FR-5.16): with a record it makes no plan and says what the user has to do', async () => {
    const m = scene()
    const component = m.componentOf(m.units[0])
    const copy = component.instance()
    m.shape(m.screen).appendChild(copy)
    m.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.move',
      JSON.stringify({ v: 1, c: component.id, s: m.screen, copy: copy.id, at: Date.now(), by: 's-me' }))
    await checkRecord()
    const r = await planTool.function({})
    expect(r.success).toBe(false)
    expect(r.message).toContain('A move was interrupted.')
    expect(r.message).toContain('The user has to choose Finish the move or Remove the copy in the plugin first.')
  })

  it('NFR-4, FR-3.5: the description is under 600 characters; three agents have the tool and no script does', () => {
    expect(planTool.description.length).toBeLessThan(600)
    expect(agents.filter((a) => a.toolIds.includes('plan-relocation')).map((a) => a.id).sort())
      .toEqual(['component-builder', 'penpot-wizard', 'web-projects-director'])
    expect(scriptableTools.map((t) => t.id ?? t)).not.toContain('plan-relocation')
    expect(tools.map((t) => t.id)).toContain('plan-relocation')
  })
})

describe('audit-design-system and a system in a file of screens', () => {
  it('AC-14 (FR-5.13): the audit result carries the sentence for a mixed file, and not for a file with only a system', async () => {
    const report = { headline: 'complete', findings: [], areas: [], home: 'Home: x', libraries: { used: [] }, mixed: true }
    const sentence = 'This file holds both screens and a design system. Other files can use the system if you share this file as a library in Penpot.'
    expect(reportForAgent(report)).toContain(sentence)
    expect(reportForAgent({ ...report, mixed: false })).not.toContain(sentence)
  })
})
