// SRS-26 FR-1.10, NFR-1: the background reading of components.
import { describe, it, expect, beforeEach, vi } from 'vitest'

const source = vi.hoisted(() => ({ index: null, kept: [] }))
vi.mock('@/stores/reuseSource', () => ({ indexForReuse: () => source.index, keptLibraries: () => source.kept }))

const { $reuseMains, AGAIN_MS, configureMains, readMains, resetMains } = await import('@/stores/reuseMainsStore')

const tree = { type: 'board', width: 10, height: 10, children: [{ type: 'rectangle' }] }
const item = (id) => ({ id, name: id, path: '', tree })
let calls
let done
let turn
let pages
let clock
const send = vi.fn(async (type, p) => {
  calls.push(p)
  const list = pages[p.libraryId ?? 'me']
  if (!list) return { success: false }
  const from = p.from
  return { success: true, payload: { items: [list[from]].filter(Boolean), next: from + 1 < list.length ? from + 1 : null, total: list.length, capped: false } }
})
const pause = vi.fn(async () => {})
const read = (over = {}) => readMains({ localId: 'me', pause, now: () => clock, ...over })
const libs = () => $reuseMains.get().libraries

beforeEach(() => {
  resetMains()
  calls = []
  done = vi.fn()
  turn = false
  clock = 1000
  pause.mockClear()
  pages = { me: [item('a'), item('b'), { id: 'n', name: 'n', path: '', noMain: true }], 'lib-1': [item('c')] }
  source.index = null
  source.kept = [{ id: 'lib-1', name: 'Acme DS' }]
  configureMains({ send, done, isTurn: () => turn })
})

describe('SRS-26 reading store', () => {
  it('FR-1.10: the reading runs in steps with a pause and ends with a lint, this file first', async () => {
    await read()
    expect(calls.map((c) => [c.libraryId, c.from])).toEqual([[null, 0], [null, 1], [null, 2], ['lib-1', 0]])
    expect(pause).toHaveBeenCalledTimes(2)
    expect(done).toHaveBeenCalledTimes(2)
    expect(libs().me).toMatchObject({ status: 'done', total: 3, noMain: 1, name: 'this file' })
    expect(libs().me.mains.map((m) => [m.id, m.libraryName, m.signature.layers])).toEqual([['a', 'this file', 2], ['b', 'this file', 2]])
    await read()
    expect(calls).toHaveLength(4)
  })

  it('NFR-1: the panel never asks for more than 12 ms of work', async () => {
    await read()
    expect(calls.every((c) => c.workMs === 12)).toBe(true)
  })

  it('FR-1.10: with the index, a library is read again after the index read it again, not during a turn and not twice in 30 s', async () => {
    const lib = (state) => { source.index = { sources: [{ id: 'lib-1', name: 'Acme DS', state }] } }
    lib(null)
    await read()
    lib('may be out of date')
    await read()
    lib(null)
    const before = calls.length
    await read()
    expect(calls).toHaveLength(before)
    expect(libs()['lib-1'].old).toBe(true)
    clock += AGAIN_MS
    turn = true
    await read()
    expect(calls).toHaveLength(before)
    turn = false
    await read()
    expect(calls).toHaveLength(before + 1)
    expect(libs()['lib-1'].old).toBe(false)
  })

  it('FR-1.10: without the index only Check again reads again', async () => {
    await read()
    clock += 10 * AGAIN_MS
    await read()
    expect(calls).toHaveLength(4)
    await read({ force: true })
    expect(calls).toHaveLength(8)
  })

  it('AC-10: a failed step leaves the library "could not be read" and the others are read', async () => {
    delete pages.me
    await read()
    expect(libs().me.status).toBe('failed')
    expect(libs()['lib-1'].status).toBe('done')
    await read()
    expect(calls).toHaveLength(2)
  })

  it('FR-1.10: another file drops what was read', async () => {
    const run = read()
    resetMains()
    await run
    expect(libs()).toEqual({})
  })
})

describe('SRS-26 FR-4.6: Check again', () => {
  it('AC-10: while the components are read again the old reading counts as out of date', async () => {
    await read()
    const run = read({ force: true })
    expect(libs()['lib-1'].old).toBe(true)
    await run
    expect(libs()['lib-1'].old).toBe(false)
  })

  it('AC-10: a request during a reading reads once more after it', async () => {
    const first = read()
    const second = read({ force: true })
    await Promise.all([first, second])
    expect(calls.filter((c) => c.libraryId === 'lib-1')).toHaveLength(2)
  })
})
