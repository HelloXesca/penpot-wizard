// SRS-25 FR-5.17: where a unit lands in a board without a layout.
import { describe, it, expect } from 'vitest'
import { landing } from '../dsLanding.js'

const board = { x: 100, y: 200, width: 600, height: 300 }
const box = (id, x, y, width = 100, height = 40) => ({ id, x, y, width, height })
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

describe('SRS-25 landing', () => {
  it('AC-12 (FR-5.17): the first unit lands 40 px inside an empty board', () => {
    expect(landing(board, [], box('u', 0, 0), new Set())).toEqual({ x: 140, y: 240, grow: null })
  })

  it('AC-12: a unit lands beside its family when there is room, else below the lowest child', () => {
    const mate = box('a', 140, 240)
    expect(landing(board, [mate], box('u', 0, 0), new Set(['a']))).toMatchObject({ x: 280, y: 240 })
    const inTheWay = box('b', 300, 240)
    expect(landing(board, [mate, inTheWay], box('u', 0, 0), new Set(['a']))).toMatchObject({ x: 140, y: 320 })
    expect(landing(board, [mate], box('u', 0, 0), new Set())).toMatchObject({ x: 140, y: 320 })
  })

  it('AC-12: the board grows when the unit would cross its edge', () => {
    const out = landing(board, [box('a', 140, 240, 100, 200)], box('u', 0, 0, 800, 100), new Set())
    expect(out).toEqual({ x: 140, y: 480, grow: { width: 880, height: 420 } })
  })

  it('AC-12: 300 seeded boards: a landed unit never overlaps a child, and 12 in a row never overlap each other', () => {
    let seed = 3
    const next = (n) => { seed = (seed * 16807) % 2147483647; return seed % n }
    for (let run = 0; run < 300; run += 1) {
      const children = Array.from({ length: next(5) }, (_, i) => box(`c${i}`, 140 + next(500), 240 + next(300), 20 + next(200), 20 + next(100)))
      let size = { ...board }
      for (let n = 0; n < 12; n += 1) {
        const unit = box(`u${run}-${n}`, 0, 0, 20 + next(200), 20 + next(100))
        const mates = new Set(children.filter(() => next(2)).map((c) => c.id))
        const spot = landing(size, children, unit, mates)
        const placed = { ...unit, x: spot.x, y: spot.y }
        expect(children.filter((c) => overlaps(c, placed)), `run ${run}`).toEqual([])
        size = { ...size, ...spot.grow }
        expect(placed.x + placed.width).toBeLessThanOrEqual(size.x + size.width)
        expect(placed.y + placed.height).toBeLessThanOrEqual(size.y + size.height)
        children.push(placed)
      }
    }
  })
})
