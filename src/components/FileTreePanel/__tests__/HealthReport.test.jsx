// SRS-25 AC-8, AC-9, AC-10, AC-16: the report of an audit in the Diagnosis panel.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import DesignSystemView from '../DesignSystemView'
import { $dsAudit, runAudit, resetDsAuditStoreForTests, __setDsAuditTransport } from '@/stores/dsAuditStore'
import { $dsHome, resetDsHomeStoreForTests, __setDsHomeTransport } from '@/stores/dsHomeStore'
import { $beautyFile, $beautyPage, ignoreFindings, __setBeautyTransport } from '@/stores/beautyLintStore'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { dispatchClientQuery } from '@/plugin/dispatch'
import { $draftRequest } from '@/stores/messageDraftStore'
import { $guardrailsV2 } from '@/stores/settingsStore'
import { emptyGuardrailsV2, withLevelSwitch } from '@/utils/guardrailSettings'
import { runHealth } from '@/utils/health/rules'
import { buildReport } from '@/utils/health/report'
import { comp, colour, token, set, ds, plainFive } from '@/utils/health/__tests__/healthFixtures.js'
import { setRelocationBuilt } from '@/utils/relocationSwitch'

// SRS-25 §9.4: built and switched off; on for these tests
setRelocationBuilt(true)

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container
let root
const q = (sel) => container.querySelector(sel)
const qa = (sel) => [...container.querySelectorAll(sel)]
const button = (name) => qa('button').find((b) => b.textContent === name)
const click = async (el) => { await act(async () => { el.click(); await new Promise((r) => setTimeout(r, 30)) }) }
const text = () => container.textContent

const READ = { names: true, tokens: true, extras: true, errors: true, uses: true, places: { done: 9, total: 9, layers: 9 }, changed: false }
const data = () => ds({
  components: [...plainFive(), comp('x', 'Rectangle'), comp('n', 'Card / Lost', { noMain: true }), comp('y', 'Button / Ghost', { top: 'screen' })],
  stored: '{"v":1,"home":{"pageId":"p1","boardId":"home"}}',
  colours: [colour('k1', 'Brand / Primary'), colour('k2', 'Brand / Primary', '#000000')],
  sets: [set('s', [token('color.gone', '{nope}')])],
})
function reportOf(read = READ, stopped = false, input = data()) {
  return buildReport({ ds: input, findings: runHealth(input), ignored: $beautyFile.get().ignored, read, stopped })
}
const show = (state) => act(() => { $dsAudit.set({ status: 'done', report: null, old: false, progress: null, startedAt: 0, ...state }) })

beforeEach(async () => {
  resetDsAuditStoreForTests()
  resetDsHomeStoreForTests()
  __setDsHomeTransport(async () => ({ success: false }))
  __setDsAuditTransport(async () => ({ success: false }))
  $beautyFile.set({ fileId: 'f', ignored: {}, dismissed: {}, saveFailed: false })
  $beautyPage.set({ pageId: 'p1', name: 'Page 1' })
  $draftRequest.set(null)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => root.render(<DesignSystemView />))
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  $guardrailsV2.set(emptyGuardrailsV2())
  __setBeautyTransport()
  delete globalThis.penpot
})

const MIXED = 'This file holds both screens and a design system. Other files can use the system if you share this file as a library in Penpot.'
const findingOf = (name, part = '') => qa('[data-testid="beauty-finding"]').find((li) => li.textContent.includes(name) && li.textContent.includes(part))
const inside = (li, name) => [...li.querySelectorAll('button')].find((b) => b.textContent === name)

describe('SRS-25 FR-4.8 the report view', () => {
  it('AC-10 (FR-4.8): each state shows its text and its button', () => {
    show({ status: 'none' })
    expect(text()).toContain('Not checked yet.')
    expect(button('Check design system')).toBeDefined()
    show({ status: 'running' })
    expect(text()).toContain('Checking…')
    expect(button('Stop')).toBeUndefined()
    show({ status: 'running', progress: { done: 400, total: 2000 } })
    expect(qa('[role="status"]').map((e) => e.textContent)).toContain('Reading components 400 of 2,000')
    expect(button('Stop')).toBeDefined()
    show({ status: 'failed' })
    expect(qa('[role="alert"]').map((e) => e.textContent).join('')).toBe('Could not read the design system.')
    expect(button('Try again')).toBeDefined()
    show({ report: reportOf(READ, false, ds({ components: [] })) })
    expect(text()).toContain('No design system in this file yet.')
    expect(button('Ask the agent to design one')).toBeDefined()
    show({ report: { ...reportOf(), empty: 'library-only', libraries: { used: ['Acme DS'], notConnected: [], checkable: [] } } })
    expect(text()).toContain('This file has no design system of its own. It uses Acme DS.')
    expect(text()).toContain('Open that file and check it there.')
    show({ report: reportOf() })
    expect(text()).toContain('Complete')
    expect(button('Check again')).toBeDefined()
    expect(qa('li').filter((li) => /^File integrity: needs work/.test(li.textContent))).toHaveLength(1)
  })

  it('FR-4.3: Check the rest is offered when reading again can help, and gives its focus to the main button', () => {
    show({ report: reportOf(), rest: true })
    button('Check the rest').focus()
    show({ status: 'running', report: reportOf(), progress: { page: 4, of: 12 } })
    expect(button('Check the rest')).toBeUndefined()
    expect(document.activeElement).toBe(button('Checking…'))
    expect(qa('[role="status"]').map((e) => e.textContent)).toContain('Reading page 4 of 12')
    show({ report: reportOf(), rest: true, old: true })
    expect(button('Check the rest')).toBeUndefined()
  })

  it('AC-10: with Show me off for H-1 the finding is in the report', () => {
    $guardrailsV2.set(withLevelSwitch(emptyGuardrailsV2(), 'H-1', 'warning', 'show', false))
    show({ report: reportOf() })
    expect(text()).toContain('Component out of place')
  })

  it('AC-10 (FR-4.7): H-5 offers Ask the agent; a token in the wrong kind of set only says what to do', () => {
    const roles = [...Array.from({ length: 5 }, (_, i) => token(`role.${i}`, `{base.${i}}`)), token('odd', '#0000ff')]
    const input = ds({
      components: [...plainFive(), comp('a', 'Button / A'), comp('b', 'Button / B')],
      sets: [set('light', roles)],
    })
    show({ report: reportOf(READ, false, input) })
    expect(inside(findingOf('Missing variants or states'), 'Ask the agent')).toBeDefined()
    expect(findingOf('Wrong folder or set').textContent).toContain("Move it to a set of its kind")
    expect(inside(findingOf('Wrong folder or set'), 'Ask the agent')).toBeUndefined()
  })

  it('AC-10 (FR-4.7): each finding has the button of FR-6.2: Ask the agent, or none for H-1 and H-10', () => {
    show({ report: reportOf() })
    expect(inside(findingOf('Broken token'), 'Ask the agent')).toBeDefined()
    expect(inside(findingOf('Broken in Penpot'), 'Ask the agent')).toBeUndefined()
    const stray = findingOf('Component out of place')
    expect(inside(stray, 'Ask the agent')).toBeUndefined()
    expect(inside(stray, 'Show')).toBeDefined()
    // a colour has no Show
    expect(inside(findingOf('Duplicate in the system'), 'Show')).toBeUndefined()
    expect(text()).not.toContain('..')
  })

  it('AC-10: Ask the agent fills the message box and sends nothing', async () => {
    show({ report: reportOf() })
    await click(inside(findingOf('Broken token'), 'Ask the agent'))
    expect($draftRequest.get().text).toMatch(/^Fix this design system finding:\n- Broken token: color\.gone/)
  })

  it('AC-10: Ignore removes it, the area reads "Healthy, 1 ignored", Restore brings it back', () => {
    const found = reportOf().findings.find((f) => f.rule === 'H-6')
    act(() => { ignoreFindings([found], 'not-a-problem') })
    show({ report: reportOf() })
    expect(text()).toContain('Tokens: healthy, 1 ignored.')
    expect(findingOf('Broken token')).toBeUndefined()
    expect(button('Ignored (1)')).toBeDefined()
  })

  it('AC-8: a partial area is never shown as healthy, and the headline lists what is missing', () => {
    show({ report: reportOf({ ...READ, tokens: 'failed' }) })
    expect(text()).toContain('Partial. Not read in full: Place, Tokens, Use, Contrast.')
    expect(text()).toContain('Tokens: partial. Could not be read.')
    expect(text()).not.toContain('Tokens: healthy')
  })

  it('AC-8: an old report has its tag and Check again', () => {
    show({ report: reportOf(), old: true })
    expect(text()).toContain('May be out of date')
    expect(button('Check again')).toBeDefined()
  })

  it('AC-9: Fix first holds five at most, in order', () => {
    show({ report: reportOf() })
    const heading = qa('h3').find((h) => h.textContent.startsWith('Fix first'))
    const rows = [...heading.nextElementSibling.children]
    expect(rows.length).toBeLessThanOrEqual(5)
    expect(rows[0].textContent).toMatch(/Broken token|Broken in Penpot/)
  })
})

describe('SRS-25 AC-10 Show and Ignore in the report', () => {
  it('AC-10: a component on another page has Show unavailable with "Open page … to show this."', () => {
    $beautyPage.set({ pageId: 'p2', name: 'Screens' })
    const report = reportOf()
    report.findings.forEach((f) => { if (f.rule === 'H-1') Object.assign(f.subject, { mainPageId: 'p1', mainPageName: 'Design system' }) })
    show({ report })
    const stray = findingOf('Component out of place')
    expect(stray.textContent).toContain('Open page Design system to show this.')
    expect(inside(stray, 'Show').getAttribute('aria-disabled')).toBe('true')
  })

  it('AC-16: after Ignore the focus is on another finding', async () => {
    show({ report: reportOf() })
    const first = qa('[data-testid="beauty-finding"]')[0]
    await click(inside(first, 'Ignore'))
    // as the store does after an ignore, when the report is its own
    const stop = $beautyFile.listen(() => $dsAudit.set({ ...$dsAudit.get(), report: reportOf() }))
    await click(button('Not a problem'))
    stop()
    expect(document.activeElement.dataset.testid).toBe('beauty-finding')
    expect($beautyFile.get().ignored).not.toEqual({})
  })
})

describe('SRS-25 AC-15 (FR-6.5) a group of health findings', () => {
  const strays = () => ds({
    components: [...plainFive(), comp('y', 'Button / Ghost', { top: 'screen' }), comp('z', 'Button / Link', { top: 'screen' })],
    stored: '{"v":1,"home":{"pageId":"p1","boardId":"home"}}',
  })

  it('AC-15: "Show all" is there only when every main is on the open page, and H-1 has no Ask the agent', () => {
    const report = reportOf(READ, false, strays())
    report.fixFirst.forEach((f) => { if (f.rule === 'H-1') Object.assign(f.subject, { mainPageId: 'p1', mainPageName: 'Design system' }) })
    $beautyPage.set({ pageId: 'p2', name: 'Screens' })
    show({ report })
    const group = () => q('[data-testid="beauty-group"]')
    expect(group().textContent).toContain('2 components are out of place')
    expect(inside(group(), 'Show all 2')).toBeUndefined()
    expect(inside(group(), 'Ask the agent')).toBeUndefined()
    act(() => { $beautyPage.set({ pageId: 'p1', name: 'Design system' }) })
    expect(inside(group(), 'Show all 2')).toBeDefined()
  })
})

/** The plugin's own handlers on a fake Penpot, so that the report on screen is the store's. */
function plugin(around) {
  const fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  const lib = fake.penpot.library.local
  lib.tokens.addSet({ name: 'core', active: true }).addToken({ type: 'color', name: 'color.a', value: '{gone}' })
  const calls = []
  __setDsAuditTransport(async (type, payload) => {
    calls.push(payload)
    const reply = structuredClone(await dispatchClientQuery(type, payload))
    return around ? around(type, payload, reply) : reply
  })
  return calls
}

describe('SRS-25 repair: the report on screen', () => {
  it('AC-16: while a check runs the report stays, and the one button stays in place', () => {
    show({ report: reportOf() })
    const again = button('Check again')
    again.focus()
    show({ status: 'running', report: reportOf() })
    expect(document.activeElement).toBe(again)
    expect(again.textContent).toBe('Checking…')
    expect(again.getAttribute('aria-disabled')).toBe('true')
    expect(findingOf('Broken token')).toBeDefined()
    show({ report: reportOf() })
    expect(document.activeElement).toBe(again)
    expect(again.textContent).toBe('Check again')
  })

  it('AC-10: before the first page change, a main on another page than the open one has Show unavailable', () => {
    $beautyPage.set({ pageId: null, name: '' })
    act(() => { $dsHome.set({ ...$dsHome.get(), openPageId: 'p2' }) })
    const report = reportOf()
    report.findings.forEach((f) => { if (f.rule === 'H-1') Object.assign(f.subject, { mainPageId: 'p1', mainPageName: 'Design system' }) })
    show({ report })
    expect(inside(findingOf('Component out of place'), 'Show').getAttribute('aria-disabled')).toBe('true')
  })

  it('AC-10: what Show could not do is said in a status line of the report', async () => {
    __setBeautyTransport(async () => ({ success: false }))
    show({ report: reportOf() })
    await click(inside(findingOf('Component out of place'), 'Show'))
    expect(qa('[role="status"]').map((e) => e.textContent).join(' ')).toContain("Couldn't show")
  })

  it('AC-8: Stop ends the check', async () => {
    let release
    const calls = plugin(async (type, payload, reply) => {
      if (payload.fromPanel && reply.payload?.sets) await new Promise((r) => { release = r })
      return reply
    })
    let done
    await act(async () => { done = runAudit(); await new Promise((r) => setTimeout(r, 30)) })
    show({ ...$dsAudit.get(), progress: { done: 1, total: 2 } })
    await click(button('Stop'))
    await act(async () => { release(); await done })
    expect(calls.some((c) => c.part === 'places')).toBe(false)
    expect(text()).toContain('Partial. Not read in full')
  })

  it('AC-8: opening the view notices an edit that sent no signal', async () => {
    let revn = 1
    plugin((type, payload, reply) => {
      if (payload.only === 'revn') reply.payload.file.revn = revn
      return reply
    })
    await act(async () => { await runAudit() })
    act(() => root.unmount())
    revn = 2
    root = createRoot(container)
    await act(async () => { root.render(<DesignSystemView />); await new Promise((r) => setTimeout(r, 30)) })
    expect(text()).toContain('May be out of date')
  })

  it('AC-10 (FR-4.1): a library that is not connected is named', () => {
    const report = reportOf()
    show({ report: { ...report, libraries: { used: [], notConnected: ['Acme DS'] } } })
    expect(text()).toContain('Not checked: Acme DS (not connected).')
  })

  it('AC-10: Restore, pressed, brings the finding back', async () => {
    plugin()
    await act(async () => { await runAudit() })
    await click(inside(findingOf('Broken token'), 'Ignore'))
    await click(button('Not a problem'))
    expect(findingOf('Broken token')).toBeUndefined()
    await click(button('Ignored (1)'))
    container.setAttribute('role', 'dialog') // as in the panel
    await click(inside(findingOf('Broken token'), 'Restore'))
    expect($beautyFile.get().ignored).toEqual({})
    expect(inside(findingOf('Broken token'), 'Ignore')).toBeDefined()
    expect(document.activeElement).toBe(container.querySelector('[data-focus-home]'))
  })

  it('AC-10 (FR-4.7): with no conversation open, Ask the agent says that the request waits', async () => {
    show({ report: reportOf() })
    await click(inside(findingOf('Broken token'), 'Ask the agent'))
    expect(text()).toContain('Choose an agent first. The request will be in the message box.')
    expect($draftRequest.get().text).toContain('color.gone')
  })
})

describe('SRS-25 last repair', () => {
  it('AC-16: when Stop had the focus and the check ends, the focus goes to the main button', () => {
    show({ status: 'running', report: reportOf(), progress: { done: 1, total: 2 } })
    button('Stop').focus()
    show({ report: reportOf() })
    expect(document.activeElement).toBe(button('Check again'))
  })

  it('AC-10: what Show could not do goes with the next click', async () => {
    __setBeautyTransport(async () => ({ success: false }))
    show({ report: reportOf() })
    await click(inside(findingOf('Component out of place'), 'Show'))
    expect(text()).toContain("Couldn't show")
    await click(inside(findingOf('Broken token'), 'Ask the agent'))
    expect(text()).not.toContain("Couldn't show")
  })
})

describe('SRS-25 FR-5.13 a system in a file of screens', () => {
  const pages = [{ id: 'p1', name: 'Design system', boards: [{ id: 'home', name: 'COMPONENTS' }, { id: 'screen', name: 'Checkout' }] }]
  const only = [{ id: 'p1', name: 'Design system', boards: [{ id: 'home', name: 'COMPONENTS' }] }]
  const tops = [
    { id: 'home', name: 'COMPONENTS', type: 'board', pageId: 'p1', units: 5, other: 0, cut: false },
    { id: 'screen', name: 'Checkout', type: 'board', pageId: 'p1', units: 0, other: 3, cut: false },
  ]

  it('AC-14 (FR-5.13): a file with screens and a system shows the text, and rendering it sends no message', () => {
    const sent = []
    __setDsAuditTransport(async (type) => { sent.push(type); return { success: false } })
    __setDsHomeTransport(async (type) => { sent.push(type); return { success: false } })
    __setBeautyTransport(async (type) => { sent.push(type); return { success: false } })
    const report = reportOf(READ, false, ds({ components: plainFive(), pages, tops }))
    sent.length = 0
    show({ report })
    const place = qa('li').find((li) => /^Place:/.test(li.textContent))
    expect(place.textContent).toContain(MIXED)
    expect(place.querySelector('button')).toBeNull()
    expect(sent).toEqual([])
  })

  it('AC-14: a file with only a system shows no such text, and a part read says nothing', () => {
    show({ report: reportOf(READ, false, ds({ components: plainFive(), pages: only, tops: tops.slice(0, 1) })) })
    expect(text()).not.toContain('This file holds both screens')
    show({ report: reportOf({ ...READ, places: { done: 3, total: 9, layers: 9 } }, false, ds({ components: plainFive(), pages, tops })) })
    expect(text()).not.toContain('This file holds both screens')
  })

})

describe('SRS-25 FR-6.3 the buttons of the report', () => {
  const inFile = (...folders) => {
    const fake = createFakePenpot10()
    globalThis.penpot = fake.penpot
    const assets = folders.map((path, i) => Object.assign(fake.penpot.library.local.createColor(), { name: `C${i}`, path }))
    __setBeautyTransport(async (type, payload) => structuredClone(await dispatchClientQuery(type, payload)))
    const input = ds({ colours: assets.map((a) => colour(a.id, `${a.path} / ${a.name}`, `#00000${a.name.slice(1)}`)) })
    input.file = { id: fake.penpot.library.local.id }
    show({ report: reportOf(READ, false, input) })
    return assets
  }
  const byLabel = (name) => qa('button').find((b) => b.getAttribute('aria-label') === name)

  it('AC-10 (FR-6.3): nothing is written before the button of the preview, which names the other files', async () => {
    const assets = inFile(...Array(8).fill('Acme'), 'Misc')
    const odd = assets.at(-1)
    await click(byLabel('Move to Acme / Misc: Misc / C8'))
    expect(odd.path).toBe('Misc')
    const preview = q('[data-testid="fix-preview"]')
    expect(preview.textContent).toContain('Every file that uses this library gets the change.')
    expect(preview.textContent).toContain('Folder: Misc to Acme / Misc')
    await click(inside(preview, 'Move to Acme / Misc'))
    expect(odd.path).toBe('Acme / Misc')
    expect(q('[data-testid="health-fix-result"]').textContent).toMatch(/^Moved 1 asset\./)
  })

  it('FR-3.11: a group of findings has one button for all of them', async () => {
    const assets = inFile(...Array(16).fill('Acme'), 'Misc', 'Old')
    const group = q('[data-testid="beauty-group"]')
    expect(inside(group, 'Move all 2')).toBeDefined()
    await click(inside(group, 'Move all 2'))
    await click(inside(q('[data-testid="fix-preview"]'), 'Move all 2'))
    expect(assets.slice(-2).map((a) => a.path)).toEqual(['Acme / Misc', 'Acme / Old'])
  })
})

describe('SRS-25 FR-4.1 Check of a connected library', () => {
  it('only in the library-only state: one button per library, then the time and a report with no button on a finding', async () => {
    const colours = ['a', 'b'].map((id) => ({ id, name: 'Blue', path: 'Brand', color: '#2563eb', opacity: 1 }))
    const components = [1, 2, 3, 4, 5].map((n) => ({ id: `c${n}`, name: `C${n}`, path: 'Card' }))
    const fake = createFakePenpot10({ connected: [{ id: 'acme', name: 'Acme DS', colors: colours, components, typographies: [] }] })
    globalThis.penpot = fake.penpot
    __setDsAuditTransport(async (type, payload) => structuredClone(await dispatchClientQuery(type, payload)))
    await act(async () => { await runAudit() })
    await click(button('Check Acme DS'))
    expect(text()).toMatch(/Acme DS: checked at \d\d:\d\d\. Open that file to change it\./)
    const group = q('[data-testid="beauty-group"], [data-testid="beauty-finding"]')
    expect(group.textContent).toContain('Duplicate')
    for (const name of ['Ask the agent', 'Ignore', 'Show']) expect(inside(group, name)).toBeUndefined()
  })
})
