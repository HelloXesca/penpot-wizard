// @covers SRS-21 AC-12 (FR-8.1 to FR-8.6, D-16). Mirrors specs/quint/srs21_thumbnails.qnt.
import { describe, it, expect } from 'vitest'
import {
  MAX_BATCH, createThumbState, nextRequest, onReply, refresh, isCurrent, statusOf,
  thumbSlotKind, thumbScale, previewSize,
} from '../thumbnailQueue'

const makeRng = (seed0) => {
  let seed = seed0
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  return { rnd, int: (n) => Math.floor(rnd() * n) }
}

const ids = (n) => Array.from({ length: n }, (_, i) => `r${i + 1}`)
const all = () => true
const args = (o = {}) => ({ visibleIds: ids(10), isEligible: all, ...o })

describe('SRS-21 AC-12 thumbnail queue', () => {
  it('SRS-21 AC-12 inv_gate: ineligible ids are never requested; no view or toggle argument', () => {
    const s = createThumbState()
    const r = nextRequest(s, args({ isEligible: (id) => id === 'r2' }))
    expect(r.request.ids).toEqual(['r2'])
    expect(nextRequest(s, args({ isEligible: () => false })).request).toBeNull()
  })

  it('SRS-21 AC-12 takes the first 6 visible eligible ids in order, without duplicates (inv_batch)', () => {
    const s = createThumbState()
    const visibleIds = ['r1', 'r1', 'r2', 'bad', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8']
    const { request, state } = nextRequest(s, args({ visibleIds, isEligible: (id) => id !== 'bad' }))
    expect(request.ids).toEqual(['r1', 'r2', 'r3', 'r4', 'r5', 'r6'])
    expect(request.ids.length).toBe(MAX_BATCH)
    expect(statusOf(state, 'r1')).toBe('loading')
    expect(statusOf(state, 'r7')).toBe('none')
    expect(state.inFlight).toBe(request)
  })

  it('SRS-21 AC-12 no second request while one is in flight, including a stale one (inv_one)', () => {
    const a = nextRequest(createThumbState(), args())
    expect(nextRequest(a.state, args()).request).toBeNull()
    const stale = refresh(a.state)
    expect(stale.inFlight).toBe(a.request)
    expect(nextRequest(stale, args()).request).toBeNull()
  })

  it('SRS-21 AC-12 loading, ready and failed ids are not requested again until refresh (inv_once)', () => {
    const a = nextRequest(createThumbState(), args())
    const r = onReply(a.state, { request: a.request, ok: ['r1', 'r2'] })
    const b = nextRequest(r.state, args())
    expect(b.request.ids).toEqual(['r7', 'r8', 'r9', 'r10'])
    const done = onReply(b.state, { request: b.request, ok: [] })
    expect(nextRequest(done.state, args()).request).toBeNull()
    const again = nextRequest(refresh(done.state), args())
    expect(again.request.ids).toEqual(['r1', 'r2', 'r3', 'r4', 'r5', 'r6'])
  })

  it('SRS-21 AC-12 a partial reply marks the ok ids ready and the rest failed', () => {
    const a = nextRequest(createThumbState(), args({ visibleIds: ['r1', 'r2', 'r3'] }))
    const r = onReply(a.state, { request: a.request, ok: ['r2', 'zzz'] })
    expect(r.applied).toBe(true)
    expect(r.ready).toEqual(['r2'])
    expect(r.failed).toEqual(['r1', 'r3'])
    expect(statusOf(r.state, 'r2')).toBe('ready')
    expect(statusOf(r.state, 'r1')).toBe('failed')
    expect(statusOf(r.state, 'zzz')).toBe('none')
    expect(r.state.inFlight).toBeNull()
  })

  it('SRS-21 AC-12 a reply from before a refresh is dropped and frees the slot (inv_fresh)', () => {
    const a = nextRequest(createThumbState(), args())
    const r = onReply(refresh(a.state), { request: a.request, ok: ['r1'] })
    expect(r.applied).toBe(false)
    expect(r.state.inFlight).toBeNull()
    expect(r.state.status.size).toBe(0)
    expect(isCurrent(refresh(a.state), a.request)).toBe(false)
    expect(isCurrent(a.state, a.request)).toBe(true)
  })

  it('SRS-21 AC-12 a reply for a request that is not in flight changes nothing', () => {
    const a = nextRequest(createThumbState(), args())
    const done = onReply(a.state, { request: a.request, ok: ['r1'] })
    const dup = onReply(done.state, { request: a.request, ok: ['r1'] })
    expect(dup.applied).toBe(false)
    expect(dup.state).toBe(done.state)
    const unknown = onReply(a.state, { request: { epoch: 0, ids: ['r1'] }, ok: ['r1'] })
    expect(unknown.state).toBe(a.state)
  })

  it('SRS-21 AC-12 thumbSlotKind: pages, hidden rows, rows without a box are none; other pages are other-page', () => {
    const box = { x: 0, y: 0, width: 10, height: 10 }
    const e = (o) => ({ kind: 'layer', pageId: 'p1', node: { id: 'a', box }, ...o })
    expect(thumbSlotKind(undefined, 'p1')).toBe('none')
    expect(thumbSlotKind(e({ kind: 'page' }), 'p1')).toBe('none')
    expect(thumbSlotKind(e({ node: { id: 'a', box, hidden: true } }), 'p1')).toBe('none')
    expect(thumbSlotKind(e({ node: { id: 'a' } }), 'p1')).toBe('none')
    expect(thumbSlotKind(e({ node: { id: 'a', box: { x: 0, y: 0, width: 0, height: 0 } } }), 'p1')).toBe('none')
    expect(thumbSlotKind(e({ node: { id: 'a', box: { x: 0, y: 0, width: NaN, height: 5 } } }), 'p1')).toBe('none')
    expect(thumbSlotKind(e({ pageId: 'p2' }), 'p1')).toBe('other-page')
    expect(thumbSlotKind(e({ pageId: 'p2', node: { id: 'a' } }), 'p1')).toBe('none')
    expect(thumbSlotKind(e(), 'p1')).toBe('eligible')
  })

  it('SRS-21 AC-12 thumbScale (D-18): long side 256, short side at least 48, long side at most 1024, clamped to (0, 16]', () => {
    expect(thumbScale({ width: 400, height: 400 })).toBeCloseTo(0.64) // square: 256 / 400
    expect(thumbScale({ width: 400, height: 800 })).toBeCloseTo(0.32) // tall
    expect(thumbScale({ width: 1000, height: 600 })).toBeCloseTo(0.256) // wide
    expect(thumbScale({ width: 400, height: 20 })).toBeCloseTo(2.4) // thin: raised so the short side is 48
    expect(thumbScale({ width: 20, height: 400 })).toBeCloseTo(2.4)
    expect(thumbScale({ width: 1000, height: 10 })).toBeCloseTo(1.024) // the raise is capped at 1024 on the long side
    expect(thumbScale({ width: 1000, height: 10 }) * 1000).toBeLessThanOrEqual(1024)
    expect(thumbScale({ width: 100000, height: 1 })).toBeCloseTo(0.01024) // capped at 1024 on the long side
    expect(thumbScale({ width: 2, height: 2 })).toBe(16) // tiny
    expect(thumbScale({ width: 100000, height: 100000 })).toBe(0.01) // huge
    expect(thumbScale({ width: 500, height: 0 })).toBeCloseTo(0.512) // zero-height line: no raise
    for (const b of [{ width: 400, height: 400 }, { width: 1000, height: 10 }, { width: 2, height: 2 }, { width: 100000, height: 100000 }, { width: 500, height: 0 }, { width: 0, height: 300 }]) {
      const k = thumbScale(b)
      expect(Number.isFinite(k)).toBe(true)
      expect(k).toBeGreaterThan(0)
      expect(k).toBeLessThanOrEqual(16)
    }
  })

  it('SRS-21 AC-12 previewSize (D-21): 160 on the longest side, raised so the shortest is 32, capped at 320', () => {
    expect(previewSize({ width: 400, height: 400 })).toEqual({ width: 160, height: 160 })
    expect(previewSize({ width: 300, height: 200 })).toEqual({ width: 160, height: 107 })
    expect(previewSize({ width: 400, height: 800 })).toEqual({ width: 80, height: 160 })
    expect(previewSize({ width: 400, height: 20 })).toEqual({ width: 320, height: 16 })
    expect(previewSize({ width: 20, height: 400 })).toEqual({ width: 16, height: 320 })
    expect(previewSize({ width: 1000, height: 10 })).toEqual({ width: 320, height: 3 })
    expect(previewSize({ width: 200, height: 40 })).toEqual({ width: 160, height: 32 }) // short side already 32: no raise
    expect(previewSize({ width: 2, height: 2 })).toEqual({ width: 160, height: 160 })
    const z = previewSize({ width: 500, height: 0 })
    expect(z).toEqual({ width: 160, height: 1 })
    for (const b of [{ width: 400, height: 20 }, { width: 500, height: 0 }, { width: 0, height: 300 }]) {
      const r = previewSize(b)
      expect(Number.isFinite(r.width) && Number.isFinite(r.height)).toBe(true)
      expect(Math.max(r.width, r.height)).toBeLessThanOrEqual(320)
    }
  })

  it('SRS-21 AC-12 random event sequences keep every invariant of the Quint model', () => {
    const rng = makeRng(20261221)
    const rows = ids(12)
    const eligible = (id) => id !== 'r11' && id !== 'r12'
    let readyN = 0
    let failedN = 0
    let staleN = 0
    for (let run = 0; run < 300; run++) {
      let visible = rows.slice()
      let state = createThumbState()
      let reqCount = new Map()
      const thumbEpoch = new Map()
      let badRequest = false
      const outstanding = []
      const answered = []
      for (let step = 0; step < 200; step++) {
        const ev = rng.int(5)
        if (ev === 0) visible = rows.filter(() => rng.rnd() < 0.5)
        else if (ev === 1) {
          const r = nextRequest(state, { visibleIds: visible, isEligible: eligible })
          state = r.state
          if (r.request) {
            outstanding.push(r.request)
            for (const id of r.request.ids) reqCount.set(id, (reqCount.get(id) ?? 0) + 1)
            badRequest ||= r.request.ids.some((id) => !eligible(id))
          }
        } else if (ev === 2) {
          if (outstanding.length) {
            const request = outstanding.pop()
            const mode = rng.int(4)
            const ok = mode === 0 ? request.ids : mode === 1 ? [] : request.ids.filter(() => rng.rnd() < 0.5)
            const r = onReply(state, { request, ok })
            state = r.state
            answered.push(request)
            if (r.applied) {
              for (const id of request.ids) thumbEpoch.set(id, request.epoch)
              readyN += r.ready.length
              failedN += r.failed.length
            } else staleN++
          }
        } else if (ev === 3) {
          state = refresh(state)
          reqCount = new Map()
        } else if (answered.length) {
          const before = state
          const r = onReply(state, { request: answered[rng.int(answered.length)], ok: rows })
          expect(r.applied).toBe(false)
          expect(r.state).toEqual(before)
          state = r.state
        }
        // inv_one
        expect(outstanding.length).toBeLessThanOrEqual(1)
        expect(state.inFlight === null).toBe(outstanding.length === 0)
        // inv_batch
        if (state.inFlight) {
          expect(state.inFlight.ids.length).toBeGreaterThanOrEqual(1)
          expect(state.inFlight.ids.length).toBeLessThanOrEqual(MAX_BATCH)
        }
        // inv_once
        for (const n of reqCount.values()) expect(n).toBeLessThanOrEqual(1)
        // inv_fresh
        for (const [id, st] of state.status) {
          if (st === 'ready' || st === 'failed') expect(thumbEpoch.get(id)).toBe(state.epoch)
        }
        // inv_gate
        expect(badRequest).toBe(false)
        // inv_loading
        for (const [id, st] of state.status) {
          if (st === 'loading') {
            expect(state.inFlight.ids).toContain(id)
            expect(state.inFlight.epoch).toBe(state.epoch)
          }
        }
      }
    }
    expect(readyN).toBeGreaterThan(0) // w_ready
    expect(failedN).toBeGreaterThan(0) // w_failed
    expect(staleN).toBeGreaterThan(0) // w_staleDropped
  })
})
