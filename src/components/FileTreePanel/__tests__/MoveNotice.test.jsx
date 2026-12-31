// SRS-25 FR-5.16: the message of an interrupted move, in both places.
import { viewSetup, view, file, halfDone, render, q, button, click, flush, said, qa } from './moveViewKit'
import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { act } from 'react'
import MoveNotice from '@/components/Chat/Footer/MoveNotice'
import { $isFileTreePanelOpen, closeFileTreePanel } from '@/stores/fileTreePanelStore'
import { $fileTreeView, setFileTreeView } from '@/stores/fileTreeStore'
import { $dsMove, checkRecord, finishMove, makePlan } from '@/stores/dsMoveStore'
import { ClientQueryType as T } from '@/types/types'

viewSetup()

const INTERRUPTED = 'A move was interrupted. Checkout has an extra copy of Button / A.'
const check = async () => {
  await act(async () => { await checkRecord() })
  await flush()
}
const read = (path) => readFileSync(path, 'utf8')

describe('MoveNotice', () => {
  it('AC-13: the interrupted notice is in the panel before the home and any report', async () => {
    const s = file()
    halfDone(s)
    await render()
    await check()
    const all = document.body.textContent
    expect(all).toContain(INTERRUPTED)
    expect(all.indexOf(INTERRUPTED)).toBeLessThan(all.indexOf('Home:'))
    expect(button('Finish the move')).toBeTruthy()
    expect(button('Remove the copy')).toBeTruthy()
  })

  it('AC-13: the same message stands above the message box, and the plugin looks for a record when it opens', async () => {
    const s = file()
    halfDone(s)
    await render(<MoveNotice next={() => null} />)
    await check()
    expect(said('status')).toContain(INTERRUPTED)
    expect(read('src/components/Chat/Footer/Footer.jsx')).toMatch(/relocationBuilt\(\) && <MoveNotice next=\{messageBox\} \/>\}\s*<div className=\{styles.inputContainer\}>/)
    expect(read('src/main.jsx')).toMatch(/^checkRecord\(\);/m)
  })

  it('AC-13: closing the notice keeps the record, and the focus goes on', async () => {
    const s = file()
    halfDone(s)
    const box = document.body.appendChild(document.createElement('textarea'))
    await render(<MoveNotice next={() => box} />)
    await check()
    await click(button('Close'))
    expect(document.body.textContent).not.toContain(INTERRUPTED)
    expect(document.activeElement).toBe(box)
    expect(s.record()).not.toBeNull()
    box.remove()
  })

  it('AC-13 (FR-5.15): someone else is moving, with no button but Close', async () => {
    const s = file()
    halfDone(s, 'them')
    await render()
    await check()
    expect(document.body.textContent).toContain('Someone else is moving components in this file. Wait until they finish.')
    expect(button('Finish the move')).toBeUndefined()
  })

  it('AC-13 (FR-5.2, FR-5.16): Finish the move on a unit that is left alone gives its reason', async () => {
    const s = file()
    halfDone(s)
    s.f.record(s.units[0]).blocked = true
    await render()
    await check()
    await click(button('Finish the move'))
    await flush()
    expect(document.body.textContent).toContain("The move can't be finished. It is locked.")
    expect(button('Remove the copy')).toBeTruthy()
    expect(q('[role="dialog"][aria-modal]')).toBeNull()
    expect(view.calls.map((c) => c.type)).not.toContain(T.MOVE_BEGIN)
  })

  it('AC-13 (FR-5.8): a finish that is refused keeps both buttons and says why', async () => {
    const s = file()
    halfDone(s)
    await render()
    await check()
    view.hook = async (type, _payload, reply) => {
      if (type === T.MOVE_BEGIN) Object.assign(reply, { success: false, payload: { reason: 'version' } })
    }
    await click(button('Finish the move'))
    await flush()
    expect(document.body.textContent).toContain('The version could not be saved, so nothing was moved.')
    expect(button('Finish the move')).toBeTruthy()
    expect($dsMove.get().notice.kind).toBe('interrupted')
    await act(async () => { await makePlan() })
    expect($dsMove.get().plan?.quiet ?? true).toBe(true)
  })

  it('AC-13: Finish the move shows no dialog and moves the unit', async () => {
    const s = file()
    halfDone(s)
    await render()
    await check()
    let shown = false
    view.hook = async () => { shown ||= !!q('[role="dialog"][aria-modal]') }
    await click(button('Finish the move'))
    await flush()
    expect(shown).toBe(false)
    expect(s.shape(s.units[0]).parent.id).toBe(s.home)
    expect(s.record()).toBeNull()
  })

  it('AC-13 (FR-5.16): Finish the move above the message box opens the Diagnosis panel on Design system', async () => {
    const s = file()
    halfDone(s)
    await render(<MoveNotice next={() => null} />)
    setFileTreeView('layers')
    closeFileTreePanel()
    await check()
    await click(button('Finish the move'))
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
    await act(async () => { await finishMove() })
    await flush()
    expect(said('alert')).toContain('Stopped at Button / A.')
    await click(qa('button').find((b) => b.closest('[role="alert"]')))
    expect(said('alert')).toBe('')
    for (const [kind, text] of [['kept', 'one'], ['unchecked', 'two'], ['rollback', 'three']]) {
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

  it('AC-13: the view says those itself, so the message box stays quiet while it is on screen', async () => {
    file()
    await render()
    await act(async () => { $dsMove.set({ ...$dsMove.get(), notice: { kind: 'kept', text: 'kept copy' } }) })
    expect(document.body.textContent.split('kept copy')).toHaveLength(2)
  })
})
