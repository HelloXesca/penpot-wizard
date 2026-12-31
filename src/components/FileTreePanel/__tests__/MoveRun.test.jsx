// SRS-25 FR-5.7 to FR-5.10, FR-5.15, NFR-2: where a run stands, in the Diagnosis panel.
import { viewSetup, view, file, render, q, button, click, press, said, flush } from './moveViewKit'
import { describe, it, expect } from 'vitest'
import { act } from 'react'
import { makePlan, approve, startRun, stopRun } from '@/stores/dsMoveStore'
import { ClientQueryType as T } from '@/types/types'

viewSetup()

const plan = async () => {
  await act(async () => { await makePlan() })
  await flush()
}
const run = async () => {
  await act(async () => { approve(); await startRun() })
  await flush()
}
const moved = async (change = () => {}) => {
  const s = file()
  await render()
  await plan()
  change(s)
  await run()
  return s
}

describe('MoveRun', () => {
  it('AC-13 (FR-5.15), AC-16: progress is said politely, with Stop, which has the focus', async () => {
    file()
    await render()
    await plan()
    let release
    view.hook = async (type) => { if (type === T.MOVE_UNIT) await new Promise((r) => { release ??= r }) }
    await click(button('Move 3 components'))
    expect(said('status')).toContain('Moving 1 of 3: Button / A')
    expect(document.activeElement).toBe(button('Stop'))
    await act(async () => { stopRun(); release() })
    await flush()
    await flush()
    expect(said('status')).toContain('Stopped. 1 of 3 moved.')
    expect(button('Continue')).toBeTruthy()
    expect(document.activeElement.textContent).toContain('Stopped. 1 of 3 moved.')
  })

  it('AC-13 (FR-5.15): a whole run says it is done, with no Continue', async () => {
    await moved()
    expect(said('status')).toContain('3 components moved. All copies in this file are still linked. A version from before the move is saved.')
    expect(button('Continue')).toBeUndefined()
  })

  it('AC-13 (FR-5.15): partly done names every reason and offers Continue', async () => {
    const s = file(['Button / A', 'Button / B', 'Chip / C', 'Chip / D'])
    s.f.record(s.units[3]).blocked = true
    await render()
    await plan()
    s.f.record(s.units[1]).width = 300
    await run()
    expect(said('status')).toMatch(/2 of 4 moved\. 1 changed since the plan and was skipped: .+\. 1 is locked and was left in place\./)
    await click(button('Continue'))
    expect(q('[role="dialog"][aria-modal]')).toBeTruthy()
  })

  it('AC-13 (FR-5.15), AC-16: a failure is an alert', async () => {
    await moved((s) => { s.f.control.ignore = (name, id) => name === 'appendChild' && id === s.units[0] && s.shape(id).parent.id === s.screenId })
    expect(said('alert')).toContain('Stopped at Button / A. Penpot did not apply the move, so it is back where it was. 0 of 3 moved.')
  })

  it('AC-13 (FR-5.15): nothing to do says so', async () => {
    file([])
    await render()
    await plan()
    expect(said('status')).toContain('Everything is already in place.')
    expect(q('[role="dialog"][aria-modal]')).toBeNull()
  })

  it('AC-13 (FR-5.1): a page that cannot be read is an alert with Try again', async () => {
    const s = file()
    const bad = s.board('Old', {}, s.p2.id)
    Object.defineProperty(s.f.record(bad), 'interactions', { get() { throw new Error('gone') } })
    await render()
    await plan()
    expect(said('alert')).toContain('Could not read page Page 2, so nothing can be moved yet.')
    expect(button('Try again')).toBeTruthy()
  })

  it('AC-13 (FR-5.9): Restore shows the question first', async () => {
    await moved()
    await click(button('Restore the version from before the move'))
    expect(document.body.textContent).toContain('This also removes every change made since then, by anyone.')
    expect(document.activeElement).toBe(button('Cancel'))
    await press(document.activeElement, 'Escape')
    await flush()
    expect(view.calls.map((c) => c.type)).not.toContain(T.RESTORE_VERSION)
    expect(document.activeElement).toBe(button('Restore the version from before the move'))
    await click(button('Restore the version from before the move'))
    await click(button('Restore the version from before the move'))
    expect(view.calls.map((c) => c.type)).toContain(T.RESTORE_VERSION)
  })
})
