// SRS-23 FR-2.4: the index is of one file. Every reply names its file, and nothing of the file that was
// open before may be in an answer. Penpot can change file before, or without, telling the panel.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createProjectIndex, LIMITS } from '../index.js'
import { answerStatus } from '../status.js'
import { readComments, REFUSED } from '../readers/comments.js'
import { readScreens } from '../readers/screens.js'
import { permissionMessage } from '@/plugin/api10/comments'
import { assets, colour } from './fixtures.js'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms)

const SCREENS = 'project#screens'
const COMMENTS = 'project#comments'

/**
 * A plugin over the files A and B, each with its own assets, screens, comments and library, all named
 * after the file. A reply is of the file that is open when it is asked. `hold` keeps replies of a kind.
 */
function world() {
  const state = { open: 'A', revn: 1, hold: new Set(), held: [], refused: false }
  const reply = (kind, make) => {
    const value = make(state.open)
    if (!state.hold.has(kind)) return Promise.resolve(value)
    return new Promise((resolve) => state.held.push({ kind, resolve: () => resolve(value) }))
  }
  const libs = (f) => [{ id: `lib${f}`, name: `Library ${f}` }]
  const reader = {
    refs: () => [
      { key: 'project', kind: 'file', id: '', name: '' },
      { key: SCREENS, kind: 'file', part: 'screens', id: '', name: '' },
      { key: COMMENTS, kind: 'file', part: 'comments', id: '', name: '' },
    ],
    read(ref) {
      if (ref.part === 'screens') return reply('screens', (f) => ({ id: f, revn: state.revn, pages: [{ id: 'p', name: f, boards: [], loose: [] }] }))
      if (ref.part === 'comments') {
        if (state.refused) return Promise.reject(new Error(permissionMessage(new Error('[PENPOT PLUGIN] Missing permission comment:read'))))
        return reply('comments', (f) => ({ id: f, comments: [{ seq: 1, comments: [{ author: 'x', text: f }] }] }))
      }
      return reply('assets', (f) => ({
        key: 'project', kind: 'file', id: f, name: f, revn: state.revn, assets: assets({ colors: [colour(`c${f}`, f)] }), unread: [], truncated: [],
      }))
    },
    revn: () => reply('revn', (f) => ({ revn: state.revn, id: f })),
    lists: () => reply('lists', (f) => ({ file: { id: f }, connected: libs(f), notConnected: [] })),
    check: () => reply('check', (f) => ({
      file: { id: f },
      connected: libs(f),
      libraries: {
        [`lib${f}`]: { source: { key: `lib:lib${f}`, kind: 'library', id: `lib${f}`, name: `Library ${f}`, hash: f, assets: assets({ colors: [colour(`l${f}`, f)] }), unread: [], truncated: [] } },
      },
    })),
  }
  const index = createProjectIndex({ reader })
  const release = async (kind) => {
    state.hold.delete(kind)
    for (const h of state.held.filter((x) => x.kind === kind)) h.resolve()
    state.held = state.held.filter((x) => x.kind !== kind)
    await tick()
  }
  /** The files whose content the index holds. */
  const held = () => {
    const files = new Set()
    for (const s of index.view().sources) {
      for (const c of s.assets.colors) files.add(c.name)
      for (const p of s.pages ?? []) files.add(p.name)
      for (const t of s.comments ?? []) files.add(t.comments[0].text)
    }
    for (const l of index.view().state.lists.connected) files.add(l.name.slice(-1))
    return [...files].sort()
  }
  /** A turn and a search that waits, as an agent's does. */
  const search = async () => {
    const view = index.load({ waitForFresh: true })
    await tick(LIMITS.waitMs)
    return view
  }
  const status = (view) => answerStatus(view, { sources: view.sources.map((s) => ({ key: s.key, root: '/', name: s.name })) }).status
  const open = async () => {
    index.beginTurn()
    await tick(LIMITS.debounceMs)
  }
  return { state, reader, index, release, held, search, status, open }
}

describe('SRS-23 FR-2.4: one file for the whole index', () => {
  const complete = async (w, file) => {
    const view = await w.search()
    expect(w.held()).toEqual([file])
    expect(w.status(view)).toBe('complete')
  }

  it('SRS-23 FR-2.4 filechange before Penpot has the new file: the libraries of the old one do not stay', async () => {
    const w = world()
    await w.open()
    await complete(w, 'A')
    w.index.reset() // the event; the lists and the check are asked at once, of A
    await tick(50)
    w.state.open = 'B'
    await tick(LIMITS.debounceMs)
    await complete(w, 'B')
  })

  it('SRS-23 FR-2.4 no event, first sign a change: comments and libraries of the old file are not clean', async () => {
    const w = world()
    await w.open()
    await complete(w, 'A')
    w.state.open = 'B'
    w.index.markDirty()
    await tick(LIMITS.debounceMs)
    await complete(w, 'B')
  })

  it('SRS-23 FR-2.4 the id is compared before a search also when no record is watched', async () => {
    const w = world()
    await w.open()
    w.state.hold.add('assets').add('screens')
    w.index.markDirty()
    await tick(LIMITS.debounceMs)
    w.state.open = 'B'
    w.state.hold.delete('assets')
    w.state.hold.delete('screens')
    await w.index.checkRevn()
    await tick(LIMITS.debounceMs)
    await complete(w, 'B')
  })

  it('SRS-23 FR-2.4 A to B to A, with and without the event', async () => {
    const w = world()
    await w.open()
    for (const [file, event] of [['B', true], ['A', true], ['B', false], ['A', false]]) {
      w.state.open = file
      if (event) w.index.reset()
      await tick(LIMITS.debounceMs)
      await complete(w, file)
    }
  })

  it.each(['assets', 'screens', 'comments', 'check', 'lists', 'revn'])(
    'SRS-23 FR-2.4 a late reply of the old file (%s), after the new one is known, resets once at most',
    async (kind) => {
      const w = world()
      await w.open()
      w.state.hold.add(kind)
      if (kind === 'revn') w.index.checkRevn(LIMITS.waitMs)
      else w.index.beginTurn()
      if (kind !== 'check' && kind !== 'lists') w.index.markDirty()
      if (kind === 'comments') w.index.markDirty(COMMENTS)
      await tick(LIMITS.debounceMs)
      w.state.open = 'B'
      w.index.markDirty()
      await tick(LIMITS.debounceMs)
      const reads = vi.spyOn(w.reader, 'read')
      await w.release(kind)
      await tick(LIMITS.waitMs)
      await complete(w, 'B')
      expect(reads.mock.calls.length).toBeLessThanOrEqual(6)
    }
  )

  it('SRS-23 FR-2.4 the screen and comment readers name the other file that answered', async () => {
    let asked = 0
    const screens = await readScreens(async (p) => {
      asked += 1
      const file = { id: asked < 2 ? 'A' : 'B', revn: 1 }
      return p.part === 'pages' ? { file, pages: [{ id: 'p', name: 'Home', top: 1 }] } : { file, items: [], next: null, chars: 0, top: 1 }
    })
    expect(screens).toMatchObject({ id: 'B', writing: true })
    const comments = await readComments(async (p) =>
      p.part === 'threads'
        ? { file: { id: 'A' }, threads: [{ seq: 1, resolved: false, where: 'unknown' }], page: { id: 'p', name: 'x' } }
        : { file: { id: 'B' }, comments: {} })
    expect(comments).toMatchObject({ id: 'B', writing: true })
  })
})

describe('SRS-23 FR-2.11: refused comments', () => {
  it('SRS-23 FR-2.11 a user without the comment permission does not wait for them', async () => {
    const w = world()
    w.state.refused = true
    await w.open()
    let done = false
    w.index.waitForFresh().then((fresh) => {
      expect(fresh).toBe(false)
      done = true
    })
    await tick()
    expect(done).toBe(true)
    expect(w.index.view().state.sources[COMMENTS].error).toMatch(REFUSED)
    // the next turn asks again, and the wait ends with its reply
    w.index.beginTurn()
    done = false
    w.index.waitForFresh().then(() => { done = true })
    await tick()
    expect(done).toBe(true)
  })
})
