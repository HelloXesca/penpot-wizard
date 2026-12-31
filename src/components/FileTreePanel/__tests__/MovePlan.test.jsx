// SRS-25 FR-4.7, FR-5.1, FR-5.2, FR-5.4, NFR-2: Plan the move and the plan as a dialog.
import { readFileSync } from 'node:fs'
import { viewSetup, view, file, render, q, qa, button, click, press, dialog, flush } from './moveViewKit'
import { describe, it, expect } from 'vitest'
import { act } from 'react'
import BeautyFinding from '@/components/Chat/Footer/BeautyFinding'
import FindingGroup from '@/components/Chat/Footer/FindingGroup'
import { $dsMove, makePlan } from '@/stores/dsMoveStore'
import { $dsHome } from '@/stores/dsHomeStore'
import { __setBeautyTransport } from '@/stores/beautyLintStore'
import { PluginMessageType } from '@/types/types'
import { $isFileTreePanelOpen } from '@/stores/fileTreePanelStore'
import { $fileTreeView, setFileTreeView } from '@/stores/fileTreeStore'
import { planTheMove } from '../planTheMove'
import { setRelocationBuilt } from '@/utils/relocationSwitch'
import { ClientQueryType as T } from '@/types/types'

viewSetup()

const plan = async () => {
  await act(async () => { await makePlan() })
  await flush()
}
const boxes = () => qa('[role="dialog"] input[type="checkbox"]')
const opened = async (names) => {
  const s = file(names)
  await render()
  await plan()
  return s
}

describe('MovePlan', () => {
  it('AC-13 (FR-5.15): the plan has the title, the buttons and the sentence of each unit', async () => {
    await opened()
    expect(q('[role="dialog"][aria-modal] h3').textContent).toBe('Move 3 components to COMPONENTS on page Design system')
    expect(button('Move 3 components')).toBeTruthy()
    expect(button('Choose another place')).toBeTruthy()
    expect(button('Cancel')).toBeTruthy()
    expect(dialog().textContent).toContain('A copy stays in Checkout, so the screen looks the same.')
    expect(dialog().textContent).toContain("Other files may use these components. The plugin can't see them.")
  })

  it('AC-11: the dialog lists the units of FR-5.2 with their reason', async () => {
    const s = file()
    s.f.record(s.units[1]).blocked = true
    await render()
    await plan()
    expect(dialog().textContent).toContain('Left alone')
    expect(dialog().textContent).toContain('Button / B: It is locked.')
    expect(boxes()).toHaveLength(2)
  })

  it('AC-11: Move is unavailable until every page is read, and with no unit on', async () => {
    file()
    await render()
    let atRead
    view.hook = async (type, payload) => { if (type === T.READ_DS && payload.part === 'copies') atRead ??= !!dialog() }
    await plan()
    expect(atRead).toBe(false)
    for (const box of boxes()) await click(box)
    expect(button('Move 0 components').getAttribute('aria-disabled')).toBe('true')
  })

  it('AC-16 (NFR-2): the heading has the focus, Escape cancels, the focus returns to the button that opened it', async () => {
    file()
    await render()
    const opener = document.body.appendChild(document.createElement('button'))
    opener.focus()
    await act(async () => planTheMove(opener))
    await flush()
    expect(document.activeElement).toBe(q('[role="dialog"][aria-modal] h3'))
    await press(document.activeElement, 'Escape')
    expect(dialog()).toBeNull()
    expect(document.activeElement).toBe(opener)
    opener.remove()
  })

  it('AC-16: the focus stays in the dialog, and every unit is a checkbox that can be switched off', async () => {
    await opened()
    const last = button('Cancel')
    last.focus()
    await press(last, 'Tab')
    expect(document.activeElement).toBe(boxes()[0])
    await press(boxes()[0], 'Tab', { shiftKey: true })
    expect(document.activeElement).toBe(last)
    // Space on a checkbox is its click
    await click(boxes()[0])
    expect(boxes()[0].checked).toBe(false)
    expect(button('Move 2 components')).toBeTruthy()
    expect(boxes()[1].getAttribute('aria-describedby')).toBeTruthy()
  })

  it('AC-13 (FR-5.1): Choose another place closes the plan and opens the list of places', async () => {
    await opened()
    await click(button('Choose another place'))
    expect(dialog()).toBeNull()
    expect(document.body.textContent).toContain('Choose the home')
  })

  it('AC-13 (FR-5.4): the button approves and runs', async () => {
    const s = await opened()
    await click(button('Move 3 components'))
    await flush()
    expect(dialog()).toBeNull()
    expect(s.units.every((id) => s.shape(id).parent.id === s.home)).toBe(true)
  })

  const finding = (key) => ({ key, rule: 'H-1', variant: 'W-1', level: 'warning', area: 'place', name: 'Component out of place', message: `${key} is loose.`, subject: { assetType: 'component', assetId: key, assetName: key }, fix: { text: 'Plan the move puts it in the home.' } })

  it.each([
    ['alone', <ul key="a"><BeautyFinding finding={finding('h1')} /></ul>],
    ['as a group', <ul key="g"><FindingGroup group={{ id: 'g', findings: [finding('h1'), finding('h2')] }} /></ul>],
  ])('AC-10 (FR-4.7): H-1 has the button Plan the move, %s', async (_name, node) => {
    file()
    await render(node)
    setFileTreeView('layers')
    await click(button('Plan the move'))
    await flush()
    expect($isFileTreePanelOpen.get()).toBe(true)
    expect($fileTreeView.get()).toBe('system')
    expect($dsMove.get().state).toBe('planned')
  })

  it('AC-11: while relocation is switched off no finding has the button, and the view has no plan', async () => {
    setRelocationBuilt(false)
    file()
    await render(<><ul><BeautyFinding finding={finding('h1')} /></ul><ul><FindingGroup group={{ id: 'g', findings: [finding('h2'), finding('h3')] }} /></ul></>)
    expect(button('Plan the move')).toBeUndefined()
    await render()
    await plan()
    expect(dialog()).toBeNull()
    expect(view.calls.some((c) => c.type === T.MOVE_BEGIN || c.payload?.part === 'record')).toBe(false)
    setRelocationBuilt(true)
  })

  it('AC-16 (NFR-2): while the version is saved the dialog says so and keeps the focus, and Plan the move leaves the run alone', async () => {
    file()
    await render()
    await plan()
    let release
    view.hook = async (type) => { if (type === T.MOVE_BEGIN) await new Promise((r) => { release = r }) }
    const move = button('Move 3 components')
    await click(move)
    expect(dialog().querySelector('[role="status"]').textContent).toBe('Saving a version…')
    expect(move.getAttribute('aria-disabled')).toBe('true')
    expect(document.activeElement).toBe(move)
    await act(async () => { makePlan() })
    await act(async () => { release() })
    await flush()
    expect($dsMove.get().state).toBe('done')
    expect(document.body.textContent).toContain('3 components moved')
  })

  it('AC-11: a plan with only left-alone units has its own title', async () => {
    const s = file(['Button / A'])
    s.f.record(s.units[0]).blocked = true
    await render()
    await plan()
    expect(dialog().querySelector('h3').textContent).toBe('Nothing can be moved')
  })

  it('AC-16 (NFR-2): the dialog starts under the header of the panel, which stays usable', () => {
    expect(readFileSync('src/components/FileTreePanel/MovePlan.module.css', 'utf8')).toMatch(/\.dialog \{[^}]*top: var\(--header-height\);/)
  })
})

describe("MovePlan: what the plugin can't move (FR-5.11)", () => {
  /** One main in a screen of the home's page, `far` of them on a second page. */
  const twoPages = async (far = ['Card / A', 'Card / B']) => {
    const s = file(['Button / A'])
    const screen = s.board('Second', {}, s.p2.id)
    s.f.penpot.currentFile.pages[1].name = 'Screens'
    const mains = far.map((n) => s.main(screen, n))
    await render()
    await plan()
    return { ...s, far: mains }
  }
  const part = () => q('[role="dialog"] section')
  const shows = () => [...part().querySelectorAll('button')].filter((b) => b.textContent === 'Show')

  it('AC-14: the part lists each unit with Show, and Show is unavailable with its reason for a main on another page', async () => {
    const shown = []
    __setBeautyTransport(async (type, payload) => { shown.push({ type, payload }); return { success: true } })
    const s = await twoPages()
    expect(part().querySelector('h4').textContent).toBe("The plugin can't move these")
    expect(shows()).toHaveLength(2)
    expect(shows()[0].getAttribute('aria-disabled')).toBe('true')
    expect(part().textContent).toContain('Open page Screens to show this.')
    await click(shows()[0])
    expect(shown).toEqual([])
    await act(async () => {
      window.dispatchEvent(new MessageEvent('message', { data: { type: PluginMessageType.PAGE_CHANGE, payload: { pageId: s.p2.id } } }))
    })
    await flush()
    expect($dsHome.get().openPageId).toBe(s.p2.id)
    await click(shows()[0])
    expect(shown.map((c) => c.payload.shapeIds)).toEqual([[s.far[0]]])
    __setBeautyTransport()
  })

  it('AC-14: both ways out are buttons with their page and their count', async () => {
    await twoPages()
    expect(button('Use page Screens as the home')).toBeTruthy()
    expect(button('Use a new COMPONENTS board on page Screens')).toBeTruthy()
    expect(part().textContent).toContain('2 of 3 components are on this page. 1 would be outside the home.')
    expect(dialog().textContent).not.toContain('Left alone')
    expect(button('Use page Screens as the home').getAttribute('aria-describedby')).toBeTruthy()
  })

  it('AC-14: the steps by hand are an ordered list', async () => {
    await twoPages()
    const steps = [...part().querySelectorAll('ol li')].map((li) => li.textContent)
    expect(steps).toHaveLength(4)
    expect(steps[0]).toBe('Open page Screens and select the component (Show selects it).')
    expect(part().textContent).toContain('Or move one by hand')
    const text = part().textContent
    expect(text).toContain("If you don't paste, the component is lost. To get it back, undo the cut.")
    // the warning is read before the step that cuts
    expect(text.indexOf('Paste right after cutting.')).toBeLessThan(text.indexOf('Cut it:'))
  })

  it('AC-14: from 11 units on the list is behind "List the 11 components"', async () => {
    await twoPages(Array.from({ length: 11 }, (_, i) => `Item / ${i}`))
    expect(shows()).toHaveLength(0)
    await click(button('List the 11 components'))
    expect(shows()).toHaveLength(11)
  })

  it('AC-14: "Use page Screens as the home" closes the plan and the home line says it', async () => {
    const s = await twoPages()
    await click(button('Use page Screens as the home'))
    await flush()
    expect(dialog()).toBeNull()
    expect(document.body.textContent).toContain('Home: page Screens (your choice)')
    expect(s.units.concat(s.far).map((id) => s.shape(id).parent.id)).not.toContain(s.home)
  })

  it('AC-14: the way with a board to be made opens its plan in the dialog', async () => {
    await twoPages()
    await click(button('Use a new COMPONENTS board on page Screens'))
    await flush()
    expect(dialog().textContent).toContain('Will be created: board COMPONENTS on page Screens.')
    expect(button('Move 2 components')).toBeTruthy()
    expect(button('Use page Screens as the home')).toBeUndefined()
    expect(dialog().textContent).toContain('Approving makes board COMPONENTS on page Screens the home.')
    expect(dialog().textContent).not.toContain('(your choice)')
    expect(dialog().querySelector('ol')).toBeNull()
  })

  it('AC-14: a plan with only units that can\'t move has no Move button', async () => {
    const s = file([])
    const screen = s.board('Second', {}, s.p2.id)
    s.main(screen, 'Card / A')
    await render()
    await plan()
    expect(dialog().querySelector('h3').textContent).toBe('No component can be moved by the plugin yet')
    expect(qa('[role="dialog"] button').map((b) => b.textContent).filter((t) => /^Move /.test(t))).toEqual([])
  })

  it('AC-16 (NFR-2): the part is reached with the keyboard, in reading order after the units', async () => {
    await twoPages()
    const all = [...dialog().querySelectorAll('input, button')].map((e) => (e.type === 'checkbox' ? 'unit' : e.textContent))
    expect(all).toEqual(['unit', 'Show', 'Show', 'Use page Screens as the home', 'Use a new COMPONENTS board on page Screens', 'Move 1 component', 'Choose another place', 'Cancel'])
    expect([...dialog().querySelectorAll('button:disabled')]).toEqual([])
  })

  it('AC-16: at 320 px the buttons wrap', () => {
    expect(readFileSync('src/components/FileTreePanel/MovePlan.module.css', 'utf8')).toMatch(/\.way button \{[^}]*white-space: normal;/)
  })
})
