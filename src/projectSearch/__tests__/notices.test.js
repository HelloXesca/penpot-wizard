// SRS-23 FR-5.2, FR-5.3, AC-13: the notices are built from the searches, not from what the model says.
import { describe, it, expect } from 'vitest'
import { noticesFor } from '../notices.js'
import { createSkillFsTools } from '@/assets/tools/skillFsTools.js'

const [, , grepDef] = createSkillFsTools({ getSnapshot: () => null, recordUse() {}, runner: {} })
const dirty = [{ source: '/project', name: 'this file', state: 'may be out of date' }]
const call = (payload, input = { pattern: 'x' }, toolName = 'grep') => ({ toolName, input, output: { success: true, payload } })
const partial = (more = { dirty }) => call({ status: 'partial', ...more })
const clean = call({ status: 'complete' })
const reply = (id, ...toolCalls) => ({ id, role: 'assistant', content: 'All good.', toolCalls })
const of = (...messages) => Object.fromEntries(noticesFor(messages))

describe('SRS-23 FR-5.2: a partial search', () => {
  it('SRS-23 AC-13: names the source when the model says nothing about it', () => {
    expect(of(reply('m1', partial()))).toEqual({ m1: { partial: ['this file'] } })
  })

  it('SRS-23 AC-13: a later clean search of the same reply removes it, a later reply does not', () => {
    expect(of(reply('m1', partial(), clean))).toEqual({})
    expect(of(reply('m1', clean, partial()))).toEqual({ m1: { partial: ['this file'] } })
    expect(of(reply('m1', partial()), reply('m2', clean))).toEqual({ m1: { partial: ['this file'] } })
  })

  it('SRS-23 FR-5.2: a search of the skills does not clear it, and the lists being read are not named', () => {
    const skills = call({ status: 'complete' }, { pattern: 'x', path: '/skills' })
    expect(of(reply('m1', partial(), skills))).toEqual({ m1: { partial: ['this file'] } })
    expect(of(reply('m1', call({ status: 'complete' }, { pattern: '/skills/*' }, 'glob')))).toEqual({})
    expect(of(reply('m1', partial({ dirty: [{ source: 'library lists', state: 'still being read' }] })))).toEqual({})
  })

  it('SRS-23 FR-5.2: searches of sub-agents count, and so do old tool names with a status', () => {
    const nested = { toolName: 'send-query-to-agent', input: {}, output: { success: true }, toolCalls: [partial()] }
    expect(of(reply('m1', nested))).toEqual({ m1: { partial: ['this file'] } })
    expect(of(reply('m1', call({ status: 'partial', dirty }, { pattern: '/project/**' }, 'skill-glob')))).toEqual({ m1: { partial: ['this file'] } })
  })

  it('SRS-23 FR-5.2: a stored output still gives the notice', () => {
    const output = grepDef.toStoredOutput({ success: true, payload: { status: 'partial', dirty, contentNote: 'n', results: [{ path: '/project/a.md', text: 'secret' }] } })
    expect(JSON.stringify(output)).not.toContain('secret')
    expect(of(reply('m1', { toolName: 'grep', input: { pattern: 'x' }, output }))).toEqual({ m1: { partial: ['this file'] } })
  })

  it('SRS-23 FR-5.2: calls without a status give nothing', () => {
    const failed = { toolName: 'grep', input: { pattern: 'x' }, output: { success: false, payload: { unavailable: '/project' } } }
    expect(of(reply('m1', failed, { toolName: 'grep', input: {}, state: 'started' }), { id: 'u', role: 'user' })).toEqual({})
  })
})

describe('SRS-23 FR-5.3: libraries left out', () => {
  const left = (names, total = names.length) => partial({ notConnected: names, notConnectedTotal: total })

  it('SRS-23 AC-13: each library is named once per chat', () => {
    expect(of(reply('m1', left(['Kit'])), reply('m2', left(['Kit'])), reply('m3', left(['Kit', 'Icons'])))).toEqual({
      m1: { unconnected: { names: ['Kit'], total: 1 } },
      m3: { unconnected: { names: ['Icons'], total: 1 } },
    })
  })

  it('SRS-23 AC-13: all names and the total, also beyond the twenty the search gives', () => {
    const names = Array.from({ length: 7 }, (_, i) => `K${i}`)
    expect(of(reply('m1', left(names))).m1.unconnected).toEqual({ names, total: 7 })
    expect(of(reply('m1', left(names, 30))).m1.unconnected.total).toBe(30)
  })

  it('SRS-23 FR-5.3: unread lists and connected libraries are said once; names are shown as written', () => {
    const payload = { listsUnreadable: true, notRead: [{ source: '/libraries', name: 'A &lt;b>', part: 'all' }, { source: '/project', part: 'tokens' }] }
    expect(of(reply('m1', partial(payload)), reply('m2', partial(payload)))).toEqual({
      m1: { listsUnreadable: true, unreadLibraries: ['A <b>'] },
    })
  })
})

describe('SRS-23 FR-5.2: handed-over replies and many libraries', () => {
  it('SRS-23 AC-13: the searches kept from a handed-over reply count, and a later clean one clears them', () => {
    expect(of({ ...reply('m1'), searchCalls: [partial()] })).toEqual({ m1: { partial: ['this file'] } })
    expect(of({ ...reply('m1', clean), searchCalls: [partial()] })).toEqual({})
  })

  it('SRS-23 FR-5.3: connected libraries beyond the names given are counted', () => {
    const payload = { notRead: [{ source: '/libraries', name: 'A', part: 'all' }], librariesNotReadTotal: 24 }
    expect(of(reply('m1', partial(payload))).m1).toEqual({ unreadLibraries: ['A'], unreadMore: 23 })
  })
})

describe('SRS-23 FR-5.2: only a search that reaches a source clears it', () => {
  const at = (root, name, more = {}) => ({ source: root, name, state: 'may be out of date', ...more })
  const lib = at('/libraries/Acme DS', 'Acme DS', { unchecked: true, checked: 12 })
  const screens = at('/project/pages', 'the screens of this file')
  const comments = at('/project/comments', 'the comments of this file')
  const all = partial({ dirty: [at('/project', 'this file'), screens, comments, lib] })
  const left = (input, toolName = 'grep') => of(reply('m1', all, call({ status: 'complete' }, input, toolName))).m1?.partial ?? []
  const FILE = 'this file'
  const SCREENS = 'the screens of this file'
  const COMMENTS = 'the comments of this file'
  const LIB = 'Acme DS'

  it.each([
    [{ pattern: 'x' }, 'grep', []],
    [{ pattern: 'x', path: '/project' }, 'grep', [LIB]],
    [{ pattern: 'x', path: '/project/components' }, 'grep', [SCREENS, COMMENTS, LIB]],
    [{ pattern: 'x', path: '/project/pages' }, 'grep', [FILE, COMMENTS, LIB]],
    [{ pattern: 'x', path: '/project/comments' }, 'grep', [FILE, SCREENS, LIB]],
    [{ pattern: 'x', path: '/libraries' }, 'grep', [FILE, SCREENS, COMMENTS]],
    [{ pattern: 'x', path: '/libraries/Other' }, 'grep', [FILE, SCREENS, COMMENTS, LIB]],
    [{ pattern: 'x', glob: '/project/comments/**' }, 'grep', [FILE, SCREENS, LIB]],
    [{ pattern: '/libraries/Acme DS/**' }, 'glob', [FILE, SCREENS, COMMENTS]],
    [{ path: '/project/overview.md' }, 'read', [SCREENS, COMMENTS, LIB]],
    [{ path: '/project/pages/Home/Login.md' }, 'read', [FILE, COMMENTS, LIB]],
  ])('%j by %s leaves %j', (input, tool, names) => {
    expect(left(input, tool)).toEqual(names)
  })

  it('a library gives the age of its last check, and one that could not be read is named as not searched', () => {
    expect(of(reply('m1', partial({ dirty: [lib] }))).m1).toEqual({ partial: [LIB], checked: [{ name: LIB, minutes: 12 }] })
    const never = at('/libraries/Kit', 'Kit', { state: 'not read yet', unchecked: true, failed: true })
    expect(of(reply('m1', partial({ dirty: [never] }))).m1).toEqual({ failed: ['Kit'] })
    const running = at('/libraries/Kit', 'Kit', { state: 'still being indexed' })
    expect(of(reply('m1', partial({ dirty: [running] }))).m1).toEqual({ unreadYet: ['Kit'] })
    const comments = at('/project/comments', 'the comments of this file', { state: 'could not be read', failed: true })
    expect(of(reply('m1', partial({ dirty: [comments] }))).m1).toEqual({ failed: ['the comments of this file'] })
  })
})
