import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createFakePenpot } from '@/codeMode/testing/fakePenpotApi'
import { configureUndoSession, beginSession, endSession, abandonAll, openSessionCount } from '../undoSession'

let fake
function setup(penpotOverride) {
  fake = createFakePenpot()
  const penpot = penpotOverride ? penpotOverride(fake.penpot) : fake.penpot
  configureUndoSession({ refs: { setTimeout, clearTimeout }, getPenpot: () => penpot })
  return penpot
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  abandonAll()
  vi.useRealTimers()
})

describe('undo session (engine A)', () => {
  it('FR-5.1: begin/end happy path opens and closes exactly one block', () => {
    setup()
    expect(beginSession({ runId: 'r1', watchdogMs: 1000 })).toEqual({ undoGrouped: true })
    expect(fake.history.open).toBe(1)
    expect(endSession({ runId: 'r1' })).toEqual({ deleted: [], deleteFailures: [], undoGrouped: true })
    expect(fake.history).toMatchObject({ begun: 1, finished: 1, open: 0 })
    vi.advanceTimersByTime(5000)
    expect(fake.history.finished).toBe(1) // watchdog was cancelled
    expect(openSessionCount()).toBe(0)
  })

  it('FR-5.2: watchdog closes an orphaned block exactly once', () => {
    setup()
    beginSession({ runId: 'r1', watchdogMs: 1000 })
    vi.advanceTimersByTime(999)
    expect(fake.history.finished).toBe(0)
    vi.advanceTimersByTime(2)
    expect(fake.history).toMatchObject({ finished: 1, open: 0 })
    vi.advanceTimersByTime(10000)
    expect(fake.history.finished).toBe(1)
    // a late end for the expired run does not close again
    expect(endSession({ runId: 'r1' }).undoGrouped).toBe(false)
    expect(fake.history.finished).toBe(1)
  })

  it('FR-5.2: a second begin for another run closes the first', () => {
    setup()
    beginSession({ runId: 'a', watchdogMs: 1000 })
    beginSession({ runId: 'b', watchdogMs: 1000 })
    expect(fake.history).toMatchObject({ begun: 2, finished: 1, open: 1 })
    expect(openSessionCount()).toBe(1)
    vi.advanceTimersByTime(5000) // only b's watchdog fires; a's was cancelled
    expect(fake.history).toMatchObject({ finished: 2, open: 0 })
    expect(endSession({ runId: 'a' }).undoGrouped).toBe(false)
  })

  it('FR-5.1: end for an unknown run succeeds with undoGrouped false and finishes nothing', () => {
    setup()
    expect(endSession({ runId: 'ghost' })).toEqual({ deleted: [], deleteFailures: [], undoGrouped: false })
    expect(fake.history.finished).toBe(0)
  })

  it('FR-5.1: end called twice closes the block once', () => {
    setup()
    beginSession({ runId: 'r1' })
    expect(endSession({ runId: 'r1' }).undoGrouped).toBe(true)
    expect(endSession({ runId: 'r1' }).undoGrouped).toBe(false)
    expect(fake.history.finished).toBe(1)
  })

  it('FR-5.3: delete failures are reported, never thrown', () => {
    setup()
    const a = fake.penpot.createRectangle()
    const b = fake.penpot.createRectangle()
    beginSession({ runId: 'r1' })
    const out = endSession({ runId: 'r1', deleteShapeIds: [a.id, 'missing-ok', b.id] })
    expect(out.deleteFailures).toEqual([])
    expect(out.deleted).toEqual([b.id, 'missing-ok', a.id])

    let c
    const stubborn = setup((p) => {
      c = p.createRectangle()
      const page = p.currentPage
      return Object.create(p, {
        currentPage: {
          get: () => ({
            getShapeById: (id) => {
              if (id === 'boom') throw new Error('page exploded')
              const s = page.getShapeById(id)
              return s && id === c.id ? { ...s, remove() {} , id } : s
            },
          }),
        },
      })
    })
    expect(stubborn).toBeTruthy()
    const out2 = endSession({ runId: 'none', deleteShapeIds: [c.id, 'boom'] })
    expect(out2.deleted).toEqual([])
    expect(out2.deleteFailures.map((f) => f.id)).toEqual(['boom', c.id])
    expect(out2.deleteFailures[0].error).toBe('page exploded')
  })

  it('FR-5.3: rollback deletes newest first, after the block is closed', () => {
    setup()
    beginSession({ runId: 'r1' })
    const ids = [fake.penpot.createRectangle().id, fake.penpot.createRectangle().id, fake.penpot.createRectangle().id]
    fake.calls.length = 0
    const out = endSession({ runId: 'r1', deleteShapeIds: ids })
    expect(out.deleted).toEqual([...ids].reverse())
    const names = fake.calls.map((c) => (typeof c === 'string' ? c : c.name || c.method || c[0]))
    const finishAt = names.indexOf('history.undoBlockFinish')
    const firstRemove = names.indexOf('shape.remove')
    expect(finishAt).toBeGreaterThanOrEqual(0)
    expect(firstRemove).toBeGreaterThan(finishAt)
    expect(fake.shapes()).toHaveLength(0)
  })

  it('FR-5.2: a throwing undoBlockFinish still clears the session and is not retried', () => {
    setup((p) => Object.create(p, { history: { value: { undoBlockBegin: () => 1, undoBlockFinish: vi.fn(() => { throw new Error('x') }) } } }))
    beginSession({ runId: 'r1', watchdogMs: 100 })
    expect(endSession({ runId: 'r1' }).undoGrouped).toBe(false)
    vi.advanceTimersByTime(1000)
    expect(openSessionCount()).toBe(0)
  })
})
