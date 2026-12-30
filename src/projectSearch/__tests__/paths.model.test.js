// SRS-23 FR-1.8 model: random names against the rules that specs/lean/srs23 proves on its model.
import { describe, it, expect } from 'vitest'
import { escapeName, naturalPath, uniquePaths } from '../paths.js'
import { normalizeVfsPath } from '@/skills/vfs'

// mulberry32: seeded, so a failure repeats
const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const next = random(23)
const pick = (from) => from[Math.floor(next() * from.length)]
const word = (alphabet, max) => Array.from({ length: Math.floor(next() * (max + 1)) }, () => pick(alphabet)).join('')
const NAME = ['a', '/', '%', '~', '.', ' ', '<']

const items = () => {
  const ids = new Set()
  const n = 2 + Math.floor(next() * 7)
  while (ids.size < n) ids.add(word(['1', '2', '-'], 8) || '1')
  return [...ids].map((id) => ({ id, name: word(NAME, 4), path: word(NAME, 4), type: pick(['component', 'color']) }))
}

describe('SRS-23 FR-1.8 model: 2,000 random sources', () => {
  it('SRS-23 FR-1.8 model: paths are different, have no empty, "." or ".." segment, and stay as they are', () => {
    for (let c = 0; c < 2000; c++) {
      const list = items()
      const paths = [...uniquePaths(list.map((i) => ({ id: i.id, base: naturalPath(i) }))).values()].map((p) => `/project/${p}.md`)
      expect(new Set(paths).size, JSON.stringify(list)).toBe(list.length)
      for (const path of paths) {
        expect(path.split('/').slice(1).filter((s) => ['', '.', '..'].includes(s))).toEqual([])
        expect(normalizeVfsPath(path)).toBe(path)
      }
    }
  })

  it('SRS-23 FR-1.8 model: different names that are not blank give different escaped names', () => {
    const seen = new Map()
    for (let c = 0; c < 2000; c++) {
      const name = word(NAME, 5)
      if (!name.trim()) continue
      const out = escapeName(name)
      expect(seen.get(out) ?? name).toBe(name)
      seen.set(out, name)
    }
    expect(seen.size).toBeGreaterThan(500)
    // the one exception: a name that is "Untitled" reads as an empty one
    expect(escapeName('Untitled')).toBe(escapeName(''))
  })
})
