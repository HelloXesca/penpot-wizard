import { describe, it, expect, afterEach } from 'vitest'
import { SRS23_PROBE } from '@/plugin/e2eSrs23Probe.js'
import { makeKit } from './srs23TestKit.js'
import { signalChecks, PERSON_EDIT_TEXT, REMOTE_COMMENT_UNDO_TEXT } from '../srs23Signals.js'

const saved = globalThis.penpot
afterEach(() => { globalThis.penpot = saved })

const linesWith = (out, text) => out.detail.split(' || ').filter((l) => l.includes(text))
const marker = 'E2E-srs23-marker'
const fixture = (kit, color = '#000000') => {
  const c = kit.fake.penpot.library.local.createColor()
  c.name = 'E2E-srs23-colour'
  c.color = color
}

describe('SRS-23 AC-3: automatic signal checks', () => {
  it('SRS-23 AC-3: the control is ok when nothing happens', async () => {
    const out = await signalChecks.control(makeKit().ctx)
    expect(out.ok).toBe(true)
    expect(out.detail).toContain('quiet 6000 ms; window 8000 ms')
    expect(out.detail).toContain('contentsave NO (none in 8000 ms)')
  })
  it('SRS-23 AC-3: the control warns on a background save', async () => {
    const kit = makeKit()
    kit.at(8000, () => kit.fake.emit('contentsave'))
    const out = await signalChecks.control(kit.ctx)
    expect(out.warn).toBe(true)
    expect(out.detail).toContain('BACKGROUND SAVES: 1 saves')
  })
  it('SRS-23 AC-3: scripts give their signals; the no-change script gives none', async () => {
    const kit = makeKit()
    const out = await signalChecks.script(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(linesWith(out, '+400 ms')).toHaveLength(3)
    expect(out.detail).toContain('script, no change: contentsave NO')
    expect(kit.liveShapes()).toEqual([])
  })
  it('SRS-23 AC-3: the shape tools send the tool queries, in order', async () => {
    const kit = makeKit()
    const out = await signalChecks.toolShape(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(linesWith(out, '+400 ms')).toHaveLength(3)
    expect(kit.queries()).toEqual(['DRAW_SHAPE', 'MODIFY_SHAPE', 'DELETE_SHAPE'])
    expect(kit.liveShapes()).toEqual([])
  })
  it('SRS-23 AC-3: no signal is said and warns; a new revn counts as a signal', async () => {
    const silent = await signalChecks.toolShape(makeKit({ saveDelay: null }).ctx)
    expect(silent.warn).toBe(true)
    expect(linesWith(silent, 'NO SIGNAL')).toHaveLength(3)

    let kit
    kit = makeKit({ saveDelay: null, hooks: { reply: (type) => { if (type.endsWith('_SHAPE')) kit.at(kit.clock.t + 100, () => { kit.rev.n += 1 }) } } })
    const out = await signalChecks.toolShape(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(out.detail).toContain('revn 80->81 changed')
  })
  it('SRS-23 AC-3: token set tools', async () => {
    const kit = makeKit()
    const out = await signalChecks.toolTokens(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(kit.queries()).toEqual(['CREATE_TOKENS_SET', 'MODIFY_TOKENS_SET', 'REMOVE_TOKENS_SET'])
    expect(kit.fake.tokenSetsRaw).toEqual([])
  })
  it('SRS-23 AC-3: tokens that cannot be edited are a skip', async () => {
    const out = await signalChecks.toolTokens(makeKit({ fakeOptions: { tokensEditable: false } }).ctx)
    expect(out.skip, out.detail).toBe(true)
  })
  it('SRS-23 AC-3: without the fixture colour nothing is written', async () => {
    const kit = makeKit()
    const out = await signalChecks.toolColour(kit.ctx)
    expect(out.manual).toBe(true)
    expect(out.detail).toContain('E2E-srs23-colour')
    expect(kit.queries()).toEqual([])
  })
  it('SRS-23 AC-3: the fixture colour is changed and back', async () => {
    const kit = makeKit()
    fixture(kit, '#000000')
    const out = await signalChecks.toolColour(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(kit.queries()).toEqual(['MODIFY_LIBRARY_COLOR', 'MODIFY_LIBRARY_COLOR'])
    expect(kit.fake.colorsRaw[0].color).toBe('#000000')
  })
  it('SRS-23 AC-3: the colour is back also when the second case throws', async () => {
    let calls = 0
    const kit = makeKit({ hooks: { reply: (type) => { if (type === 'MODIFY_LIBRARY_COLOR' && ++calls === 2) throw new Error('lost') } } })
    fixture(kit, '#000000')
    const out = await signalChecks.toolColour(kit.ctx)
    expect(out.ok).toBe(false)
    expect(out.detail).toContain('lost')
    expect(String(kit.fake.colorsRaw[0].color).toUpperCase()).toBe('#000000')
  })
  it('SRS-23 AC-3: the new page is removed and the start page reopened; the next check can still write', async () => {
    const kit = makeKit()
    const start = kit.fake.activePageId()
    const out = await signalChecks.toolOtherPage(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(kit.queries()).toEqual(['GET_PAGES', 'CREATE_PAGE', 'OPEN_PAGE', 'DRAW_SHAPE'])
    expect(kit.fake.pages()).toHaveLength(2)
    expect(kit.fake.activePageId()).toBe(start)
    const next = await signalChecks.toolShape(kit.ctx)
    expect(next.ok, next.detail).toBe(true)
  })
  it('SRS-23 AC-3: the page is removed also when the draw fails', async () => {
    const kit = makeKit({ hooks: { reply: (type) => (type === 'DRAW_SHAPE' ? { success: false, message: 'timeout' } : undefined) } })
    const start = kit.fake.activePageId()
    const out = await signalChecks.toolOtherPage(kit.ctx)
    expect(out.ok).toBe(false)
    expect(kit.fake.pages()).toHaveLength(2)
    expect(kit.fake.activePageId()).toBe(start)
  })
  it('SRS-23 AC-3: add-comment is measured and its thread removed', async () => {
    const kit = makeKit()
    const out = await signalChecks.toolComment(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(kit.fake.threads(kit.fake.activePageId())).toEqual([])
    expect(out.detail).not.toContain('E2E-srs23-comment')
  })
  it('SRS-23 AC-3: refused comment permission is manual', async () => {
    const kit = makeKit({ hooks: { reply: (type) => (type === 'ADD_COMMENT' ? { success: false, message: 'allow comments', payload: { permission: 'comment' } } : undefined) } })
    const out = await signalChecks.toolComment(kit.ctx)
    expect(out.manual).toBe(true)
    expect(out.detail).toContain('allow comments')
  })
  it('SRS-23 AC-3: a late setup save is waited for and not counted for the next step', async () => {
    const kit = makeKit({ saveDelay: 9000 })
    let shownAt = null
    kit.ctx.say.mockImplementation((text) => {
      if (shownAt !== null || !text.startsWith('STEP 1')) return
      shownAt = kit.clock.t
      // the person moves the board and Penpot reports nothing for it
      kit.at(kit.clock.t + 1000, () => { kit.fake.record(kit.shapeNamed('E2E-srs23-marker')).x += 1 })
    })
    const out = await signalChecks.personEdit(kit.ctx)
    expect(shownAt).toBeGreaterThanOrEqual(15000) // the save at 9 s, then 6 s of quiet
    expect(out.detail).toContain('NO SIGNAL: step 1')
  })
})

/** The fake "person": acts once, `after` ms after the step text is first shown. */
function person(kit, actions) {
  const done = new Set()
  kit.ctx.say.mockImplementation((text) => {
    const key = Object.keys(actions).find((k) => text.startsWith(k))
    if (!key || done.has(key)) return
    done.add(key)
    kit.at(kit.clock.t + 1000, actions[key])
  })
  return done
}
const edit = (kit, fn, save = true) => () => {
  const id = kit.shapeNamed(marker)
  fn(kit.fake.record(id), id)
  if (save) kit.saveSoon(3000)
}
const remove = (kit) => edit(kit, (r) => { r.removed = true })
const move = (kit, save) => edit(kit, (r) => { r.x += 1 }, save)
const back = (kit, save) => edit(kit, (r) => { r.x -= 1 }, save)

describe('SRS-23 AC-3: edits by a person in this tab', () => {
  it('SRS-23 AC-3: move, undo, delete with saves 3 s later', async () => {
    const kit = makeKit()
    person(kit, { 'STEP 1': move(kit), 'STEP 2': back(kit), 'STEP 3': remove(kit) })
    const out = await signalChecks.personEdit(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(linesWith(out, 'contentsave yes +3')).toHaveLength(3)
    expect(out.detail).toContain('step 2 restored: seen')
    const texts = kit.ctx.say.mock.calls.map((c) => c[0]).filter((t) => !t.includes('waiting'))
    expect(texts).toEqual([PERSON_EDIT_TEXT[1], PERSON_EDIT_TEXT[2], PERSON_EDIT_TEXT[3]])
    expect(kit.liveShapes()).toEqual([])
  })
  it('SRS-23 AC-3: nobody acts: manual, not done, never ok', async () => {
    const kit = makeKit()
    const out = await signalChecks.personEdit(kit.ctx)
    expect(out.manual).toBe(true)
    expect(out.ok).toBeUndefined()
    expect(out.detail).toContain('NOT DONE: step 1, no edit was seen in 120 s')
    expect(kit.liveShapes()).toEqual([])
  })
  it('SRS-23 AC-3: seen but no signal warns', async () => {
    const kit = makeKit()
    person(kit, { 'STEP 1': move(kit, false), 'STEP 2': back(kit), 'STEP 3': remove(kit) })
    const out = await signalChecks.personEdit(kit.ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('NO SIGNAL: step 1, the edit was seen')
  })
  it('SRS-23 AC-3: stop requested is manual', async () => {
    const kit = makeKit()
    kit.ctx.stopRequested = () => true
    const out = await signalChecks.personEdit(kit.ctx)
    expect(out.manual).toBe(true)
    expect(out.detail).toContain('NOT DONE: stopped')
  })
  it('SRS-23 AC-3: deleted in step 1: warn, the rest not run', async () => {
    const kit = makeKit()
    person(kit, { 'STEP 1': remove(kit) })
    const out = await signalChecks.personEdit(kit.ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('expected moved, saw deleted')
    expect(out.detail).toContain('not run')
    expect(kit.ctx.say.mock.calls.some((c) => c[0].startsWith('STEP 2'))).toBe(false)
  })
})

const remoteMove = (kit) => () => {
  kit.fake.record(kit.shapeNamed(marker)).x += 1
  kit.rev.n += 1
}
const users = (kit, list) => Object.defineProperty(kit.fake.penpot, 'activeUsers', { get: () => list, configurable: true })

describe('SRS-23 AC-3: edits from another session', () => {
  it('SRS-23 AC-3: seen with two sessions, no save, new revn in the same read', async () => {
    const kit = makeKit()
    person(kit, { 'REMOTE EDIT': remoteMove(kit) })
    const out = await signalChecks.remoteEdit(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(out.detail).toContain('sessions 2; different user: yes; contentsave NO (none in 20000 ms)')
    expect(out.detail).toContain('same read as the edit: yes')
    expect(kit.liveShapes()).toEqual([])
  })
  it('SRS-23 AC-3: one session is manual', async () => {
    const kit = makeKit()
    users(kit, [kit.fake.user])
    person(kit, { 'REMOTE EDIT': remoteMove(kit) })
    const out = await signalChecks.remoteEdit(kit.ctx)
    expect(out.manual).toBe(true)
    expect(out.detail).toContain('only one session')
  })
  it('SRS-23 AC-3: a selected marker is manual', async () => {
    const kit = makeKit()
    person(kit, {
      'REMOTE EDIT': () => {
        kit.fake.penpot.selection = [kit.fake.penpot.currentPage.getShapeById(kit.shapeNamed(marker))]
        remoteMove(kit)()
      },
    })
    const out = await signalChecks.remoteEdit(kit.ctx)
    expect(out.manual).toBe(true)
    expect(out.detail).toContain('selected in THIS tab')
  })
  it('SRS-23 AC-3: never seen is manual', async () => {
    const out = await signalChecks.remoteEdit(makeKit().ctx)
    expect(out.manual).toBe(true)
    expect(out.detail).toContain('NOT DONE: no edit was seen')
  })
})

const comment = (kit, text, pick = 'addForeignThread') => () => {
  kit.fake[pick](kit.fake.activePageId(), text)
  kit.rev.n += 1
}
const ownComment = (kit) => () => {
  kit.fake.penpot.currentPage.addCommentThread('E2E-srs23-comment', { x: 0, y: 0 })
  kit.rev.n += 1
}

describe('SRS-23 AC-3: a comment from another session', () => {
  it('SRS-23 AC-3: another account: measured, asked to undo, reported when left', async () => {
    const kit = makeKit()
    person(kit, { 'REMOTE COMMENT': comment(kit, 'E2E-srs23-comment') })
    const out = await signalChecks.remoteComment(kit.ctx)
    expect(out.warn, out.detail).toBe(true)
    expect(out.detail).toContain('thread owner is this user: no')
    expect(out.detail).toMatch(/written by the other account is left/)
    expect(kit.ctx.say).toHaveBeenCalledWith(REMOTE_COMMENT_UNDO_TEXT)
    expect(out.detail).not.toContain('Other')
    expect(out.detail).not.toContain('E2E-srs23-comment')
  })
  it('SRS-23 AC-3: undone by the person: ok', async () => {
    const kit = makeKit()
    const page = kit.fake.activePageId()
    person(kit, {
      'REMOTE COMMENT': comment(kit, 'E2E-srs23-comment'),
      UNDO: () => kit.fake.threads(page).splice(0),
    })
    const out = await signalChecks.remoteComment(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
  })
  it('SRS-23 AC-3: our own thread is removed; an unmarked one is left alone', async () => {
    const kit = makeKit()
    const page = kit.fake.activePageId()
    person(kit, {
      'REMOTE COMMENT': () => {
        comment(kit, 'somebody else, private words')()
        kit.at(kit.clock.t + 3000, ownComment(kit))
      },
    })
    const out = await signalChecks.remoteComment(kit.ctx)
    expect(out.ok, out.detail).toBe(true)
    expect(kit.fake.threads(page).map((t) => t.comments[0].content)).toEqual(['somebody else, private words'])
    expect(out.detail).not.toContain('private words')
  })
  it('SRS-23 AC-3: never posted is manual', async () => {
    const out = await signalChecks.remoteComment(makeKit().ctx)
    expect(out.manual).toBe(true)
  })
  it('SRS-23 AC-3: without the probes every check is a skip', async () => {
    for (const run of Object.values(signalChecks)) {
      const kit = makeKit({ hooks: { reply: (type) => (type === SRS23_PROBE.SIGNALS ? { success: false, message: `unknown command: ${type}` } : undefined) } })
      expect((await run(kit.ctx)).skip).toBe(true)
    }
  })
})

describe('SRS-23 AC-3: leftovers, failing reads and names', () => {
  it.each(['personEdit', 'remoteEdit'])('SRS-23 AC-3: %s is manual when a marker board is already there', async (name) => {
    const kit = makeKit()
    kit.fake.penpot.createBoard().name = marker
    const out = await signalChecks[name](kit.ctx)
    expect(out.manual, out.detail).toBe(true)
    expect(out.detail).toContain('Clean up created shapes')
    expect(kit.ctx.say).not.toHaveBeenCalled()
    expect(kit.queries()).not.toContain('DRAW_SHAPE')
    expect(kit.liveShapes()).toEqual([marker])
  })

  const failingReads = (error, permission) => {
    let waiting = false
    let kit
    const reply = async (type, p) => {
      if (type !== SRS23_PROBE.SIGNALS || !p.comments || !waiting) return undefined
      return { success: true, payload: { t: kit.clock.t, total: 0, events: [], revn: 80, shapes: {}, users: null, comments: { error, permission } } }
    }
    kit = makeKit({ hooks: { reply } })
    kit.ctx.say.mockImplementation(() => { waiting = true })
    return kit
  }
  it('SRS-23 AC-3: comment reads that fail while waiting are reported, not "no edit"', async () => {
    const out = await signalChecks.remoteComment(failingReads('backend said "SECRET PAGE" is gone', false).ctx)
    expect(out.ok, out.detail).toBe(false)
    expect(out.detail).toContain('comments could not be read while waiting')
    expect(out.detail).toContain('backend said "..." is gone')
    expect(out.detail).not.toMatch(/no edit was seen|SECRET/)
    const refused = await signalChecks.remoteComment(failingReads('no permission comment:read', true).ctx)
    expect(refused.manual).toBe(true)
    expect(refused.detail).toContain('not allowed to use comments')
  })
  it('SRS-23 AC-3: a library name in a tool refusal does not reach the result', async () => {
    const kit = makeKit({ fakeOptions: { tokensEditable: false } })
    kit.fake.penpot.library.tokensSource = { id: 'other', name: 'SECRET "LIB" TAIL' }
    const out = await signalChecks.toolTokens(kit.ctx)
    expect(out.skip, out.detail).toBe(true)
    expect(out.detail).toContain('Tokens in this file come from the library "..."')
    expect(out.detail).not.toMatch(/SECRET|LIB|TAIL/)
  })
  it('SRS-23 AC-3: a page name in a refused draw does not reach the result', async () => {
    const message = 'Page "SECRET PAGE" is not open. Call open-page first.'
    const kit = makeKit({ hooks: { reply: (type) => (type === 'DRAW_SHAPE' ? { success: false, message } : undefined) } })
    const out = await signalChecks.toolShape(kit.ctx)
    expect(out.detail).toContain('Page "..." is not open')
    expect(out.detail).not.toContain('SECRET')
  })
})
