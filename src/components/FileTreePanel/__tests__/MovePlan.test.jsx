// SRS-25 FR-4.7, FR-5.1, FR-5.2, FR-5.4, NFR-2: Plan the move and the plan as a dialog.
import { viewSetup, view, file, render, q, qa, button, click, press, dialog, flush } from './moveViewKit'
import { describe, it, expect } from 'vitest'
import { act } from 'react'
import BeautyFinding from '@/components/Chat/Footer/BeautyFinding'
import FindingGroup from '@/components/Chat/Footer/FindingGroup'
import { $dsMove, makePlan } from '@/stores/dsMoveStore'
import { $isFileTreePanelOpen } from '@/stores/fileTreePanelStore'
import { $fileTreeView, setFileTreeView } from '@/stores/fileTreeStore'
import { planTheMove } from '../planTheMove'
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
    expect(button('Move 0 components').disabled).toBe(true)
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
})
