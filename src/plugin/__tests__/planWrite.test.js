// SRS-34 FR-9.5, FR-9.6: PLAN_WRITE and PLAN_SETTLE.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'
import { dispatchClientQuery } from '../dispatch'
import { beginTurn, resetTurnState } from '../api10/turnState'
import { handleTurnChanges, resetTouched } from '../api10/touched'
import { configurePlanWrite } from '../planWrite'
import { abandonAll, beginSession, configureUndoSession, endSession, hasSession, openSessionCount } from '../script/undoSession'
import { ClientQueryType as T } from '../../types/types'

let fake
let timers
beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  timers = []
  configureUndoSession({ refs: { setTimeout: (fn, ms) => timers.push({ fn, ms }) - 1, clearTimeout: () => {} }, getPenpot: () => fake.penpot })
  configurePlanWrite({ begin: beginSession, end: endSession, busy: openSessionCount, open: hasSession })
  resetTurnState()
  resetTouched()
})
afterEach(() => { abandonAll(); delete globalThis.penpot })

const shape = (extra = {}, make = 'createRectangle') => {
  const s = fake.penpot[make]()
  Object.assign(fake.record(s.id), { x: 10, y: 20, width: 100, height: 40, borderRadius: 0, fills: [{ fillColor: '#FF0000', fillOpacity: 0.5 }], ...extra })
  return s
}
const read = (s, ...keys) => Object.fromEntries(keys.map((k) => [k, s[k]]))
const box = (s) => ({ id: s.id, x: s.x, y: s.y, width: s.width, height: s.height })
const rec = (s) => fake.record(s.id)
/** A move as the panel sends it: seen from the parent (or from the board, for a child of a group). */
const moveX = (s, x, key = 'parentX') => [{ id: s.id, [key]: x }, { ...box(s), [key]: s[key] }]
/** pairs of [write, expect]; `near` entries are expectations without a write */
const message = (pairs, near = [], over = {}) => ({
  runId: 'r1', pageId: fake.penpot.currentPage.id, shapeIds: pairs.map(([w]) => w.id), writes: pairs.map(([w]) => w),
  expects: [...pairs.map(([, e]) => e), ...near], fromPanel: true, ...over,
})
const write = async (m) => (await dispatchClientQuery(T.PLAN_WRITE, m)).payload
const settle = async (keep, runId = 'r1') => (await dispatchClientQuery(T.PLAN_SETTLE, { runId, keep, fromPanel: true })).payload
const setters = () => fake.calls.filter((c) => c.startsWith('set:') || c === 'shape.resize').length

describe('SRS-34 AC-21 the write of a plan', () => {
  it('SRS-34 AC-21: a plan is one undo block, closed at the end', async () => {
    for (const keep of [true, false]) {
      const a = shape()
      const before = { ...fake.history }
      expect((await write(message([moveX(a, 40)]))).status).toBe('written')
      expect(fake.history.open).toBe(1)
      expect((await settle(keep)).status).toBe(keep ? 'kept' : 'back')
      expect(fake.history).toMatchObject({ open: 0, begun: before.begun + 1, finished: before.finished + 1 })
      expect(a.x).toBe(keep ? 40 : 10)
    }
  })

  it('SRS-34 AC-21: every key is written, and a fill keeps the other fills and its opacity', async () => {
    const a = shape({ fills: [{ fillColor: '#FF0000', fillOpacity: 0.5 }, { fillColor: '#000000', fillOpacity: 1 }] })
    const t = shape({ fontSize: '14', fontWeight: '400', growType: 'auto-width' }, 'createBoard')
    const b = shape({ flex: { rowGap: 4, columnGap: 0, topPadding: 2, rightPadding: 2, bottomPadding: 2, leftPadding: 2 } }, 'createBoard')
    const r = await write(message([
      [{ id: a.id, width: 120, height: 50, fill: '#00ff00', borderRadius: 8 }, { ...box(a), fill: '#ff0000', borderRadius: 0 }],
      [{ id: t.id, width: 130, height: 40, fontSize: '16', fontWeight: '700', growType: 'fixed' }, { ...box(t), fontSize: '14', fontWeight: '400', growType: 'auto-width' }],
      [{ id: b.id, rowGap: 8, topPadding: 16 }, { ...box(b), rowGap: 4, topPadding: 2 }],
    ]))
    expect(r.status).toBe('written')
    expect(r.changedShapeIds).toEqual([a.id, t.id, b.id])
    expect(a.width).toBe(120)
    expect(a.fills).toEqual([{ fillColor: '#00ff00', fillOpacity: 0.5 }, { fillColor: '#000000', fillOpacity: 1 }])
    expect(read(t, 'fontSize', 'fontWeight', 'growType')).toEqual({ fontSize: '16', fontWeight: '700', growType: 'fixed' })
    expect(rec(b).flex).toMatchObject({ rowGap: 8, topPadding: 16 })
    await settle(false)
    expect(read(t, 'width', 'fontSize', 'fontWeight', 'growType')).toEqual({ width: 100, fontSize: '14', fontWeight: '400', growType: 'auto-width' })
    expect(rec(b).flex).toMatchObject({ rowGap: 4, topPadding: 2 })
    expect(read(a, 'width', 'height', 'borderRadius')).toEqual({ width: 100, height: 40, borderRadius: 0 })
  })

  it('SRS-34 AC-21: a shape that changed since the reading: nothing is written, and it is named', async () => {
    const a = shape()
    const b = shape()
    const parent = shape({}, 'createBoard')
    const m = message([moveX(a, 40), moveX(b, 40)], [box(parent)])
    rec(b).x = 11
    rec(parent).width = 90
    const before = setters()
    expect(await write(m)).toMatchObject({ status: 'refused', changed: [b.id, parent.id], locked: [] })
    b.remove()
    expect((await write(m)).changed).toContain(b.id)
    expect(setters()).toBe(before)
    expect(fake.history.begun).toBe(0)
  })

  it('SRS-34 AC-21: a locked, hidden, component, token or library-styled shape: nothing is written, and it is named', async () => {
    const free = shape()
    const cases = [{ blocked: true }, { hidden: true }, { componentId: 'c' }, { tokens: { fill: 'a' } }, { fills: [{ fillColor: '#FF0000', fillColorRefId: 'col' }] }]
    for (const extra of cases) {
      const s = shape(extra)
      const w = extra.fills ? [{ id: s.id, fill: '#000000' }, { ...box(s), fill: '#ff0000' }] : moveX(s, 40)
      const before = setters()
      expect(await write(message([moveX(free, 40), w])), JSON.stringify(extra)).toMatchObject({ status: 'refused', locked: [s.id], changed: [] })
      expect(setters()).toBe(before)
    }
  })

  it.each(['this file', 'a connected library'])('SRS-34 FR-9.3, AC-19: a text with the values of a text style of %s keeps its size and weight', async (where) => {
    const { library } = fake.penpot
    let style = library.local.createTypography()
    style.fontSize = '18'
    const t = shape({}, 'createText')
    style.applyToText(t)
    if (where === 'a connected library') {
      // the style is only there: the open file has none
      const values = Object.fromEntries(['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'textTransform'].map((k) => [k, style[k]]))
      Object.defineProperty(library, 'local', { value: { id: library.local.id, typographies: [] }, configurable: true })
      Object.defineProperty(library, 'connected', { value: [{ id: 'other', typographies: [values] }], configurable: true })
    }
    expect(t.typographyRefId).toBeUndefined()
    const free = shape({}, 'createText')
    const before = setters()
    for (const key of [{ fontSize: '20' }, { fontWeight: '700' }]) {
      const old = Object.fromEntries(Object.keys(key).map((k) => [k, t[k]]))
      expect(await write(message([moveX(free, 40), [{ id: t.id, ...key }, { ...box(t), ...old }]]))).toMatchObject({ status: 'refused', locked: [t.id], changed: [] })
    }
    expect(setters()).toBe(before)
  })

  it.each(['fontStyle', 'textTransform', 'fontFamily', 'letterSpacing', 'every property'])('SRS-34 FR-9.3: a text with "mixed" for %s cannot be told apart, so it is left alone', async (name) => {
    const style = fake.penpot.library.local.createTypography()
    const t = shape({}, 'createText')
    style.applyToText(t)
    const mixed = name === 'every property' ? ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'textTransform'] : [name]
    Object.assign(fake.record(t.id), Object.fromEntries(mixed.map((k) => [k, 'mixed'])))
    const before = setters()
    const old = { fontSize: t.fontSize }
    expect(await write(message([[{ id: t.id, fontSize: '20' }, { ...box(t), ...old }]]))).toMatchObject({ status: 'refused', locked: [t.id] })
    expect(setters()).toBe(before)
  })

  it('SRS-34 AC-21: put back writes the old values in the same block and waits for the layout', async () => {
    const a = shape()
    let waits = 0
    fake.penpot.waitForLayoutUpdate = async () => { waits += 1; expect(fake.history.open).toBe(1) }
    await write(message([moveX(a, 40)]))
    expect((await settle(false)).status).toBe('back')
    expect(a.x).toBe(10)
    expect(waits).toBe(2)
    expect(fake.history).toMatchObject({ begun: 1, finished: 1 })
  })

  it('SRS-34 AC-21: a shape the user changed after the write: nothing is put back', async () => {
    for (const change of [(r) => { r.x = 200 }, (r) => { r.fills = [{ fillColor: '#123456' }] }, (r) => { r.removed = true }]) {
      const a = shape()
      const b = shape()
      await write(message([moveX(a, 40), [{ id: b.id, fill: '#00ff00' }, { ...box(b), fill: '#ff0000' }]]))
      change(rec(b))
      const before = setters()
      expect((await settle(false)).status).toBe('user')
      expect(setters()).toBe(before)
      expect(a.x).toBe(40)
      expect(fake.history.open).toBe(0)
    }
  })

  it('SRS-34 AC-21: a change the user makes while the layout is awaited is not overwritten', async () => {
    for (const change of [(r) => { r.x = 200 }, (r) => { r.fills = [{ fillColor: '#123456' }] }]) {
      const a = shape()
      fake.penpot.waitForLayoutUpdate = async () => change(rec(a))
      await write(message([[{ id: a.id, parentX: 40, fill: '#00ff00' }, { ...box(a), parentX: 10, fill: '#ff0000' }]]))
      fake.penpot.waitForLayoutUpdate = async () => {}
      expect((await settle(false)).status).toBe('user')
    }
  })

  it('SRS-34 AC-21: another page open at settle: nothing is put back, the block is closed', async () => {
    const a = shape()
    await write(message([moveX(a, 40)]))
    const other = fake.penpot.createPage()
    await fake.penpot.openPage(other)
    expect((await settle(false)).status).toBe('user')
    expect(fake.history.open).toBe(0)
    expect(fake.record(a.id).x).toBe(40)
  })

  it('SRS-34 AC-21: a write that fails puts back what was written', async () => {
    const a = shape()
    const b = shape()
    Object.defineProperty(rec(b), 'x', { get: () => 10, set: () => { throw new Error('no') }, enumerable: true, configurable: true })
    expect((await write(message([moveX(a, 40), moveX(b, 40)]))).status).toBe('failed')
    expect(a.x).toBe(10)
    expect(fake.history).toMatchObject({ begun: 1, finished: 1, open: 0 })
    // a write that Penpot ignores is a failure too
    const c = shape({ fontSize: '14' })
    Object.defineProperty(rec(c), 'fontSize', { get: () => '14', set: () => {}, enumerable: true })
    expect((await write(message([moveX(a, 40), [{ id: c.id, fontSize: '16' }, { ...box(c), fontSize: '14' }]]))).status).toBe('failed')
    expect(a.x).toBe(10)
    expect(fake.history.open).toBe(0)
  })

  it('SRS-34 AC-21: refused while a script\'s undo session or another plan is open', async () => {
    const a = shape()
    beginSession({ runId: 'script' })
    expect((await write(message([moveX(a, 40)]))).status).toBe('busy')
    endSession({ runId: 'script' })
    await write(message([moveX(a, 40)]))
    expect((await write(message([moveX(a, 50)], [], { runId: 'r2' }))).status).toBe('busy')
    expect(a.x).toBe(40)
    expect((await settle(false, 'r2')).status).toBe('gone')
    expect((await settle(false)).status).toBe('back')
  })

  it('SRS-34 AC-21: without a settle the watchdog closes the block once', async () => {
    const a = shape()
    await write(message([moveX(a, 40)]))
    const watchdog = timers.find((t) => t.ms === 8000)
    watchdog.fn()
    watchdog.fn()
    expect(fake.history).toMatchObject({ begun: 1, finished: 1, open: 0 })
    expect((await settle(false)).status).toBe('gone')
    expect(a.x).toBe(40)
    expect((await write(message([moveX(a, 50)], [], { runId: 'r2' }))).status).toBe('written')
  })

  it('SRS-34 AC-21: the block is still open while the layout is awaited', async () => {
    const a = shape()
    const seen = []
    fake.penpot.waitForLayoutUpdate = async () => { seen.push(fake.history.open) }
    await write(message([moveX(a, 40)]))
    expect(seen).toEqual([1])
  })

  it('SRS-34 FR-9.5: the page guard refuses another page', async () => {
    const a = shape()
    const m = message([moveX(a, 40)])
    const other = fake.penpot.createPage()
    await fake.penpot.openPage(other)
    const r = await dispatchClientQuery(T.PLAN_WRITE, m)
    expect(r.success).toBe(false)
    expect(r.payload.pageGuard).toBe(true)
    expect(fake.record(a.id).x).toBe(10)
  })

  it('SRS-15 AC-24: a plan from the panel is not in the turn\'s changes, one from an agent is', async () => {
    for (const fromPanel of [true, false]) {
      beginTurn({ turnId: `t${fromPanel}`, label: '' })
      const a = shape()
      await write(message([moveX(a, 40)], [], { fromPanel }))
      await settle(true)
      expect(handleTurnChanges().payload.changedIds.includes(a.id)).toBe(!fromPanel)
    }
  })

  const inBoard = (boardExtra = {}, make = 'createBoard') => {
    const holder = shape({ x: 100, y: 100, width: 300, height: 300, ...boardExtra }, make)
    const s = shape({ x: 110, y: 120 })
    holder.appendChild(s)
    return [holder, s]
  }

  it('SRS-34 AC-21: a written shape that the layout moves does not look like a change of the user', async () => {
    const [b, a] = inBoard({ flex: {} })
    fake.penpot.waitForLayoutUpdate = async () => { rec(a).x += 8 }
    await write(message([moveX(a, 40)]))
    fake.penpot.waitForLayoutUpdate = async () => {}
    expect((await settle(false)).status).toBe('back')
    expect(a.x - b.x).toBe(10)
  })

  it('SRS-34 AC-21: a text whose box the layout changes after the wait is still put back', async () => {
    const t = shape({ fontSize: '14', height: 20 }, 'createText')
    fake.penpot.waitForLayoutUpdate = async () => { rec(t).height = 24 }
    await write(message([[{ id: t.id, fontSize: '16' }, { ...box(t), fontSize: '14' }]]))
    fake.penpot.waitForLayoutUpdate = async () => {}
    expect((await settle(false)).status).toBe('back')
    expect(t.fontSize).toBe('14')
  })

  it('SRS-34 AC-21: a board that moved after the write does not stop the put back of its child', async () => {
    const [b, a] = inBoard()
    await write(message([moveX(a, 40)]))
    rec(b).x += 50
    rec(a).x += 50
    expect((await settle(false)).status).toBe('back')
    expect(a.parentX).toBe(10)
  })

  it('SRS-34 AC-21: a child of a group is written and put back as seen from the board', async () => {
    const [b] = inBoard()
    const g = shape({ x: 120, y: 120 }, 'createBoard')
    rec(g).type = 'group'
    b.appendChild(g)
    const a = shape({ x: 130, y: 120 })
    g.appendChild(a)
    await write(message([moveX(a, 40, 'boardX')]))
    rec(g).x = 90 // a group follows its children
    expect((await settle(false)).status).toBe('back')
    expect(a.boardX).toBe(30)
  })

  it('SRS-34 AC-21: a failed write waits for the layout before the undo block ends', async () => {
    const a = shape({ fontSize: '14' })
    Object.defineProperty(rec(a), 'fontSize', { get: () => '14', set: () => {}, enumerable: true })
    const open = []
    fake.penpot.waitForLayoutUpdate = async () => { open.push(fake.history.open) }
    expect((await write(message([[{ id: a.id, fontSize: '16' }, { ...box(a), fontSize: '14' }]]))).status).toBe('failed')
    expect(open).toEqual([1])
    expect(fake.history.open).toBe(0)
  })

  it('SRS-34 AC-21: a shape in a locked or hidden parent is not written', async () => {
    for (const extra of [{ blocked: true }, { hidden: true }]) {
      const [, inner] = inBoard(extra)
      expect(await write(message([moveX(inner, 40)]))).toMatchObject({ status: 'refused', locked: [inner.id] })
    }
  })

  it('SRS-34 AC-21: a shape whose four corners differ keeps them', async () => {
    const a = shape({ borderRadiusTopLeft: 8, borderRadiusTopRight: 8, borderRadiusBottomRight: 0, borderRadiusBottomLeft: 0 })
    const r = await write(message([[{ id: a.id, borderRadius: 4 }, { ...box(a), borderRadius: 0 }]]))
    expect(r).toMatchObject({ status: 'refused', locked: [a.id] })
  })

  it('SRS-34 AC-21: a resize that would end a fill or fit-content size is refused', async () => {
    const cases = [{ layoutChild: { horizontalSizing: 'fill' } }, { layoutChild: { verticalSizing: 'auto' } }, { flex: { horizontalSizing: 'auto' } }]
    for (const extra of cases) {
      const a = shape(extra, 'createBoard')
      const r = await write(message([[{ id: a.id, width: 130, height: 40 }, box(a)]]))
      expect(r, JSON.stringify(extra)).toMatchObject({ status: 'refused', locked: [a.id] })
    }
  })

  it('SRS-34 AC-21: a weight read as bold is the 700 of the reading', async () => {
    const t = shape({ fontWeight: 'bold' }, 'createText')
    expect((await write(message([[{ id: t.id, fontWeight: '400' }, { ...box(t), fontWeight: '700' }]]))).status).toBe('written')
  })
})

describe('SRS-34 AC-21 what happens during the wait', () => {
  it('SRS-34 AC-21: a shape the user deletes during the wait: nothing is put back, their move stays', async () => {
    const a = shape()
    const b = shape()
    fake.penpot.waitForLayoutUpdate = async () => { rec(b).removed = true; rec(a).x = 200 }
    expect((await write(message([moveX(a, 40), moveX(b, 40)]))).status).toBe('written')
    fake.penpot.waitForLayoutUpdate = async () => {}
    expect((await settle(false)).status).toBe('user')
    expect(a.x).toBe(200)
    expect(fake.history.open).toBe(0)
  })

  it('SRS-34 AC-21: another page opened during the wait: the answer says written, and settle says user', async () => {
    const a = shape()
    const page = fake.penpot.currentPage.id
    const other = fake.penpot.createPage()
    fake.penpot.waitForLayoutUpdate = async () => { await fake.penpot.openPage(other) }
    expect((await write(message([moveX(a, 40)]))).status).toBe('written')
    fake.penpot.waitForLayoutUpdate = async () => {}
    expect(fake.penpot.currentPage.id).not.toBe(page)
    expect((await settle(false)).status).toBe('user')
    expect(fake.record(a.id).x).toBe(40)
    expect(fake.history.open).toBe(0)
  })
})
