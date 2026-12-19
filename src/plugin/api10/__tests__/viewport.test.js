import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../testing/fakePenpot10'
import { runGated } from '../gate'
import { resetTurnState, beginTurn, getTurnState } from '../turnState'
import { viewportHandlers } from '../viewport'
import { API10_QUERY_TYPES as Q } from '../queryTypes'
import { toolsViewport } from '@/assets/tools/toolsViewport'

let fake
const call = (type, payload) => runGated(type, payload, viewportHandlers[type].run, viewportHandlers[type].gate)
beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
})
afterEach(() => { delete globalThis.penpot })

describe('focus, viewport, users (FR-11)', () => {
  it('focus-shapes opens the shapes\' page (a page read), selects and zooms', async () => {
    beginTurn({})
    const p2 = fake.pages()[1].id
    const id = fake.shapeOn(p2, 'rect')
    const r = await call(Q.FOCUS_SHAPES, { shapeIds: [id] })
    expect(r.success).toBe(true)
    expect(fake.activePageId()).toBe(p2)
    expect(r.payload.openedPage.id).toBe(p2)
    expect(getTurnState().observedPageId).toBe(p2)
    expect(fake.penpot.selection.map((s) => s.id)).toEqual([id])
    expect(fake.calls).toContain('viewport.zoomIntoView')
  })

  it('focus-shapes refuses shapes on two pages and unknown ids', async () => {
    const a = fake.shapeOn(fake.pages()[0].id)
    const b = fake.shapeOn(fake.pages()[1].id)
    expect((await call(Q.FOCUS_SHAPES, { shapeIds: [a, b] })).message).toMatch(/different pages/)
    expect((await call(Q.FOCUS_SHAPES, { shapeIds: ['nope'] })).message).toMatch(/not found: nope/)
  })

  it('focus-shapes on the open page is not a page read', async () => {
    beginTurn({})
    const p1 = fake.pages()[0].id
    fake.setActivePage(fake.pages()[1].id)
    fake.setActivePage(p1)
    const a = fake.shapeOn(p1)
    const r = await call(Q.FOCUS_SHAPES, { shapeIds: [a], zoom: false })
    expect(r.payload.openedPage).toBeUndefined()
  })

  it('set-viewport zooms, fits and resets', async () => {
    expect((await call(Q.SET_VIEWPORT, { zoom: 2 })).payload.zoom).toBe(2)
    await call(Q.SET_VIEWPORT, { fit: 'all' })
    expect(fake.calls).toContain('viewport.zoomToFitAll')
    expect((await call(Q.SET_VIEWPORT, { fit: 'reset' })).payload.zoom).toBe(1)
    expect((await call(Q.SET_VIEWPORT, {})).success).toBe(false)
  })

  it('get-active-users returns names and colours only (NFR-5)', async () => {
    const r = await call(Q.GET_ACTIVE_USERS, {})
    expect(r.payload.users).toEqual([{ name: 'Me', color: '#FF0000' }, { name: 'Other', color: '#00FF00' }])
    expect(JSON.stringify(r)).not.toMatch(/session|avatar|user-me/)
  })

  it('tool descriptions are short', () => {
    for (const t of toolsViewport) expect(t.description.length, t.id).toBeLessThan(600)
  })
})
