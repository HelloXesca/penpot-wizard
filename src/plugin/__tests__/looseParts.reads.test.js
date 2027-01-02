// SRS-42 NFR-3: every property of a Penpot shape is a slow read, so the reads are counted.
// @covers SRS-42 NFR-3
import { describe, it, expect } from 'vitest'
import { looseParts } from '../looseParts.js'

/** A page whose every property read is counted, on shapes and lists of them. */
function counting(kids) {
  const count = { reads: 0 }
  const seen = new Map()
  const all = []
  const walk = (s, parent) => {
    s.parent = parent
    all.push(s)
    for (const c of s.children ?? []) walk(c, s)
  }
  const root = { id: 'root', type: 'board', children: kids }
  for (const k of kids) walk(k, root)
  const wrap = (v) => {
    if (Array.isArray(v)) return v.map(wrap)
    if (!v || typeof v !== 'object') return v
    if (!seen.has(v)) seen.set(v, new Proxy(v, { get: (t, p) => { count.reads += 1; return wrap(t[p]) } }))
    return seen.get(v)
  }
  const penpot = {
    flags: {},
    currentPage: { root: wrap(root), findShapes: ({ type }) => all.filter((s) => s.type === type).map(wrap) },
  }
  return { penpot, count }
}

const shape = (type, id, x, y, width, height, extra) => ({ id, name: id, type, x, y, width, height, hidden: false, rotation: 0, isComponentInstance: () => false, isComponentMainInstance: () => false, ...extra })
const rect = (id, x = 100, y = 100) => shape('rectangle', id, x, y, 8, 8)
const screen = (layers) => shape('board', 'Home', 0, 0, 390, 844, { children: Array.from({ length: layers }, (_, i) => rect(`in${i}`)) })

const main = (id, x, y) => shape('board', id, x, y, 40, 40, { children: [], isComponentInstance: () => true, isComponentMainInstance: () => true })
const lib = (mains) => shape('board', 'Lib', 2000, 0, 2000, 2000, { children: Array.from({ length: mains }, (_, i) => main(`m${i}`, 2000 + (i % 40) * 45, Math.floor(i / 40) * 45)) })

function reads(layers, loose, more = []) {
  const parts = Array.from({ length: loose }, (_, i) => rect(`p${i}`, 10 + (i % 300), 10 + (i % 700)))
  const { penpot, count } = counting([screen(layers), ...more, ...parts])
  const named = looseParts(penpot, new Set(parts.map((p) => p.id)))
  expect(named).toHaveLength(loose)
  return count.reads
}

describe('SRS-42 NFR-3: property reads', () => {
  it('SRS-42 NFR-3: do not grow with the layers of the screen', () => {
    const few = reads(10, 1)
    const many = reads(1000, 1)
    process.stdout.write(`\nreads: one part, 10 layers ${few}, 1,000 layers ${many}; 500 parts ${reads(10, 500)}; 300 parts ${reads(10, 300)}; 300 mains beside ${reads(10, 1, [lib(300)])}\n`)
    expect(many).toBe(few)
    expect(many).toBeLessThanOrEqual(30)
  })

  it('SRS-42 NFR-3: at most 7 for each loose part', () => {
    expect(reads(10, 500) - reads(10, 100)).toBeLessThanOrEqual(400 * 7)
  })

  it('SRS-42 NFR-3: 300 components beside few screens cost a few reads each, and none is asked if it is a main', () => {
    const home = lib(300)
    let asked = 0
    for (const m of home.children) m.isComponentMainInstance = () => { asked += 1; return true }
    expect(reads(10, 1, [home]) - reads(10, 1, [lib(0)])).toBeLessThanOrEqual(300 * 4)
    expect(asked).toBe(0)
  })

  it('SRS-42 NFR-3: a components home under a part: the search stops at its first main', () => {
    const home = { ...lib(300), x: 0, y: 900, id: 'Home2' }
    home.children = home.children.map((m, i) => ({ ...m, x: (i % 40) * 45, y: 900 + Math.floor(i / 40) * 45 }))
    let asked = 0
    for (const m of home.children) m.isComponentMainInstance = () => { asked += 1; return true }
    const { penpot } = counting([home, rect('p', 10, 910)])
    expect(looseParts(penpot, new Set(['p']))).toEqual([])
    expect(asked).toBe(1)
  })
})
