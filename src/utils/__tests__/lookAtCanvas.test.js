// SRS-15 FR-24.5: the number of a marker is drawn filled only; an outline would cover the digit.
import { describe, it, expect, vi } from 'vitest'
import { drawCell } from '../lookAtCanvas'

const recorder = () => {
  const calls = []
  const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (o[k] = vi.fn((...args) => calls.push([k, ...args])))) })
  return { ctx, calls }
}

describe('look-at drawing', () => {
  it('SRS-15 FR-24.5 a marker is a filled circle with a filled number, with no stroke', () => {
    const { ctx, calls } = recorder()
    drawCell(ctx, { width: 40, height: 40, backdrop: { kind: 'solid', colour: '#000' }, dim: [], ops: [{ op: 'marker', x: 2, y: 3, n: 7, colour: '#80f' }] }, null)
    expect(calls).toContainEqual(['fillText', '7', 10, 15])
    expect(calls.filter(([name]) => /^stroke/.test(name))).toEqual([])
    expect(ctx.fillStyle).toBe('#ffffff')
    expect(ctx.textAlign).toBe('start') // the labels after it are not centred
  })
})
