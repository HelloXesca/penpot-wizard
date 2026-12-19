// SRS-15 AC-24 (FR-21.2, S-7): the guarded penpot tells onWrite about every raw write of a script.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createGuard } from '../guard'
import { createGuardedPenpot, createLedger } from '../guardedPenpot'
import { createFakePenpot10 } from '../../api10/testing/fakePenpot10'
import { noteScriptWrite, handleTurnChanges, beginTouched, resetTouched } from '../../api10/touched'

let fake
let calls
let penpot
const make = (onWrite) => createGuardedPenpot(fake.penpot, { guard: createGuard(), ledger: createLedger(), onWrite })
const rect = () => {
  const s = fake.penpot.createRectangle()
  fake.penpot.currentPage.root.appendChild(s)
  return s
}

beforeEach(() => {
  fake = createFakePenpot10()
  calls = []
  penpot = make((info) => calls.push({ ...info, ownerId: info.owner?.id ?? null }))
})
afterEach(() => resetTouched())

describe('SRS-15 AC-24 onWrite', () => {
  it('reports a property set on a shape, with the real shape as owner', () => {
    const s = rect()
    const p = penpot.currentPage.getShapeById(s.id)
    p.name = 'new'
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ ownerId: s.id, key: 'name', args: null })
  })

  it('reports a write on a nested object (fills) to the shape that owns it', () => {
    const s = rect()
    s.fills = [{ fillColor: '#ffffff', fillOpacity: 1 }]
    const p = penpot.currentPage.getShapeById(s.id)
    p.fills[0].fillColor = '#000000'
    expect(calls.map((c) => c.ownerId)).toEqual([s.id])
    expect(calls[0].key).toBe('fillColor')
  })

  it('reports a text range write to its shape (owner through .shape)', () => {
    const s = rect()
    const range = { shape: s, fontSize: '12' }
    const real = { ...fake.penpot, getRange: () => range }
    const g = createGuardedPenpot(real, { guard: createGuard(), ledger: createLedger(), onWrite: (i) => calls.push({ ...i, ownerId: i.owner?.id ?? null }) })
    g.getRange(0, 1).fontSize = '20'
    expect(calls).toHaveLength(1)
    expect(calls[0].ownerId).toBe(s.id)
  })

  it('reports a method call with the owner and the real arguments (appendChild)', () => {
    const board = fake.penpot.createBoard()
    const child = fake.penpot.createRectangle()
    const pb = penpot.currentPage.getShapeById(board.id)
    pb.appendChild(penpot.currentPage.getShapeById(child.id))
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ ownerId: board.id, key: 'appendChild' })
    expect(calls[0].args[0].id).toBe(child.id) // the real shape, not the wrapper
  })

  it('reports remove() before the shape is gone (the parent is still readable)', () => {
    const s = rect()
    let parentSeen = null
    const p = make((info) => { parentSeen = info.owner.parent?.id })
    p.currentPage.getShapeById(s.id).remove()
    expect(parentSeen).toBe(fake.penpot.currentPage.root.id)
    expect(fake.penpot.currentPage.getShapeById(s.id)).toBeFalsy()
  })

  it('reports penpot.ungroup(group) with the group as argument and no owner', () => {
    const a = rect()
    const b = rect()
    const g = fake.penpot.group([a, b])
    penpot.ungroup(penpot.currentPage.getShapeById(g.id))
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ ownerId: null, key: 'ungroup', path: 'penpot' })
    expect(calls[0].args[0].id).toBe(g.id)
  })

  it('reports a write on the library with no owner and its path', () => {
    penpot.library.local.createColor()
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ ownerId: null, key: 'createColor', path: 'penpot.library.local' })
  })

  it('does not report reads: get*, find*, is*, has*, to*, generate*, export, and plain property reads', () => {
    const s = rect()
    const p = penpot.currentPage.getShapeById(s.id)
    p.name
    p.fills
    penpot.currentPage.findShapes()
    penpot.currentPage.root.children
    p.isComponentInstance?.()
    penpot.generateStyle?.([p])
    expect(calls).toEqual([])
  })

  it('does not report pure reads that take shapes: shapesColors, center, anything under penpot.utils', () => {
    const a = rect()
    const real = { ...fake.penpot, shapesColors: () => [], center: () => ({ x: 0, y: 0 }), utils: { geometry: { center: () => ({ x: 1, y: 1 }) } } }
    const g = createGuardedPenpot(real, { guard: createGuard(), ledger: createLedger(), onWrite: (i) => calls.push(i) })
    const sh = g.currentPage.getShapeById(a.id)
    g.shapesColors([sh])
    g.utils.geometry.center([sh])
    sh.center?.()
    expect(calls).toEqual([])
  })

  it('does not report clone() (the source is not changed)', () => {
    const s = rect()
    penpot.currentPage.getShapeById(s.id).clone()
    expect(calls).toEqual([])
  })

  it('a throwing hook does not break the script', () => {
    const s = rect()
    const p = make(() => { throw new Error('boom') })
    const sh = p.currentPage.getShapeById(s.id)
    expect(() => { sh.name = 'ok' }).not.toThrow()
    expect(fake.penpot.currentPage.getShapeById(s.id).name).toBe('ok')
  })

  it('works without a hook', () => {
    const s = rect()
    const p = createGuardedPenpot(fake.penpot, { guard: createGuard(), ledger: createLedger() })
    expect(() => { p.currentPage.getShapeById(s.id).name = 'x' }).not.toThrow()
  })
})

describe('SRS-15 AC-24 onWrite into the tracker', () => {
  it('a raw script that moves a shape and ungroups another records ids, parents and no global flag', () => {
    const a = rect()
    const b = rect()
    const c = rect()
    const g = fake.penpot.group([b, c])
    beginTouched({ turnId: 1 })
    const p = make(noteScriptWrite)
    p.currentPage.getShapeById(a.id).x = 40
    p.ungroup(p.currentPage.getShapeById(g.id))
    const ch = handleTurnChanges().payload
    expect(ch.changedIds).toEqual(expect.arrayContaining([a.id, g.id, b.id, c.id]))
    expect(ch.parentIds).toContain(fake.penpot.currentPage.root.id)
    expect(ch.global).toBe(false)
  })

  it('a library write sets global', () => {
    beginTouched({ turnId: 1 })
    make(noteScriptWrite).library.local.createColor()
    expect(handleTurnChanges().payload).toMatchObject({ global: true, reasons: ['script:library'] })
  })
})
