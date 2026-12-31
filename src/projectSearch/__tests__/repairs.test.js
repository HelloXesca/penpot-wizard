// SRS-23 step 3, first fix round: one group per fault found in review (FR-2.2, FR-2.4, FR-2.9,
// FR-2.11, FR-2.12, FR-3.3, FR-4.2; AC-3, AC-8). The plugin is a fake reader or the fake Penpot.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { createSkillFsTools } from '@/assets/tools/skillFsTools.js'
import { literalRunner } from '@/skills/grepRunner.js'
import {
  handleReadProjectAssets, markScriptWrite, noteProjectWrite, setWriteNotifier,
  SCRIPT_WRITE_MAX_MS, TOOL_WRITE_MAX_MS,
} from '@/plugin/projectAssets'
import { runGated } from '@/plugin/api10/gate'
import { MAX_LIMIT } from '@/plugin/script/scriptRunner'
import { handleGetAvailableLibraries } from '@/plugin/api10/library'
import { versionHandlers } from '@/plugin/api10/versions'
import { API10_QUERY_TYPES as Q } from '@/plugin/api10/queryTypes'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { resetTurnState } from '@/plugin/api10/turnState'
import { resetOuterUndo } from '@/plugin/api10/undoDepth'
import { PluginMessageType } from '@/types/types'
import { createProjectIndex, LIMITS } from '../index.js'
import { createLiveReader } from '../source.js'
import { CONTENT_NOTE, STOPPED, rootHint } from '../search.js'
import { beginSearchTurn, lastSearch, noteSearch } from '../turn.js'
import { needsCreateCard } from '../createGuard.js'
import { fakeReader } from './fakeReader.js'

const saved = globalThis.penpot
afterEach(() => {
  setWriteNotifier(null)
  globalThis.penpot = saved
  vi.useRealTimers()
})

const AS = { experimental_context: { delegationChain: ['a'] } }
const skill = { id: 's', name: 'brand', scope: 'user', files: { 'SKILL.md': 'Use the Brand colour.' } }

async function ready({ reader = fakeReader(), build = true } = {}) {
  const index = createProjectIndex({ reader, auto: false })
  if (build) await index.updateStart('project')
  await index.refreshLists()
  const [glob, read, grep] = createSkillFsTools({
    getSnapshot: () => ({ perAgent: { a: { visible: [skill] } } }),
    recordUse() {},
    runner: literalRunner,
    project: { isOn: () => true, provider: index },
  })
  const run = (tool) => (args, options = {}) => tool.function(args, { ...AS, ...options })
  return { reader, index, glob: run(glob), read: run(read), grep: run(grep) }
}

const card = () => needsCreateCard({ toolId: 'create-component', last: lastSearch() })
beforeEach(() => beginSearchTurn('c1'))

function fakePlugin() {
  const fake = createFakePenpot10({ revn: () => 4 })
  globalThis.penpot = fake.penpot
  resetTurnState()
  resetOuterUndo()
  const told = vi.fn()
  setWriteNotifier(told)
  return { fake, told }
}
const writing = () => handleReadProjectAssets({ only: 'revn' }).payload.writing

describe('SRS-23 FR-2.4: a write that is still running', () => {
  it('SRS-23 FR-2.4 a gated write is running until its handler ends, also when it fails', async () => {
    fakePlugin()
    for (const fails of [false, true]) {
      const seen = []
      await runGated('X', {}, async () => {
        seen.push(writing(), handleReadProjectAssets({}).payload.writing)
        if (fails) throw new Error('boom')
        return { success: true }
      }, { pageWrite: true, undo: true }).catch(() => {})
      expect(seen).toEqual([true, true])
      expect(writing()).toBe(false)
    }
  })

  it('SRS-23 FR-2.4 SCRIPT_RUN counts as running; SCRIPT_BEGIN without an END does not stay', async () => {
    const { told } = fakePlugin()
    await markScriptWrite('SCRIPT_RUN', async () => expect(writing()).toBe(true))
    await expect(markScriptWrite('SCRIPT_RUN', async () => { throw new Error('boom') })).rejects.toThrow('boom')
    expect(writing()).toBe(false)
    told.mockClear()
    handleReadProjectAssets({})
    await markScriptWrite('SCRIPT_BEGIN', async () => {}) // its END is lost
    expect(writing()).toBe(false)
    expect(told).toHaveBeenCalledTimes(1)
    handleReadProjectAssets({})
    await markScriptWrite('SCRIPT_END', async () => {})
    await markScriptWrite('GET_CURRENT_PAGE', async () => {})
    expect(told).toHaveBeenCalledTimes(2)
  })

  it('SRS-23 FR-2.4 a panel that cannot be told never breaks the write or leaves its undo block open', async () => {
    const { fake } = fakePlugin()
    setWriteNotifier(() => { throw new Error('closed') })
    expect(() => noteProjectWrite()).not.toThrow()
    const out = await runGated('X', {}, async () => ({ success: true }), { pageWrite: true, undo: true })
    expect(out.success).toBe(true)
    expect(writing()).toBe(false)
    expect(fake.calls.filter((c) => c === 'history.undoBlockBegin')).toHaveLength(fake.calls.filter((c) => c === 'history.undoBlockFinish').length)
  })

  it('SRS-23 FR-2.4 a read made during a write keeps the file out of date, without a second read by itself', async () => {
    vi.useFakeTimers()
    const reader = fakeReader()
    const read = reader.read
    reader.read = async (ref) => ({ ...(await read(ref)), writing: true })
    const index = createProjectIndex({ reader })
    index.start()
    await vi.advanceTimersByTimeAsync(LIMITS.debounceMs * 4)
    expect(index.view().state.sources.project).toMatchObject({ dirty: true, indexed: true })
    expect(reader.reads).toBe(1)
    reader.read = read
    index.markDirty() // the message at the end of the write
    await vi.advanceTimersByTimeAsync(LIMITS.debounceMs)
    expect(index.view().state.sources.project.dirty).toBe(false)
  })

  it('SRS-23 FR-2.9 the live reader gives no number while a write runs', async () => {
    const reader = createLiveReader({ send: async () => ({ success: true, payload: { file: { id: 'f', revn: 7 }, writing: true, parts: {} } }) })
    expect(await reader.revn()).toEqual({ revn: null, id: 'f' })
    expect((await reader.read(reader.refs()[0])).writing).toBe(true)
  })

  it('SRS-23 FR-2.4 a restore that answers later is told again when it is done', async () => {
    const { fake } = fakePlugin()
    let done
    const version = { label: 'v', createdAt: new Date(), isAutosave: false, restore: () => new Promise((resolve) => { done = resolve }) }
    fake.penpot.currentFile.findVersions = async () => [version]
    const gate = versionHandlers[Q.RESTORE_VERSION].gate
    const out = await runGated(Q.RESTORE_VERSION, { label: 'v', createdAt: version.createdAt.toISOString() }, versionHandlers[Q.RESTORE_VERSION].run, gate)
    expect(out.success).toBe(true)
    const restores = () => fake.messages.filter((m) => m.type === PluginMessageType.FILE_CHANGE).length
    expect(restores()).toBe(1)
    done()
    await Promise.resolve()
    await Promise.resolve()
    expect(restores()).toBe(2)
  })
})

describe('SRS-23 FR-3.3: a search that reached nothing', () => {
  it.each([
    ['grep', { pattern: 'x', path: '/components' }, '/project/components'],
    ['grep', { pattern: 'x', path: 'project' }, '/project'],
    ['grep', { pattern: 'x', path: '/colours' }, '/project/colors'],
    ['glob', { pattern: '/components/**' }, '/project/components'],
  ])('SRS-23 FR-3.3 %s %o does not say "complete", hints at the root and leaves the card due', async (tool, args, root) => {
    const k = await ready()
    await k.index.updateStart('project')
    k.index.markDirty()
    await k.glob({ pattern: '/project/**' })
    expect(card()).toBe(true)
    k.reader.revnReply = null
    await k.index.updateStart('project')
    k.index.markDirty()
    const out = await k[tool](args)
    expect(out.success).toBe(true)
    expect(out.payload.status).not.toBe('complete')
    expect(out.message).toContain(`Did you mean ${root}?`)
    expect(card()).toBe(true)
  })

  it('SRS-23 FR-2.12 a search that reached nothing is not remembered as a search', async () => {
    const k = await ready()
    await k.grep({ pattern: 'x', path: '/nowhere' })
    expect(lastSearch()).toBeNull()
  })

  it('SRS-23 FR-3.3 there is no hint for a path that names no design folder', () => {
    expect(rootHint('/nowhere')).toBe('')
    expect(rootHint('/skills/brand/colors.md')).toBe('')
  })
})

describe('SRS-23 FR-2.11: the wait', () => {
  it.each(['grep', 'glob'])('SRS-23 FR-2.11 %s with waitForFresh ends at once when the user presses Stop', async (tool) => {
    vi.useFakeTimers()
    const reader = fakeReader()
    reader.read = () => new Promise(() => {}) // the first build never ends
    const k = await ready({ reader, build: false })
    const stop = new AbortController()
    const removed = vi.spyOn(stop.signal, 'removeEventListener')
    let out = null
    const args = tool === 'grep' ? { pattern: 'x', waitForFresh: true } : { pattern: '/project/**', waitForFresh: true }
    const running = k[tool](args, { abortSignal: stop.signal }).then((r) => { out = r })
    await vi.advanceTimersByTimeAsync(10)
    expect(out).toBeNull()
    stop.abort()
    await vi.advanceTimersByTimeAsync(0)
    expect(out?.message).toContain(STOPPED)
    expect(removed).toHaveBeenCalled()
    expect(lastSearch()).toBeNull()
    await vi.runAllTimersAsync()
    await running
  })

  it('SRS-23 FR-2.11 the wait is 10 s in all, the revision checks included', async () => {
    vi.useFakeTimers()
    const k = await ready()
    k.index.markDirty()
    k.reader.read = () => new Promise(() => {})
    k.reader.revnReply = () => new Promise(() => {})
    let done = false
    const fresh = createProjectIndex({ reader: k.reader, auto: false })
    const first = fresh.load({ waitForFresh: true }).then(() => { done = true })
    await vi.advanceTimersByTimeAsync(LIMITS.waitMs)
    expect(done).toBe(true)
    await first
    // a clean index whose number does not come: one check, the wait, no second check beyond the limit
    k.reader.read = fakeReader().read
    k.reader.revnReply = null
    const clean = createProjectIndex({ reader: k.reader, auto: false })
    await clean.updateStart('project')
    k.reader.revnReply = () => new Promise(() => {})
    k.reader.read = () => new Promise(() => {})
    done = false
    const second = clean.load({ waitForFresh: true }).then(() => { done = true })
    await vi.advanceTimersByTimeAsync(LIMITS.waitMs)
    expect(done).toBe(true)
    await second
  })

  it('SRS-23 FR-2.9 another file id drops the index', async () => {
    const reader = fakeReader()
    const index = createProjectIndex({ reader, auto: false })
    await index.updateStart('project')
    reader.revnReply = async () => ({ revn: 1, id: 'f1' })
    await index.load()
    expect(index.view().state.sources.project.dirty).toBe(false)
    reader.revnReply = async () => ({ revn: 1, id: 'other' })
    await index.load()
    expect(index.view().sources).toEqual([])
  })
})

describe('SRS-23 FR-4.2 and the content note', () => {
  it('SRS-23 FR-4.2 letter case is ignored in the design unless asked, and kept in skills', async () => {
    const reader = fakeReader()
    reader.add('Scripted teal')
    const k = await ready({ reader })
    const paths = async (args) => (await k.grep(args)).payload.results.map((r) => r.path)
    expect(await paths({ pattern: 'scripted' })).toEqual(['/project/colors/Scripted teal.md'])
    expect(await paths({ pattern: 'scripted', ignoreCase: false })).toEqual([])
    expect(await paths({ pattern: 'brand', path: '/skills' })).toEqual([])
    expect(await paths({ pattern: 'brand', path: '/skills', ignoreCase: true })).toHaveLength(1)
    // both kinds in one search, with one limit and one total
    reader.add('Brand red')
    await k.index.updateStart('project')
    expect(await paths({ pattern: 'brand', path: '/' })).toEqual(['/project/colors/Brand red.md'])
    const counted = await k.grep({ pattern: 'Brand', path: '/', outputMode: 'count' })
    expect(counted.payload.results.map((r) => r.path)).toEqual(['/project/colors/Brand red.md', '/skills/brand/SKILL.md'])
    expect(counted.payload.total).toBe(counted.payload.results.reduce((n, r) => n + r.count, 0))
  })

  it('SRS-23 NFR-4 the note covers names in the message, also on a failed read', async () => {
    const reader = fakeReader()
    reader.add('Primary')
    const k = await ready({ reader })
    expect(CONTENT_NOTE).toContain('message')
    const missing = await k.read({ path: '/project/colors/Nothing.md' })
    expect(missing.success).toBe(false)
    expect(missing.payload.contentNote).toBe(CONTENT_NOTE)
  })
})

describe('SRS-23 FR-2.12: several searches in one turn', () => {
  const file = { key: 'project', root: '/project' }
  const library = { key: 'l1', root: '/libraries/Kit' }
  const partial = { dirty: [{ source: '/project', name: 'this file', state: 'may be out of date' }] }
  const clean = { dirty: [] }

  it('SRS-23 FR-2.12 only a clean search of the same source clears it; an index update does not', async () => {
    const k = await ready()
    k.index.markDirty()
    await k.glob({ pattern: '/project/**' })
    await k.glob({ pattern: '/skills/**' })
    await k.grep({ pattern: 'x', path: '/nowhere' })
    expect(card()).toBe(true)
    await k.index.updateStart('project')
    expect(card()).toBe(true) // the search that was made is still the partial one
    await k.glob({ pattern: '/project/**' })
    expect(card()).toBe(false)
  })

  it('SRS-23 FR-2.12 writes after a clean search never make the card due', async () => {
    const k = await ready()
    await k.glob({ pattern: '/project/**' })
    k.index.markDirty()
    expect(card()).toBe(false)
  })

  it('SRS-23 FR-2.12 a clean search of another source changes nothing', () => {
    noteSearch(partial, { sources: [file] })
    noteSearch(clean, { sources: [library] })
    noteSearch(clean, { sources: [] })
    expect(lastSearch().dirty.map((d) => d.source)).toEqual(['/project'])
    beginSearchTurn('c1')
    expect(lastSearch()).toBeNull()
  })

  // The accepted gap (SRS-23 FR-2.12): two sub-agents on one source, the later clean one wins.
  it('SRS-23 FR-2.12 a later clean search of the same source clears it, also of another agent', () => {
    noteSearch(partial, { sources: [file] })
    noteSearch(clean, { sources: [file] })
    expect(card()).toBe(false)
  })
})

describe('SRS-23 FR-3.3: an empty design folder', () => {
  it.each([false, true])('SRS-23 FR-3.3 grep of a folder with nothing in it has its status and is remembered (dirty: %s)', async (dirty) => {
    const k = await ready()
    if (dirty) k.index.markDirty()
    const out = await k.grep({ pattern: 'x', path: '/project/colors' })
    expect(out.payload.status).toBe(dirty ? 'partial' : 'complete')
    expect(out.payload.results).toEqual([])
    expect(out.payload.searched.map((s) => s.source)).toEqual(['/project'])
    expect(out.message).not.toContain('nothing was searched')
    expect(card()).toBe(dirty)
    expect(lastSearch()).not.toBeNull()
  })

  it.each(['/project/colours', '/project/colors/None.md'])('SRS-23 FR-3.3 a wrong path under /project says that nothing was searched: %s', async (path) => {
    const k = await ready()
    const out = await k.grep({ pattern: 'x', path })
    expect(out.message).toContain('nothing was searched')
    expect(out.message).toContain('/project/colors')
    expect(out.payload).not.toHaveProperty('status') // nothing was searched, so nothing is "complete"
    expect(lastSearch()).toBeNull()
  })
})

describe('SRS-23 FR-2.4: a write that never ends', () => {
  it.each([
    ['a tool write', TOOL_WRITE_MAX_MS, (hold) => runGated('X', {}, hold, { pageWrite: true, undo: true }), 1],
    ['a script run', SCRIPT_WRITE_MAX_MS, (hold) => markScriptWrite('SCRIPT_RUN', hold), 1],
  ])('SRS-23 FR-2.4 %s is not counted after its longest time, and its late end still marks', async (_name, max, start, messages) => {
    const { told } = fakePlugin()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1000)
    let end
    const running = start(() => new Promise((resolve) => { end = () => resolve({ success: true }) }))
    await Promise.resolve()
    clock.mockReturnValue(1000 + max - 1)
    expect(writing()).toBe(true)
    clock.mockReturnValue(1000 + max)
    expect(handleReadProjectAssets({}).payload.writing).toBe(false)
    told.mockClear()
    end()
    await running
    expect(told).toHaveBeenCalledTimes(messages)
    clock.mockRestore()
  })

  it('SRS-23 FR-2.4 the script time covers the largest limits and waits', () => {
    expect(SCRIPT_WRITE_MAX_MS).toBeGreaterThanOrEqual(MAX_LIMIT.timeoutMs + MAX_LIMIT.layoutWaitMs + MAX_LIMIT.saveWaitMs + 5000)
  })
})

describe('SRS-23 FR-2.10: a list of connected libraries that Penpot does not give', () => {
  it('SRS-23 FR-2.10 is a failed read, not an empty list', async () => {
    const { fake } = fakePlugin()
    Object.defineProperty(fake.penpot.library, 'connected', { get: () => null, configurable: true })
    const out = await handleGetAvailableLibraries({})
    expect(out.success).toBe(false)
  })
})

describe('SRS-23 FR-2.12: a search of a folder that does not exist', () => {
  it.each([
    ['glob', { pattern: '/project/componentz/**' }],
    ['grep', { pattern: 'x', path: '/project/componentz' }],
  ])('SRS-23 FR-2.12 %s has no status and leaves the card of an earlier partial search due', async (tool, args) => {
    const k = await ready()
    k.index.markDirty()
    await k.glob({ pattern: '/project/**' })
    await k.index.updateStart('project')
    const out = await k[tool](args)
    expect(out.message).toContain('nothing was searched')
    expect(out.message).not.toContain('Status:')
    expect(out.payload).not.toHaveProperty('status')
    expect(out.payload.searched).toEqual([])
    expect(card()).toBe(true)
  })
})
