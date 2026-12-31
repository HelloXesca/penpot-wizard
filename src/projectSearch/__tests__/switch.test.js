// SRS-23 step 3: project search is switched on.
import { describe, it, expect, afterEach } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { projectSearchOn, setProjectSearchOn } from '../switch.js'

afterEach(() => setProjectSearchOn(true))

const SRC = join(process.cwd(), 'src')
const sources = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (name === '__tests__' || relative(SRC, path) === 'e2e') return []
    if (statSync(path).isDirectory()) return sources(path)
    return /\.(js|jsx|ts|tsx)$/.test(name) ? [path] : []
  })

describe('SRS-23 FR-1.1: the project search switch', () => {
  it('SRS-23 FR-1.1: project search is on by default', () => {
    expect(projectSearchOn()).toBe(true)
  })

  it('SRS-23 FR-1.1: it is on only for true', () => {
    for (const value of ['true', 1, {}, undefined]) {
      setProjectSearchOn(value)
      expect(projectSearchOn()).toBe(false)
    }
    setProjectSearchOn(true)
    expect(projectSearchOn()).toBe(true)
  })

  it('SRS-23 FR-1.1: nothing outside the tests and the E2E checks sets it', () => {
    const callers = sources(SRC).filter((f) => readFileSync(f, 'utf8').includes('setProjectSearchOn'))
    expect(callers.map((f) => relative(SRC, f))).toEqual(['projectSearch/switch.js'])
  })
})
