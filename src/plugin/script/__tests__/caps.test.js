import { describe, it, expect, afterEach } from 'vitest'
import { probeCaps, getCaps, resetCapsForTest } from '../caps'
import { hardenRealm } from '../hardening'

const FN = 'Func' + 'tion'

describe('probeCaps', () => {
  afterEach(() => {
    resetCapsForTest()
    delete globalThis.Compartment
  })

  it('reports function evaluator and penpot features', () => {
    const p = {
      history: { undoBlockBegin() {} },
      waitForSave() {},
      waitForLayoutUpdate() {},
      flags: { naturalChildOrdering: false },
      version: '2.20.1',
    }
    const c = probeCaps(p)
    expect(c.evaluator).toBe('function')
    expect(c.undoBlock).toBe(true)
    expect(c.waitForSave).toBe(true)
    expect(c.waitForLayoutUpdate).toBe(true)
    expect(c.flags).toEqual({ naturalChildOrdering: false })
    expect(c.penpotVersion).toBe('2.20.1')
    expect(c.compartmentAvailable).toBe(false)
  })

  it('handles a bare penpot object and missing features', () => {
    const c = probeCaps({})
    expect(c.undoBlock).toBe(false)
    expect(c.waitForSave).toBe(false)
    expect(c.waitForLayoutUpdate).toBe(false)
    expect(c.flags).toEqual({})
    expect(c.penpotVersion).toBeNull()
    expect(probeCaps(undefined).undoBlock).toBe(false)
  })

  it('records compartment availability without changing the evaluator', () => {
    globalThis.Compartment = function () {}
    const c = probeCaps({})
    expect(c.compartmentAvailable).toBe(true)
    expect(c.evaluator).toBe('function')
  })

  it('reports none when the evaluator is blocked', () => {
    const orig = globalThis[FN]
    const real = Object.getOwnPropertyDescriptor(globalThis, FN)
    Object.defineProperty(globalThis, FN, { value: undefined, configurable: true, writable: true })
    try {
      expect(probeCaps({}).evaluator).toBe('none')
    } finally {
      Object.defineProperty(globalThis, FN, real)
      expect(globalThis[FN]).toBe(orig)
    }
  })

  it('reports none when the evaluator throws', () => {
    const real = Object.getOwnPropertyDescriptor(globalThis, FN)
    Object.defineProperty(globalThis, FN, {
      value: () => { throw new Error('blocked') },
      configurable: true,
      writable: true,
    })
    try {
      expect(probeCaps({}).evaluator).toBe('none')
    } finally {
      Object.defineProperty(globalThis, FN, real)
    }
  })

  it('tracks fetchRemoved and caches getCaps', () => {
    const saved = Object.getOwnPropertyDescriptor(globalThis, 'fetch')
    globalThis.fetch = () => {}
    expect(probeCaps({}).fetchRemoved).toBe(false)
    delete globalThis.fetch
    expect(probeCaps({}).fetchRemoved).toBe(true)
    if (saved) Object.defineProperty(globalThis, 'fetch', saved)
    const a = getCaps()
    expect(getCaps()).toBe(a)
  })

  it('probes the evaluator through private refs once the globals are gone', () => {
    const real = Object.getOwnPropertyDescriptor(globalThis, FN)
    const ctor = globalThis[FN]
    Object.defineProperty(globalThis, FN, { value: undefined, configurable: true, writable: true })
    try {
      expect(probeCaps({}).evaluator).toBe('none')
      const c = probeCaps({}, { Function: ctor, Compartment: function () {} })
      expect(c.evaluator).toBe('function')
      expect(c.compartmentAvailable).toBe(true)
    } finally {
      Object.defineProperty(globalThis, FN, real)
    }
  })
})

describe('hardenRealm', () => {
  it('returns the private refs object it was given, or captures new ones from the target', () => {
    const refs = { setTimeout() {}, clearTimeout() {}, now() {} }
    const target = { setTimeout() {}, clearTimeout() {} }
    expect(hardenRealm(refs, { target })).toBe(refs)
    const target2 = { setTimeout() {}, clearTimeout() {}, [FN]: function () {} }
    const r = hardenRealm(undefined, { target: target2 })
    expect(Object.keys(r).sort()).toEqual([FN, 'clearTimeout', 'now', 'setTimeout'])
    expect(typeof r.setTimeout).toBe('function')
    expect('setTimeout' in target2).toBe(false)
  })
})
