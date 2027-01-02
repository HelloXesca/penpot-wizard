// SRS-42 NFR-3: every property of a Penpot shape is a slow read, so the reads are counted.
// @covers SRS-42 NFR-3
import { describe, it, expect } from 'vitest'
import { looseParts } from '../looseParts.js'

/** A page whose every property read is counted, on shapes, components and lists of them. */
function counting(kids, mains = []) {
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
    library: { local: { components: mains.map((m) => wrap({ mainInstance: () => wrap(m) })) } },
  }
  return { penpot, count }
}

const shape = (type, id, x, y, width, height, extra) => ({ id, name: id, type, x, y, width, height, hidden: false, rotation: 0, isComponentInstance: () => false, isComponentMainInstance: () => false, ...extra })
const rect = (id, x = 100, y = 100) => shape('rectangle', id, x, y, 8, 8)
const screen = (layers) => shape('board', 'Home', 0, 0, 390, 844, { children: Array.from({ length: layers }, (_, i) => rect(`in${i}`)) })

function reads(layers, loose, mains) {
  const parts = Array.from({ length: loose }, (_, i) => rect(`p${i}`, 10 + (i % 300), 10 + (i % 700)))
  const { penpot, count } = counting([screen(layers), ...parts], mains)
  const named = looseParts(penpot, new Set(parts.map((p) => p.id)))
  expect(named).toHaveLength(loose)
  return count.reads
}

describe('SRS-42 NFR-3: property reads', () => {
  it('SRS-42 NFR-3: do not grow with the layers of the screen', () => {
    const few = reads(10, 1)
    const many = reads(1000, 1)
    process.stdout.write(`\nreads: one part, 10 layers ${few}, 1,000 layers ${many}; 500 parts ${reads(10, 500)}\n`)
    expect(many).toBe(few)
    expect(many).toBeLessThanOrEqual(30)
  })

  it('SRS-42 NFR-3: at most 7 for each loose part', () => {
    expect(reads(10, 500) - reads(10, 100)).toBeLessThanOrEqual(400 * 7)
  })

  it('SRS-42 NFR-3: a few for each local component, which is what finds the mains', () => {
    const home = shape('board', 'Lib', 2000, 0, 390, 844)
    const mains = (n) => Array.from({ length: n }, (_, i) => Object.assign(rect(`m${i}`), { parent: home }))
    expect(reads(10, 1, mains(100)) - reads(10, 1, mains(10))).toBeLessThanOrEqual(90 * 4)
  })
})
