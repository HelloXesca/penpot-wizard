// SRS-23 step 4: the library checks of the harness, on the fake Penpot.
import { describe, it, expect, afterEach } from 'vitest'
import { makeKit } from './srs23TestKit.js'
import { libraryCheckChecks } from '../srs23Libraries.js'

const saved = globalThis.penpot
afterEach(() => { globalThis.penpot = saved })

const lib = () => ({
  id: 'lib-1', name: 'SECRET-lib', typographies: [], components: [], deletedComponents: [], tokens: { sets: [] },
  colors: [{ id: 'c1', name: 'SECRET-colour', path: '', color: '#112233', opacity: 1 }],
})
const kit = () => makeKit({ fakeOptions: { connected: [lib()], availableLibraries: [] } })

describe('SRS-23 AC-17: library checks', () => {
  it.each(Object.keys(libraryCheckChecks))('SRS-23 AC-17 %s passes and names nothing', async (name) => {
    const out = await libraryCheckChecks[name](kit().ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(out.detail).not.toContain('SECRET')
  }, 20000)
  it('SRS-23 AC-18 every path opens and a word of an item is found', async () => {
    const out = await libraryCheckChecks.search(kit().ctx)
    expect(out.detail).toContain('2 paths listed, 2 opened; a word found by grep 1 of 1')
  })
  it('SRS-23 AC-17 without a connected library a check is manual', async () => {
    expect((await libraryCheckChecks.complete(makeKit().ctx)).manual).toBe(true)
  })
})
