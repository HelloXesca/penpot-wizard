// SRS-36 FR-3: the question after an interrupted move, in both places.
import { viewSetup, view, file, halfDone, copyMissing, render, q, button, click, press, flush, said, qa } from './moveViewKit'
import { readFileSync } from 'node:fs'
import { describe, it, expect, vi } from 'vitest'
import { act } from 'react'
import MoveNotice, { MoveBar } from '@/components/Chat/Footer/MoveNotice'
import { closeSettingsPanel, openSettingsPanel } from '@/stores/settingsPanelStore'
import { closeConversationHistoryPanel, openConversationHistoryPanel } from '@/stores/conversationHistoryPanelStore'
import { setRelocationBuilt } from '@/utils/relocationSwitch'
import { $isFileTreePanelOpen, closeFileTreePanel } from '@/stores/fileTreePanelStore'
import { $fileTreeView, setFileTreeView } from '@/stores/fileTreeStore'
import { $dsMove, checkLock, continueMove, makePlan } from '@/stores/dsMoveStore'
import { ClientQueryType as T } from '@/types/types'
import Footer from '@/components/Chat/Footer/Footer'

// sending a message brings the whole agent with it
vi.mock('@/stores/conversationActionsStore', () => ({ sendUserMessage: vi.fn(), goToNewConversation: vi.fn() }))

viewSetup()

const INTERRUPTED = 'A move was interrupted. 0 of 1 components were moved. Checkout has an extra copy of Button / A.'
const MISSING = 'A move was interrupted. 0 of 1 components were moved. Button / A in Checkout is missing from its screen.'
const check = async () => {
  await act(async () => { await checkLock() })
  await flush()
}
const read = (path) => readFileSync(path, 'utf8')
const GO_BACK = 'Go back to the version from before'

describe('MoveNotice', () => {
  it('SRS-36 FR-3.6: the question is in the panel before the home and any report', async () => {
    const s = file()
    halfDone(s)
    await render()
    await check()
    const all = document.body.textContent
    expect(all).toContain(INTERRUPTED)
    expect(all.indexOf(INTERRUPTED)).toBeLessThan(all.indexOf('Home:'))
    for (const name of ['Continue', 'Ignore', GO_BACK]) expect(button(name), name).toBeTruthy()
  })

  const paint = (s, id) => { s.f.record(s.kids(id)[0]).fills = [{ fillColor: '#ff0000' }] }

  it('SRS-36 FR-4.7: a copy that was edited is named, and only Ignore is offered', async () => {
    const s = file()
    paint(s, halfDone(s))
    await render()
    await check()
    expect(document.body.textContent).toContain('The copy of Button / A in Checkout was edited since the move stopped, so the plugin does not remove it.')
    expect(['Continue', GO_BACK, 'Go back', 'Ignore'].filter((name) => button(name))).toEqual(['Ignore'])
  })

  it('SRS-36 FR-3.4: an edit made between the question and the last click: the version is not restored', async () => {
    const s = file()
    const copy = halfDone(s)
    await render()
    await check()
    await click(button(GO_BACK))
    await click(button(GO_BACK))
    paint(s, copy)
    await click(button(GO_BACK))
    await flush()
    expect(view.calls.map((c) => c.type)).not.toContain(T.RESTORE_VERSION)
    expect(s.kids(s.screenId)).toContain(copy)
  })

  it('SRS-36: an open move of an older version is said once, and its lock goes', async () => {
    const s = file()
    halfDone(s)
    const lock = s.f.penpot.currentFile
    lock.setSharedPluginData('penpot-ai-wizard', 'ds.move', lock.getSharedPluginData('penpot-ai-wizard', 'ds.move').replace('"v":5', '"v":4'))
    await render()
    await check()
    expect($dsMove.get().notice).toEqual({ kind: 'kept', text: 'A move was interrupted by an older version of the plugin. Check your screens.' })
    expect(lock.getSharedPluginData('penpot-ai-wizard', 'ds.move')).toBe('')
  })

  it('SRS-36 FR-3.1: the same message stands above the message box, and the plugin looks for a lock when it opens', async () => {
    const s = file()
    halfDone(s)
    await render(<MoveNotice next={() => null} />)
    await check()
    expect(said('status')).toContain(INTERRUPTED)
    expect(read('src/components/Chat/Footer/Footer.jsx')).toMatch(/relocationBuilt\(\) && <MoveNotice next=\{messageBox\} \/>\}\s*<div className=\{styles.inputContainer\}>/)
    expect(read('src/main.jsx')).toMatch(/^checkLock\(\);/m)
  })

  it('SRS-36 FR-3.6: with something missing it says what stays missing, at Ignore', async () => {
    const s = file()
    copyMissing(s)
    await render()
    await check()
    expect(document.body.textContent).toContain(MISSING)
    const described = document.getElementById(button('Ignore').getAttribute('aria-describedby'))
    expect(described.textContent).toBe('Ignore changes nothing: Button / A stays missing in Checkout. Its original is in COMPONENTS.')
    expect(button('Continue').getAttribute('aria-describedby')).toBeNull()
  })

  it('SRS-36 NFR-3: with both places on screen one status region says it, without buttons; no focus is taken', async () => {
    const s = file()
    halfDone(s)
    const box = document.body.appendChild(document.createElement('textarea'))
    box.focus()
    await render(<><MoveNotice next={() => box} /><MoveNotice inPanel next={() => box} /></>)
    await check()
    expect(document.activeElement).toBe(box)
    expect(qa('[role="status"]').filter((n) => n.textContent.includes('interrupted'))).toHaveLength(1)
    expect(qa('[role="status"] button')).toEqual([])
    expect(qa('button').map((b) => b.textContent)).toEqual(['Continue', 'Ignore', GO_BACK, 'Close', 'Continue', 'Ignore', GO_BACK, 'Close'])
    box.remove()
  })

  it('SRS-36 FR-3.4: Go back asks first, and Escape puts the focus back', async () => {
    const s = file()
    halfDone(s)
    await render()
    await check()
    await click(button(GO_BACK))
    expect(document.body.textContent).toContain('This also removes every change made since then, by anyone.')
    expect(document.activeElement).toBe(button('Cancel'))
    await press(document.activeElement, 'Escape')
    await flush()
    expect(view.calls.map((c) => c.type)).not.toContain(T.RESTORE_VERSION)
    expect(document.activeElement).toBe(button(GO_BACK))
    await click(button(GO_BACK))
    const twice = () => act(async () => { button(GO_BACK).dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 })) })
    await twice()
    expect(document.body.textContent).toContain('by anyone.')
    await click(button(GO_BACK))
    await twice()
    // D-2: asked once more, for what the plugin cannot see
    expect(document.body.textContent).toContain("The plugin can't see text or colour changes on these screens, or changes elsewhere in the file, since the move stopped. Those changes are removed too.")
    expect(document.activeElement).toBe(button('Cancel'))
    expect(view.calls.map((c) => c.type)).not.toContain(T.RESTORE_VERSION)
    await click(button(GO_BACK))
    expect(view.calls.map((c) => c.type)).toContain(T.RESTORE_VERSION)
  })

  it('SRS-36 FR-3.1: closing the notice keeps the lock, and the focus goes on', async () => {
    const s = file()
    halfDone(s)
    const box = document.body.appendChild(document.createElement('textarea'))
    await render(<MoveNotice next={() => box} />)
    await check()
    await click(button('Close'))
    expect(document.body.textContent).not.toContain(INTERRUPTED)
    expect(document.activeElement).toBe(box)
    expect(s.record()).not.toBeNull()
    await check()
    expect(said('status')).toContain(INTERRUPTED)
    box.remove()
  })

  it('SRS-36 FR-2.4: someone else is moving, with no button but Close', async () => {
    const s = file()
    halfDone(s, 'them')
    await render()
    await check()
    expect(document.body.textContent).toContain('Someone else is moving components in this file. Wait until they finish.')
    expect(button('Continue')).toBeUndefined()
    expect(button('Ignore')).toBeUndefined()
  })

  it('SRS-36 FR-3.2: a Continue that is refused keeps the answers and says why', async () => {
    const s = file()
    halfDone(s)
    await render()
    await check()
    view.hook = async (type, _payload, reply) => {
      if (type === T.MOVE_BEGIN) Object.assign(reply, { success: false, payload: { reason: 'version' } })
    }
    await click(button('Continue'))
    await flush()
    expect(document.body.textContent).toContain('The version could not be saved, so nothing was moved.')
    expect(button('Continue')).toBeTruthy()
    expect($dsMove.get().notice.kind).toBe('interrupted')
    await act(async () => { await makePlan() })
    expect($dsMove.get().plan?.quiet ?? true).toBe(true)
  })

  it('SRS-36 FR-3.2: Continue shows no dialog and moves the unit', async () => {
    const s = file()
    halfDone(s)
    await render()
    await check()
    let shown = false
    view.hook = async () => { shown ||= !!q('[role="dialog"][aria-modal]') }
    await click(button('Continue'))
    await flush()
    expect(shown).toBe(false)
    expect(s.shape(s.units[0]).parent.id).toBe(s.home)
    expect(s.record()).toBeNull()
  })

  it('SRS-36 FR-3.2: Continue above the message box opens the Diagnosis panel on Design system', async () => {
    const s = file()
    halfDone(s)
    await render(<MoveNotice next={() => null} />)
    setFileTreeView('layers')
    closeFileTreePanel()
    await check()
    await click(button('Continue'))
    await flush()
    expect($isFileTreePanelOpen.get()).toBe(true)
    expect($fileTreeView.get()).toBe('system')
    expect(s.shape(s.units[0]).parent.id).toBe(s.home)
  })

  it('AC-13 (FR-5.15): with the panel closed, a failure and a kept copy are said above the message box', async () => {
    const s = file()
    halfDone(s)
    await render(<MoveNotice next={() => null} />)
    await check()
    view.hook = async (type, _payload, reply) => {
      if (type === T.MOVE_UNIT) reply.payload = { fixed: [], failed: [s.units[0]] }
    }
    await act(async () => { await continueMove() })
    await flush()
    expect(said('alert')).toContain('Stopped at Button / A.')
    await click(qa('button').find((b) => b.closest('[role="alert"]')))
    expect(said('alert')).toBe('')
    for (const [kind, text] of [['kept', 'one'], ['unchecked', 'two'], ['restored', 'four'], ['rollback', 'three']]) {
      await act(async () => { $dsMove.set({ ...$dsMove.get(), notice: { kind, text } }) })
      expect(said('status')).toContain(text)
    }
    expect(button('Close')).toBeUndefined()
  })

  it('AC-14: with the panel closed, a choice of the home that was not saved is said above the message box', async () => {
    file()
    await render(<MoveNotice next={() => null} />)
    const run = { reason: 'home', moved: 0, total: 2, left: {}, created: { name: 'COMPONENTS', pageName: 'Screens' } }
    await act(async () => { $dsMove.set({ ...$dsMove.get(), state: 'paused', run }) })
    expect(said('alert')).toContain('Stopped: the choice of the home was not saved. Board COMPONENTS on page Screens was created. 0 of 2 moved.')
    await act(async () => { $dsMove.set({ ...$dsMove.get(), run: { ...run, reason: 'page' } }) })
    expect(said('alert')).not.toContain('Stopped')
  })

  it('SRS-36 FR-3.1: with no conversation the start page says it, with its answers', async () => {
    const s = file()
    halfDone(s)
    await render(<Footer />)
    await check()
    expect(said('status')).toContain(INTERRUPTED)
    expect(qa('button').map((b) => b.textContent)).toEqual(['Continue', 'Ignore', GO_BACK, 'Close'])
  })

  it.each([
    ['Settings', openSettingsPanel, closeSettingsPanel],
    ['the history', openConversationHistoryPanel, closeConversationHistoryPanel],
  ])('SRS-36 FR-3.1, NFR-3: with %s over the page the question is on its bar, once', async (_name, open, close) => {
    const s = file()
    halfDone(s)
    open()
    await render(<><Footer /><MoveBar /></>)
    await check()
    expect(document.body.textContent.split('A move was interrupted.')).toHaveLength(3) // the text and its spoken copy
    expect(qa('[role="status"]').filter((n) => n.textContent.includes('interrupted'))).toHaveLength(1)
    expect(qa('button').map((b) => b.textContent)).toEqual(['Continue', 'Ignore', GO_BACK, 'Close'])
    await act(async () => { close() })
  })

  it('SRS-36: switched off, neither the start page nor a panel shows anything of it', async () => {
    const s = file()
    halfDone(s)
    setRelocationBuilt(false)
    await render(<><Footer /><MoveBar /></>)
    await check()
    setRelocationBuilt(true)
    expect(document.body.textContent).toBe('')
    expect(qa('[role]')).toEqual([])
    expect(read('src/components/Chat/Chat.jsx').match(/bar=\{<MoveBar \/>\}/g)).toHaveLength(2)
    for (const panel of ['SettingsPanel/SettingsPanel', 'ConversationHistoryPanel/ConversationHistoryPanel']) {
      expect(read(`src/components/${panel}.jsx`)).toMatch(/^ +\{bar\}$/m)
    }
  })

  it('SRS-36 FR-3: after a Continue that failed there is one Continue and one way back', async () => {
    const s = file()
    halfDone(s)
    // the repair does not help: Penpot keeps the copy
    s.f.control.ignore = (name) => name === 'remove'
    await render()
    await check()
    await click(button('Continue'))
    await flush()
    expect(view.calls.map((c) => c.type)).toContain(T.MOVE_MEND)
    expect(document.body.textContent).toContain('Stopped. 0 of 1 moved.')
    const names = qa('button').map((b) => b.textContent)
    expect(names).toContain('Ignore')
    // it is not offered again, and nothing else claims to be safe
    expect(names.filter((n) => n === 'Continue')).toEqual([])
    expect(names.filter((n) => /version from before|^Go back/.test(n))).toEqual([])
    expect(document.body.textContent).toContain('Continue could not finish Button / A in Checkout.')
  })

  it('SRS-36 FR-3.4, NFR-3: a screen that moved: Go back and Ignore, each with its line; the focus leaves Continue', async () => {
    const s = file()
    halfDone(s)
    await render()
    await check()
    button('Continue').focus()
    s.shape(s.screenId).parentX += 500
    await click(button('Continue'))
    await flush()
    expect([button('Continue'), button(GO_BACK)]).toEqual([undefined, undefined])
    expect(document.activeElement).toBe(button('Go back'))
    const line = (name) => document.getElementById(button(name).getAttribute('aria-describedby')).textContent
    expect(line('Go back')).toBe('Go back puts Button / A back into Checkout and removes its copy. Nothing else changes.')
    expect(line('Ignore')).toContain('Ignore changes nothing')
    await click(button('Go back'))
    await flush()
    expect(s.record()).toBeNull()
    expect(s.kids(s.screenId).filter((id) => !s.units.includes(id))).toEqual([])
  })

  it('AC-13: the view says those itself, so the message box stays quiet while it is on screen', async () => {
    file()
    await render()
    await act(async () => { $dsMove.set({ ...$dsMove.get(), notice: { kind: 'kept', text: 'kept copy' } }) })
    expect(document.body.textContent.split('kept copy')).toHaveLength(2)
  })
})
