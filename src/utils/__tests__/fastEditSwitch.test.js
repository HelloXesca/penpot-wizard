// SRS-34 FR-11: fast edits are built and switched off.
import { describe, it, expect, afterEach } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fastEditsBuilt, setFastEditsBuilt } from '../fastEditSwitch'

afterEach(() => setFastEditsBuilt(false))

const SRC = join(process.cwd(), 'src')
const sources = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (name === '__tests__' || relative(SRC, path) === 'e2e') return []
    if (statSync(path).isDirectory()) return sources(path)
    return /\.(js|jsx|ts|tsx)$/.test(name) ? [path] : []
  })

describe('SRS-34 AC-24 the build switch of fast edits', () => {
  it('SRS-34 AC-24: fast edits are not built for users', () => {
    expect(fastEditsBuilt()).toBe(false)
  })

  it('SRS-34 AC-24: it is on only for true', () => {
    for (const value of ['true', 1, {}, undefined]) {
      setFastEditsBuilt(value)
      expect(fastEditsBuilt()).toBe(false)
    }
    setFastEditsBuilt(true)
    expect(fastEditsBuilt()).toBe(true)
  })

  it('SRS-34 AC-24: nothing outside the tests and the E2E checks sets it', () => {
    const callers = sources(SRC).filter((f) => readFileSync(f, 'utf8').includes('setFastEditsBuilt'))
    expect(callers.map((f) => relative(SRC, f))).toEqual(['utils/fastEditSwitch.js'])
  })
})
