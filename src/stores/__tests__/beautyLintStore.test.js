// SRS-15 AC-7, AC-8, AC-20: the beauty lint store (FR-5.3, FR-6, FR-7, FR-8, FR-22).
import { causeText } from '@/assets/findingTexts'
import './beautyMemoryStorage'
import { cardOfList } from './cardOfList'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { ClientQueryType, PluginMessageType } from '@/types/types'

const store = await import('@/stores/beautyLintStore')
const { applySelectionMessage, resetCanvasSelection } = await import('@/stores/canvasSelectionStore')
const { $fileSkills } = await import('@/stores/fileSkillsStore')
const { $streamingMessage } = await import('@/stores/streamingMessageStore')
const settings = await import('@/stores/settingsStore')
const { CONTENT_SAVE } = await import('@/utils/beautyEvents')
const { setOld, setType, setAll } = await import('./guardrailsTestKit')
const { lintRuleIds } = await import('@/utils/guardrailRouting')

const F = (key, extra = {}) => ({
  key, rule: 'B-1', level: 'warning', shapes: [{ id: `s-${key}`, name: 'Buy' }], container: { id: `c-${key}`, name: 'Button' },
  owner: { id: 'u1', name: 'Button', role: 'button', path: ['Home', 'Button'] }, measured: {}, excess: 1, message: 'm', fix: { text: 'f' }, ...extra,
})
const unit = (over = {}) => ({ id: 'u1', name: 'Button', role: 'button', path: ['Home', 'Button'], pathIds: ['p', 'u1'], parentId: null, depth: 1, inScope: true, scores: {}, owned: { warnings: 1, hints: 0 }, below: { warnings: 0, hints: 0 }, ...over })

let findings
let calls
let runner
const reply = (req, over = {}) => ({
  requestId: req.requestId, scope: { kind: 'page', pageId: 'p', pageName: 'Home' }, checked: 3, skipped: {}, findings, units: [unit()],
  truncated: false, dropped: 0, rules: req.rules, present: ['s-k1', 'c-k1', 's-k2', 'c-k2'], ...over,
})
const send = (type, payload) => { calls.push({ type, payload }); return Promise.resolve({ success: true, payload: {} }) }
const post = (type, payload = {}) => window.dispatchEvent(new MessageEvent('message', { data: { type, payload } }))
const settle = (ms = 800) => vi.advanceTimersByTimeAsync(ms)
let seq = 0
const select = (ids) => applySelectionMessage({ seq: ++seq, pageId: 'p', pageName: 'Home', total: ids.length, shapes: ids.map((id) => ({ id, name: id, type: 'rectangle' })) })

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  store.__resetBeautyLint()
  resetCanvasSelection()
  setOld(settings)
  $fileSkills.set({ fileId: 'file1', fileName: '', userName: '', skills: [], readAt: null, status: 'ready', error: null })
  $streamingMessage.set(null)
  findings = [F('k1')]
  calls = []
  runner = vi.fn(async (req) => reply(req))
  store.setLintRunner(runner)
  store.__setBeautyTransport(send)
})
afterEach(() => { store.__resetBeautyLint(); vi.useRealTimers() })

describe('SRS-15 AC-7 triggers (FR-6)', () => {
  it('SRS-15 AC-7 FR-6.1: five triggers within 800 ms give one lint; one 801 ms later gives a second', async () => {
    store.initBeautyLint()
    for (let i = 0; i < 5; i += 1) { post(CONTENT_SAVE); await settle(100) }
    await settle(800)
    expect(runner).toHaveBeenCalledTimes(1)
    post(CONTENT_SAVE)
    await settle(801)
    expect(runner).toHaveBeenCalledTimes(2)
  })

  it('SRS-15 AC-7 FR-6.1: open, selection, page change, save, rollback and turn end each reach the lint', async () => {
    store.initBeautyLint()
    await settle()
    const n = () => runner.mock.calls.length
    expect(n()).toBe(1) // open
    select(['a']); await settle(); expect(n()).toBe(2)
    post(PluginMessageType.PAGE_CHANGE, { pageId: 'p2' }); await settle(); expect(n()).toBe(3)
    post(CONTENT_SAVE); await settle(); expect(n()).toBe(4)
    post(PluginMessageType.FILE_CHANGE, { event: 'contentrollback', shapeIds: [] }); await settle(); expect(n()).toBe(5)
    $streamingMessage.set({ isStreaming: true }); await settle()
    $streamingMessage.set(null); await settle(); expect(n()).toBe(6)
  })

  it('SRS-15 AC-7 FR-6.2: nothing runs during a turn; one lint 800 ms after it ends; a handoff gap runs none', async () => {
    store.initBeautyLint()
    await settle()
    runner.mockClear()
    $streamingMessage.set({ isStreaming: true })
    post(CONTENT_SAVE)
    await settle(2000)
    expect(runner).not.toHaveBeenCalled()
    expect(store.$beautyLint.get().status).toBe('waiting')
    $streamingMessage.set(null)
    await settle(800)
    expect(runner).toHaveBeenCalledTimes(1)
    // a handoff: not streaming for 50 ms, then streaming again
    runner.mockClear()
    $streamingMessage.set({ isStreaming: true }); $streamingMessage.set(null)
    await settle(50)
    $streamingMessage.set({ isStreaming: true })
    await settle(2000)
    expect(runner).not.toHaveBeenCalled()
  })

  it('SRS-15 AC-7 FR-6.4: a page switch during a long read shows no "did not finish" and drops the late answer', async () => {
    for (const end of ['fails', 'answers']) {
      store.__resetBeautyLint()
      let finish
      runner = vi.fn((req) => new Promise((resolve, reject) => { finish = end === 'fails' ? () => reject(new Error('The page changed while it was read')) : () => resolve(reply(req)) }))
      store.setLintRunner(runner)
      store.__setBeautyTransport(send)
      store.initBeautyLint()
      await settle()
      post(PluginMessageType.PAGE_CHANGE, { pageId: 'p2' })
      finish()
      await settle(1)
      expect(store.$beautyLint.get().status, end).not.toBe('failed')
      expect(store.$beautyLint.get().result, end).toBeNull()
    }
  })

  it('SRS-15 AC-7 FR-6.4: a reply for an older request is dropped', async () => {
    const resolvers = []
    runner.mockImplementation((req) => new Promise((resolve) => { const n = resolvers.length; resolvers.push(() => resolve(reply(req, { findings: [F(`k${n}`)] }))) }))
    store.initBeautyLint()
    await settle()
    const first = store.checkAgain()
    const second = store.checkAgain()
    resolvers[2]() // the second request answers first
    resolvers[1]() // then the first (older)
    resolvers[0]()
    await Promise.all([first, second])
    expect(store.$beautyLint.get().result.findings[0].key).toBe('k2')
  })

  it('SRS-15 AC-7 FR-6.6: a failure or a timeout keeps the old result marked old and the log does not count a fix', async () => {
    store.initBeautyLint()
    await settle()
    expect(store.$beautyLint.get().result.findings).toHaveLength(1)
    runner.mockImplementation(async () => { throw new Error('boom') })
    await store.checkAgain()
    expect(store.$beautyLint.get()).toMatchObject({ status: 'failed', old: true })
    expect(store.$beautyLint.get().result.findings).toHaveLength(1)
    runner.mockImplementation(() => new Promise(() => {}))
    const p = store.checkAgain()
    await settle(store.ROW_TIMEOUT_MS + 1)
    await p
    expect(store.$beautyLint.get().status).toBe('failed')
    expect(store.$beautyLogView.get().file['B-1']?.warning.fixed ?? 0).toBe(0)
  })

  it('SRS-15 AC-7 FR-6.6: the same findings twice keep the same result object', async () => {
    store.initBeautyLint()
    await settle()
    const first = store.$beautyLint.get().result
    let results = 0
    const un = store.$beautyLint.listen((v) => { if (v.result !== first) results += 1 })
    await store.checkAgain()
    un()
    expect(store.$beautyLint.get().result).toBe(first)
    expect(results).toBe(0)
  })

  it('SRS-20 AC-5 FR-6.5: the Lint type off, or every lint rule off, triggers no lint; on again, it lints with the running rules', async () => {
    setType(settings, 'lint', false)
    store.initBeautyLint(); await settle()
    expect(runner).not.toHaveBeenCalled()
    setType(settings, 'lint', true); await settle()
    expect(runner).toHaveBeenCalledTimes(1)
    expect(runner.mock.calls[0][0].rules).toEqual(lintRuleIds(settings.$guardrailsV2.get()))
    runner.mockClear()
    setAll(settings, 'show', false); setAll(settings, 'send', false); setAll(settings, 'end', false); await settle()
    post(CONTENT_SAVE); await settle()
    expect(runner).not.toHaveBeenCalled()
  })

  it('SRS-15 AC-7 FR-6.5: no trigger calls the board analyser; only analyseUnit does', async () => {
    const analyser = vi.fn(async () => ({ values: [{ id: 'v', label: 'Contrast', value: '4.5', range: '4.5 to 21', ok: true }] }))
    store.setBoardAnalyser(analyser)
    store.initBeautyLint(); await settle()
    select(['a']); await settle()
    post(CONTENT_SAVE); await settle()
    await store.checkAgain()
    expect(analyser).not.toHaveBeenCalled()
    await store.analyseUnit({ id: 'u1', name: 'Button', role: 'button' })
    expect(analyser).toHaveBeenCalledTimes(1)
    expect(store.$beautyAnalysis.get().u1.status).toBe('done')
  })
})

describe('SRS-15 AC-7 scope and Show (FR-5.3)', () => {
  it('SRS-15 AC-7 FR-5.3: Show sends FOCUS_SHAPES; its own selection echo triggers no lint and keeps the scope; a different selection changes it', async () => {
    store.initBeautyLint(); await settle()
    select(['x']); await settle()
    expect(runner.mock.calls.at(-1)[0].shapeIds).toEqual(['x'])
    runner.mockClear()
    await store.showFinding(findings[0])
    expect(calls[0].type).toBe(ClientQueryType.FOCUS_SHAPES)
    expect(calls[0].payload).toMatchObject({ shapeIds: ['s-k1', 'c-k1'], select: true, zoom: true, fromPanel: true })
    select(['s-k1', 'c-k1']); await settle(2000)
    expect(runner).not.toHaveBeenCalled()
    select(['y']); await settle()
    expect(runner.mock.calls.at(-1)[0].shapeIds).toEqual(['y'])
  })

  it('SRS-15 AC-7 FR-5.3 (D-18): after Show, a later lint (a save) still uses the user scope; a normalised echo (a subset or superset) is still Show\'s', async () => {
    store.initBeautyLint(); await settle()
    select(['x']); await settle()
    await store.showFinding(findings[0])
    select(['s-k1']); await settle(2000) // Penpot dropped the container: a subset, the one echo
    runner.mockClear()
    post(CONTENT_SAVE); await settle()
    expect(runner).toHaveBeenCalledTimes(1)
    expect(runner.mock.calls[0][0].shapeIds).toEqual(['x'])
  })

  it('SRS-15 AC-7 FR-5.3, SRS-44 FR-1.1: the same selection sent again with another number of layers is no click', async () => {
    const board = (layers) => applySelectionMessage({ seq: ++seq, pageId: 'p', pageName: 'Home', total: 2, shapes: ['s-k1', 'c-k1'].map((id) => ({ id, name: id, type: 'board', layers })) })
    store.initBeautyLint(); await settle()
    select(['x']); await settle()
    await store.showFinding(findings[0])
    board(1); await settle(2000) // the echo
    runner.mockClear()
    board(7); await settle(2000) // the agent drew into the board
    expect(runner).not.toHaveBeenCalled()
    post(CONTENT_SAVE); await settle()
    expect(runner.mock.calls.at(-1)[0].shapeIds).toEqual(['x'])
  })

  it('SRS-15 AC-7 FR-5.3: only the first selection after Show is its echo; a later subset is the user\'s and changes the scope', async () => {
    store.initBeautyLint(); await settle()
    select(['x']); await settle()
    await store.showFinding(findings[0])
    select(['s-k1', 'c-k1']); await settle(2000) // the echo
    select(['s-k1']); await settle(2000) // the user clicks one of them: a subset, but not the echo
    runner.mockClear()
    post(CONTENT_SAVE); await settle()
    expect(runner.mock.calls[0][0].shapeIds).toEqual(['s-k1'])
  })

  it('SRS-15 AC-6 FR-5.7: initBeautyLint wires the board analyser, so the Analyse button can appear', async () => {
    expect(store.hasBoardAnalyser()).toBe(false)
    store.initBeautyLint()
    expect(store.hasBoardAnalyser()).toBe(true)
  })

  it('SRS-15 AC-7 FR-6.6: an unchanged lint does not write the storage again', async () => {
    store.initBeautyLint(); await settle()
    const mem = globalThis.localStorage
    const set = vi.spyOn(mem, 'setItem')
    await store.checkAgain()
    await store.checkAgain()
    expect(set).not.toHaveBeenCalled()
    set.mockRestore()
  })

  it('SRS-15 AC-7 FR-5.3: a failed Show says so and counts opened', async () => {
    store.initBeautyLint(); await settle()
    store.__setBeautyTransport(async () => ({ success: false }))
    await store.showFinding(findings[0])
    expect(store.$beautyLint.get().notice).toBe("Couldn't show these shapes. They may have been deleted.")
  })

  it('SRS-15 AC-7 FR-6.4: a selection of deleted shapes falls back to the page', async () => {
    store.initBeautyLint(); await settle()
    runner.mockImplementationOnce(async () => { throw new Error('No shape found for the given ids') })
    select(['gone']); await settle()
    expect(runner.mock.calls.at(-1)[0].scope).toBe('page')
  })
})

describe('SRS-15 AC-7 Ignore (FR-7)', () => {
  it('SRS-15 AC-7 FR-7.1: ignoring hides the finding, a new key shows it again, the entry survives a reload and stays with its file', async () => {
    store.initBeautyLint(); await settle()
    expect(store.$beautyView.get().warnings).toHaveLength(1)
    store.ignoreFinding(findings[0], 'not-a-problem')
    expect(store.$beautyView.get().warnings).toHaveLength(0)
    expect(store.$beautyView.get().ignored[0].ignoredReason).toBe('not-a-problem')
    findings = [F('k2')] // the shape moved: a new key
    await store.checkAgain()
    expect(store.$beautyView.get().warnings).toHaveLength(1)
    store.__reloadBeautyFile('file1')
    expect(Object.keys(store.$beautyFile.get().ignored)).toEqual(['k1'])
    store.__reloadBeautyFile('file2')
    expect(store.$beautyFile.get().ignored).toEqual({})
    store.__reloadBeautyFile('file1')
    store.restoreIgnored('k1')
    expect(store.$beautyFile.get().ignored).toEqual({})
  })

  it('SRS-15 AC-7 FR-7.3: the 501st ignored entry drops the oldest', () => {
    for (let i = 0; i < 501; i += 1) store.ignoreFinding(F(`i${i}`), 'hide')
    const keys = Object.keys(store.$beautyFile.get().ignored)
    expect(keys).toHaveLength(500)
    expect(keys[0]).toBe('i1')
  })
})

describe('SRS-15 AC-8 the log through the store (FR-8)', () => {
  it('SRS-15 AC-8 FR-8.1: shown once, ignored by reason, opened on Show, fixed when the finding goes', async () => {
    store.initBeautyLint(); await settle()
    const c = () => store.$beautyLogView.get().file['B-1'].warning
    expect(c().shown).toBe(1)
    await store.checkAgain()
    expect(c().shown).toBe(1)
    await store.showFinding(findings[0])
    expect(c().opened).toBe(1)
    findings = []
    await store.checkAgain()
    expect(c().fixed).toBe(1)
    store.ignoreFinding(F('k5'), 'hide'); store.ignoreFinding(F('k6'), 'not-a-problem')
    expect(c().ignoredHide).toBe(1)
    expect(c().ignoredNotProblem).toBe(1)
    expect(store.$beautyLogView.get().total['B-1'].warning.shown).toBe(1)
  })

  it('SRS-15 AC-8 FR-8.1: a finding that went because its shape was deleted is not counted as fixed', async () => {
    store.initBeautyLint(); await settle()
    findings = []
    runner.mockImplementation(async (req) => reply(req, { present: [] }))
    await store.checkAgain()
    expect(store.$beautyLogView.get().file['B-1'].warning.fixed).toBe(0)
  })

  it('SRS-15 AC-8 FR-8.2: Reset clears the counts and keeps the ignores', async () => {
    store.initBeautyLint(); await settle()
    store.ignoreFinding(findings[0], 'hide')
    store.resetLog()
    expect(store.$beautyLogView.get().file).toEqual({})
    expect(Object.keys(store.$beautyFile.get().ignored)).toEqual(['k1'])
  })
})

describe('SRS-15 AC-20 suggestions given and dismissed (FR-22)', () => {
  it('SRS-15 AC-20 FR-22.1: only keys given in this conversation can be dismissed; the reason is cleaned; the log counts', () => {
    const f = F('k1')
    expect(store.dismissSuggestion({ key: 'k1', reason: 'r', conversationId: 'c1' })).toMatchObject({ ok: false, error: 'unknown-key' })
    store.recordGiven('c1', [f], { agentId: 'drawer' })
    store.recordGiven('c1', [f], { agentId: 'drawer' })
    expect(store.dismissSuggestion({ key: 'k1', reason: 'a\nb', conversationId: 'c2' }).ok).toBe(false)
    expect(store.dismissSuggestion({ key: 'k1', reason: 'a\nb<x>', conversationId: 'c1', agentId: 'drawer' }).ok).toBe(true)
    expect(store.dismissSuggestion({ key: 'k1', reason: 'again', conversationId: 'c1' }).ok).toBe(true)
    expect(store.$beautyFile.get().dismissed.k1.reason).toBe('a b\u2039x\u203a')
    const c = store.$beautyLogView.get().file['B-1'].warning
    expect(c.suggested).toBe(1)
    expect(c.dismissedByAgent).toBe(1)
    store.restoreDismissed('k1')
    expect(store.$beautyLogView.get().file['B-1'].warning.restoredByUser).toBe(1)
    expect(store.$beautyFile.get().dismissed).toEqual({})
  })

  it('SRS-15 AC-20 FR-22.2: a dismissed finding leaves the warnings and shows under "dismissed" with its reason', async () => {
    store.initBeautyLint(); await settle()
    store.recordGiven('c1', [findings[0]], {})
    store.dismissSuggestion({ key: 'k1', reason: 'on purpose', conversationId: 'c1' })
    const v = store.$beautyView.get()
    expect(v.warnings).toHaveLength(0)
    expect(v.dismissed[0].dismissReason).toBe('on purpose')
  })

  it('SRS-15 AC-20 FR-22.4: a finding given to the agent that is gone after the turn counts as fixed by the agent', async () => {
    store.initBeautyLint(); await settle()
    store.recordGiven('c1', [findings[0]], {})
    expect(store.givenThisMessage()).toEqual(['k1'])
    store.resetGivenForMessage()
    expect(store.givenThisMessage()).toEqual([])
    findings = []
    await store.checkAgain()
    expect(store.$beautyLogView.get().file['B-1'].warning.fixedByAgent).toBe(1)
  })
})

describe('SRS-16 AC-9 FR-9.5 lintNow withTree', () => {
  it('SRS-16 AC-9 FR-9.5: lintNow passes withTree to the runner only when true; the row lint never asks', async () => {
    await store.lintNow({ scope: 'page' })
    expect('withTree' in runner.mock.calls[0][0]).toBe(false)
    await store.lintNow({ scope: 'page', withTree: false })
    expect('withTree' in runner.mock.calls[1][0]).toBe(false)
    await store.lintNow({ shapeIds: ['a'], withTree: true })
    expect(runner.mock.calls[2][0]).toMatchObject({ shapeIds: ['a'], withTree: true })
    runner.mockClear()
    store.initBeautyLint(); await settle()
    await store.checkAgain()
    expect(runner).toHaveBeenCalled()
    for (const c of runner.mock.calls) expect('withTree' in c[0]).toBe(false)
  })
})

describe('SRS-16 AC-9 FR-9.5 judgements given, dismissed and restored', () => {
  const J = (key = 'jabc1', over = {}) => ({
    key, rule: 'J:focal_point', level: 'judge', shapes: [{ id: 'screen' }], label: 'Looks wrong, Home: no clear focal point (focal point 0.12, competing elements 0.88)', ...over,
  })

  it('SRS-16 AC-9 FR-9.5: a given j key is dismissed with its rule, level, reason and label; counted under J:focal_point.judge', () => {
    store.recordGiven('c1', [J()], { agentId: 'drawer' })
    expect(store.dismissSuggestion({ key: 'jabc1', reason: 'the logo is the focal point', conversationId: 'c1', agentId: 'drawer' }).ok).toBe(true)
    expect(store.$beautyFile.get().dismissed.jabc1).toMatchObject({
      rule: 'J:focal_point', level: 'judge', reason: 'the logo is the focal point', label: expect.stringContaining('no clear focal point'),
    })
    const c = store.$beautyLogView.get().file['J:focal_point']
    expect(c.judge).toMatchObject({ suggested: 1, dismissedByAgent: 1 })
    expect(c.warning).toBeUndefined()
  })

  it('SRS-16 AC-9 FR-9.5: a j key and a k key that were not given are refused, naming both blocks; nothing is written', () => {
    for (const key of ['jnope', 'knope']) {
      const r = store.dismissSuggestion({ key, reason: 'r', conversationId: 'c1' })
      expect(r).toMatchObject({ ok: false, error: 'unknown-key' })
      expect(r.message).toContain('<beauty-suggestions> or <beauty-judgements> block')
    }
    expect(store.$beautyFile.get().dismissed).toEqual({})
    expect(store.$beautyLogView.get().file).toEqual({})
  })

  it('SRS-16 AC-9 FR-9.5: asNote records the key as given but not as given in this message', () => {
    store.recordGiven('c1', [F('k1')], { asNote: true })
    expect(store.wasGiven('c1', 'k1')).toBe(true)
    expect(store.givenThisMessage()).toEqual([])
    store.recordGiven('c1', [F('k2')])
    expect(store.givenThisMessage()).toEqual(['k2'])
    expect(store.dismissSuggestion({ key: 'k1', reason: 'r', conversationId: 'c1' }).ok).toBe(true)
  })

  it('SRS-16 AC-9 FR-9.5: after a reload the dismissed j key is back with its label, and dismissing it again is refused until it is given again', () => {
    store.__reloadBeautyFile('file1')
    store.recordGiven('c1', [J()], {})
    store.dismissSuggestion({ key: 'jabc1', reason: 'r', conversationId: 'c1' })
    expect(JSON.parse(localStorage.getItem('beautyLint:file:file1')).dismissed[0]).toHaveLength(7)
    store.__resetBeautyLint() // a page reload: the given map is gone, the file's storage stays
    store.__reloadBeautyFile('file1')
    expect(store.$beautyFile.get().dismissed.jabc1).toMatchObject({ rule: 'J:focal_point', level: 'judge', label: expect.stringContaining('Looks wrong') })
    expect(store.dismissSuggestion({ key: 'jabc1', reason: 'r', conversationId: 'c1' })).toMatchObject({ ok: false, error: 'unknown-key' })
    store.recordGiven('c1', [J()], {})
    expect(store.dismissSuggestion({ key: 'jabc1', reason: 'r', conversationId: 'c1' }).ok).toBe(true)
  })

  it('SRS-16 AC-9 FR-9.5: old data with six elements loads unchanged', () => {
    store.__reloadBeautyFile('file1')
    store.recordGiven('c1', [F('k1')], {})
    store.dismissSuggestion({ key: 'k1', reason: 'r', conversationId: 'c1' })
    const stored = JSON.parse(localStorage.getItem('beautyLint:file:file1'))
    expect(stored.dismissed[0]).toHaveLength(6)
    store.__reloadBeautyFile('file1')
    expect('label' in store.$beautyFile.get().dismissed.k1).toBe(false)
  })

  // changed by SRS-24 FR-11.1, FR-12.2: a dismissed judgement is listed on its AI review card, not in the list
  it('SRS-16 AC-9 FR-9.5: a dismissed judgement is kept with its label and reason, is not in the list, and Restore removes it and counts it', async () => {
    store.initBeautyLint(); await settle()
    store.recordGiven('c1', [J()], {})
    store.dismissSuggestion({ key: 'jabc1', reason: 'on purpose', conversationId: 'c1' })
    expect(store.$beautyFile.get().dismissed.jabc1).toMatchObject({ rule: 'J:focal_point', level: 'judge', reason: 'on purpose' })
    expect(store.$beautyView.get().dismissed).toEqual([])
    store.restoreDismissed('jabc1')
    expect(store.$beautyFile.get().dismissed).toEqual({})
    expect(store.$beautyLogView.get().file['J:focal_point'].judge.restoredByUser).toBe(1)
  })

  it('SRS-16 AC-9 FR-9.5: own judgements and notes do not touch the SRS-15 counters or the pending findings', async () => {
    store.initBeautyLint(); await settle()
    store.recordGiven('c1', [J('jabc3')], {})
    store.recordGiven('c1', [F('k1')], { asNote: true })
    expect(store.wasGiven('c1', 'jabc3')).toBe(true)
    expect(store.wasGiven('c1', 'k1')).toBe(true)
    const log = store.$beautyLogView.get().file
    expect(log['J:focal_point'].judge.suggested).toBe(1)
    expect(log['B-1']?.warning?.suggested ?? 0).toBe(0)
    // nothing pending: the next lint without the finding does not count it as fixed by the agent
    findings = []
    await store.checkAgain()
    expect(store.$beautyLogView.get().file['B-1']?.warning?.fixedByAgent ?? 0).toBe(0)
    // a normal record still counts and is judged
    findings = [F('k2')]
    await store.checkAgain()
    store.recordGiven('c1', [F('k2')], {})
    expect(store.$beautyLogView.get().file['B-1'].warning.suggested).toBe(1)
    findings = []
    await store.checkAgain()
    expect(store.$beautyLogView.get().file['B-1'].warning.fixedByAgent).toBe(1)
  })

  it('SRS-16 AC-9 FR-9.5: a note that is later given for real is counted and judged then', async () => {
    store.initBeautyLint(); await settle()
    findings = [F('k1')]
    await store.checkAgain()
    store.recordGiven('c1', [F('k1')], { asNote: true })
    expect(store.$beautyLogView.get().file['B-1']?.warning?.suggested ?? 0).toBe(0)
    store.recordGiven('c1', [F('k1')])
    expect(store.$beautyLogView.get().file['B-1'].warning.suggested).toBe(1)
    store.recordGiven('c1', [F('k1')])
    expect(store.$beautyLogView.get().file['B-1'].warning.suggested).toBe(1)
    findings = []
    await store.checkAgain()
    expect(store.$beautyLogView.get().file['B-1'].warning.fixedByAgent).toBe(1)
  })
})

// ---------------------------------------------------------------- SRS-24: Opinion findings in the list
const { QUESTION_SET } = await import('@/assets/judgeQuestions')
const { breakerRow, pairRow, runOf, judged } = await import('@/utils/__tests__/judgeBlockFixtures')
const { emptyGuardrailsV2, withLevelSwitch, withTypeOn } = await import('@/utils/guardrailSettings')

describe('SRS-24 AC-15, AC-16 Opinion findings in the list (FR-6.5 to FR-6.9)', () => {
  const structure = () => runOf({ pairs: [pairRow('structure', 0.2, 0.9)] })
  const record = (run = structure(), over = {}) => store.recordOpinionRun({
    run, screen: { id: 'A', name: 'Screen A' }, pageId: 'p', fingerprint: 'fp1', startedAt: Date.now(), ...over,
  })
  const view = () => store.$beautyView.get()
  const card = () => cardOfList(store.$opinionList.get(), { file: store.$beautyFile.get(), v2: settings.$guardrailsV2.get() })
  const off = (v2, id, level, col) => withLevelSwitch(v2, id, level, col, false)

  beforeEach(() => {
    settings.$guardrailsV2.set(emptyGuardrailsV2())
    store.__reloadBeautyFile('f24')
    vi.setSystemTime(1000)
  })

  it('SRS-24 AC-16, AC-47: an Opinion finding is on the card without a lint result and never in the list; none with Opinion off', () => {
    record()
    expect(card().cards.map((f) => f.name)).toEqual(['Unclear structure'])
    expect([view().counts, view().warnings]).toEqual([{ issues: 0, warnings: 0, hints: 0 }, []])
    settings.$guardrailsV2.set(withTypeOn(emptyGuardrailsV2(), 'opinion', false))
    expect([card().cards, card().emptyText]).toEqual([[], '1 finding is hidden by your Guardrails settings.'])
    settings.$guardrailsV2.set(off(emptyGuardrailsV2(), 'J:structure', 'warning', 'show'))
    expect(card().cards).toEqual([])
  })

  it('SRS-24 AC-15, AC-46: an ignored finding stays ignored after an edit, a new run and a reload; Restore brings it back', () => {
    record()
    store.ignoreFinding(card().cards[0], 'not-a-problem')
    expect(card().cards).toEqual([])
    expect(card().ignored.map((f) => [f.key, f.ignoredReason])).toEqual([[card().ignored[0].key, 'not-a-problem']])
    expect(view().ignored).toEqual([])
    record(structure(), { fingerprint: 'fp2' })
    expect(card().cards).toEqual([])
    store.__reloadBeautyFile('f24')
    expect(card().ignored[0]).toMatchObject({ name: 'Unclear structure', owner: { path: ['Screen A'] } })
    store.restoreIgnored(card().ignored[0].ignoreKey)
    expect(card().ignored).toEqual([])
    expect(card().cards).toHaveLength(1)
  })

  it('SRS-24 AC-15, FR-12.2: a dismissed judgement leaves the card and is listed there with the rule name, not its id', () => {
    record()
    const { key } = card().cards[0]
    store.$beautyFile.set({ ...store.$beautyFile.get(), dismissed: { [key]: { rule: 'J:structure', level: 'judge', reason: 'r', at: 1 } } })
    expect(card().cards).toEqual([])
    expect(card().dismissed[0].name).toBe('Unclear structure')
    expect(view().dismissed).toEqual([])
    store.restoreDismissed(key)
    expect(card().cards).toHaveLength(1)
  })

  it('SRS-24 AC-15: a save makes entries out of date, also one that arrives during a run', () => {
    const entry = () => Object.values(store.$opinionList.get().items)[0]
    store.initBeautyLint()
    record()
    expect(entry().stale).toBe(false)
    const startedAt = Date.now()
    vi.setSystemTime(2000)
    post(CONTENT_SAVE)
    expect(entry().stale).toBe(true)
    record(structure(), { startedAt })
    expect(entry().stale).toBe(true)
    vi.setSystemTime(3000)
    record()
    expect(entry().stale).toBe(false)
    post(PluginMessageType.FILE_CHANGE, { event: 'restore' })
    expect(entry().stale).toBe(true)
  })

  it('SRS-24 AC-15: an entry keeps its page; another file and a file change clear the opinions', async () => {
    const pages = () => Object.values(store.$opinionList.get().items).map((e) => e.pageId)
    store.initBeautyLint()
    record()
    post(PluginMessageType.PAGE_CHANGE, { pageId: 'p2' })
    expect(pages()).toEqual(['p'])
    $fileSkills.set({ ...$fileSkills.get(), fileId: 'file2' })
    expect(pages()).toEqual([])
    record()
    post(PluginMessageType.FILE_CHANGE, { event: 'filechange' })
    expect(pages()).toEqual([])
  })

  it('SRS-24 AC-15: a confirmed hint is one card, a Warning, else a Hint by the Show me switches', async () => {
    const yes = judged({ rule: 'B-7', level: 'hint', over: { key: 'k1' } })
    findings = [F('k1', { rule: 'B-7', level: 'hint' })]
    const shown = (v2) => {
      settings.$guardrailsV2.set(v2)
      return [view().warnings.length, view().hints.length]
    }
    const hintOn = withLevelSwitch(emptyGuardrailsV2(), 'B-7', 'hint', 'show', true)
    settings.$guardrailsV2.set(hintOn)
    await store.checkAgain()
    record(runOf({ entries: [yes] }))
    expect(shown(hintOn)).toEqual([1, 0])
    expect(view().warnings[0]).toMatchObject({ key: 'k1', level: 'hint', shownLevel: 'warning', confirmed: true })
    expect(shown(off(hintOn, 'B-7', 'warning', 'show'))).toEqual([0, 1])
    expect(shown(off(off(hintOn, 'B-7', 'warning', 'show'), 'B-7', 'hint', 'show'))).toEqual([0, 0])
    expect(shown(withTypeOn(hintOn, 'opinion', false))).toEqual([0, 1])
    expect(shown(hintOn)).toEqual([1, 0])
    findings = []
    await store.checkAgain()
    expect(shown(hintOn)).toEqual([0, 0])
  })

  it('SRS-24 AC-15, FR-11.5: a pair that the agent gets folded into a confirmed line keeps its own card; the list has the line only', async () => {
    const yes = judged({ rule: 'B-7', level: 'hint', over: { key: 'k1' } })
    findings = [F('k1', { rule: 'B-7', level: 'hint' })]
    await store.checkAgain()
    record(runOf({ entries: [yes], pairs: [pairRow('structure', 0.2, 0.9)] }))
    expect(view().warnings.map((f) => f.rule)).toEqual(['B-7'])
    expect(card().cards.map((f) => f.rule)).toEqual(['J:structure'])
  })

  it('SRS-24 AC-15, FR-6.9: Check again lints only and leaves the entries', async () => {
    record(runOf({ breakers: [breakerRow('clash', 0.9)], version: QUESTION_SET.version }))
    const before = store.$opinionList.get()
    await store.checkAgain()
    expect(runner).toHaveBeenCalledTimes(1)
    expect(store.$opinionList.get()).toBe(before)
    expect(card().cards.map((c) => c.level)).toEqual(['issue'])
  })

  it('SRS-24 AC-15 FR-6.7: a confirmation goes when the finding is gone from a whole page lint, so it returns as a Hint', async () => {
    const hint = () => F('k1', { rule: 'B-7', level: 'hint' })
    settings.$guardrailsV2.set(withLevelSwitch(emptyGuardrailsV2(), 'B-7', 'hint', 'show', true))
    findings = [hint()]
    store.initBeautyLint()
    await settle()
    record(runOf({ entries: [judged({ rule: 'B-7', level: 'hint', over: { key: 'k1' } })] }))
    const confirmed = () => Object.keys(store.$opinionList.get().confirmed)
    findings = []
    const lint = async (over) => {
      runner.mockImplementationOnce(async (req) => reply(req, over))
      await store.checkAgain()
    }
    // a lint that could not have returned the finding removes nothing
    await lint({ truncated: true })
    await lint({ dropped: 3 })
    await lint({ scope: { kind: 'page', pageId: 'p2', pageName: 'Other' } })
    await lint({ rules: ['B-1'] })
    select(['a'])
    await settle()
    expect(store.$beautyLint.get().result.scope.kind).toBe('selection')
    expect(confirmed()).toEqual(['k1'])
    select([])
    await settle()
    expect(confirmed()).toEqual([])
    findings = [hint()]
    await store.checkAgain()
    expect(view().warnings).toEqual([])
    expect(view().hints.map((f) => [f.key, f.confirmed])).toEqual([['k1', undefined]])
  })
})

describe('SRS-24 AC-19, AC-12 the impact of lint findings in the store', () => {
  const impacts = (level, over = {}) => [{ unitId: 'u1', rule: 'B-7', subject: 'B-7', answered: true, level, keys: ['k2'], ...over }]
  const record = (level, over) => store.recordOpinionRun({
    run: { ...runOf({}), impacts: impacts(level, over) }, screen: { id: 'A', name: 'Screen A' }, pageId: 'p', fingerprint: 'fp1', startedAt: Date.now(),
  })
  const view = () => store.$beautyView.get()
  const keys = (cards) => cards.map((f) => f.key)

  beforeEach(async () => {
    settings.$guardrailsV2.set(withLevelSwitch(emptyGuardrailsV2(), 'B-7', 'hint', 'show', true))
    store.__reloadBeautyFile('f24')
    findings = ['k1', 'k2', 'k3', 'k4'].map((k) => F(k, { rule: 'B-7', ...(k === 'k4' ? { level: 'hint' } : {}) }))
    await store.checkAgain()
  })

  it('SRS-24 AC-12 FR-4.6: High moves to the top of its level, also in the unit tree; counts stay', () => {
    const before = view()
    record('medium')
    expect(keys(view().warnings)).toEqual(['k1', 'k2', 'k3'])
    record('low')
    expect(keys(view().warnings)).toEqual(['k1', 'k2', 'k3'])
    record('high')
    expect(keys(view().warnings)).toEqual(['k2', 'k1', 'k3'])
    expect(view().warnings[0].impact).toBe('high')
    expect('impact' in view().warnings[1]).toBe(false)
    expect(keys(view().tree[0].findings)).toEqual(['k2', 'k1', 'k3', 'k4'])
    expect(view().counts).toEqual(before.counts)
    expect(view().ignored).toEqual(before.ignored)
    expect(view().dismissed).toEqual(before.dismissed)
    record('high', { keys: ['k4'] })
    expect(keys(view().hints)).toEqual(['k4'])
    expect(keys(view().warnings)).toEqual(['k1', 'k2', 'k3'])
  })

  it('SRS-24 AC-19 FR-4.7: a page change keeps it, another file and a file change clear it, nothing is saved', async () => {
    store.initBeautyLint()
    record('high')
    expect(store.impactOfFinding({ key: 'k2' })).toBe('high')
    store.ignoreFinding(view().warnings.at(-1), 'hide')
    expect(localStorage.getItem('beautyLint:file:f24')).not.toContain('impacts')
    post(PluginMessageType.PAGE_CHANGE, { pageId: 'p2' })
    expect(store.impactOfFinding({ key: 'k2' })).toBe('high')
    post(PluginMessageType.FILE_CHANGE, { event: 'filechange' })
    expect(store.impactOfFinding({ key: 'k2' })).toBeNull()
    record('high')
    $fileSkills.set({ ...$fileSkills.get(), fileId: 'file9' })
    expect(store.impactOfFinding({ key: 'k2' })).toBeNull()
  })

  it('SRS-24 AC-18: countImpact counts lint rules under their level and refuses the rest', () => {
    store.countImpact([['B-1', 'warning', 'impactHigh', 1], ['J:clash', 'warning', 'impactHigh', 1], ['B-1', 'warning', 'shown', 5], ['B-1', 'warning', 'impactLow', 0]])
    const { file } = store.$beautyLogView.get()
    expect(file['B-1'].warning.impactHigh).toBe(1)
    expect(file['B-1'].warning.impactLow ?? 0).toBe(0)
    expect(file['J:clash']).toBeUndefined()
  })
})

describe('SRS-24 AC-14 a dismissed judgement keeps the name of its screen', () => {
  const item = { key: 'jxyz1', own: true, rule: 'J:structure', unitId: 'screen', outcome: 'perceptual', path: ['Checkout'], text: 'the structure is unclear (structure 0.4 of 3)' }

  it('SRS-24 AC-14 FR-6.2: the name of the screen is kept with the dismissal, also after a reload; an older record has none', async () => {
    const { givenRecord } = await import('@/utils/judgeBlock')
    store.__reloadBeautyFile('f24')
    store.recordGiven('c1', [givenRecord(item)])
    store.dismissSuggestion({ key: 'jxyz1', reason: 'meant', conversationId: 'c1' })
    const kept = () => store.$beautyFile.get().dismissed.jxyz1
    expect(kept().screen).toBe('Checkout')
    store.__reloadBeautyFile('f24')
    expect(kept().screen).toBe('Checkout')
  })
})

describe('SRS-24 AC-27, AC-32 the first look in the list', () => {
  const entry = (question, over = {}) => {
    const screenId = over.screenId ?? 'u1'
    return {
      id: `${screenId}|${question}`, key: `j${question}${screenId}`, ignoreKey: `J:${question}@${screenId}`, rule: `J:${question}`, question,
      outcome: 'perceptual', level: 'warning', screenId, screenName: 'Home', pageId: 'p', at: 1, stale: false, ...over,
    }
  }
  const info = (screenId, pageId) => ({ screenId, screenName: screenId, pageId, lines: ['Judged as: a form.'], at: 1 })
  const state = (entries, extra = {}) => ({ pageId: 'p', items: Object.fromEntries(entries.map((e) => [e.id, e])), confirmed: {}, impacts: {}, info: {}, ...extra })
  const view = (opinion, ignored = {}, v2 = emptyGuardrailsV2(), screenId = null) => cardOfList(opinion, { file: { ignored, dismissed: {} }, v2, screenId })
  const rulesOf = (v) => [...v.cards, ...v.hints].map((c) => c.rule).sort()

  it('SRS-24 AC-27: one fault is one card per screen; a hidden host merges nothing', () => {
    const overlap = entry('overlap', { outcome: 'breaker', level: 'issue' })
    const cut = entry('cut_off')
    expect(rulesOf(view(state([overlap, cut])))).toEqual(['J:overlap'])
    expect(rulesOf(view(state([overlap, cut]), { 'J:overlap@u1': { rule: 'J:overlap', level: 'issue', reason: 'hide', at: 1 } }))).toEqual(['J:cut_off'])
    const off = withLevelSwitch(emptyGuardrailsV2(), 'J:overlap', 'issue', 'show', false)
    expect(rulesOf(view(state([overlap, cut]), {}, off))).toEqual(['J:cut_off'])
    const two = state([overlap, entry('cut_off', { screenId: 'u2' })])
    expect([...rulesOf(view(two, {}, emptyGuardrailsV2(), 'u1')), ...rulesOf(view(two, {}, emptyGuardrailsV2(), 'u2'))]).toEqual(['J:overlap', 'J:cut_off'])
  })

  it('SRS-24 AC-27: the card of the focal point takes the What and the Try of the main action', () => {
    const [card] = view(state([entry('focal_point'), entry('main_action', { option: 'several_compete' })])).cards
    expect(card).toMatchObject({ rule: 'J:focal_point', message: 'Several actions look equally important', fix: { text: 'Keep one main button and calm the others' } })
  })

  it('SRS-24 AC-32, AC-47: the view has no info, no loose and no opinion card; the card holds the lines while Opinion findings show', () => {
    const s = state([entry('structure')], { info: { u1: info('u1', 'p') } })
    const list = store.buildView({ result: null }, { ignored: {}, dismissed: {} }, emptyGuardrailsV2(), s)
    expect([list.info, list.loose, list.issues, list.warnings, list.hints]).toEqual([undefined, undefined, [], [], []])
    const lines = (v2) => cardOfList(s, { file: { ignored: {}, dismissed: {} }, v2, info: s.info.u1.lines }).info
    expect(lines(emptyGuardrailsV2())).toEqual(['Judged as: a form.'])
    expect(lines(withTypeOn(emptyGuardrailsV2(), 'opinion', false))).toEqual([])
  })
})

describe('SRS-24 AC-12, AC-15, AC-27 Opinion cards with what the follow-up found', () => {
  const PLACE = { id: 'p1', name: 'Pro', path: ['Plans', 'Pro'] }
  const detail = (over = {}) => ({ cause: null, place: PLACE, whole: false, impact: null, sharper: false, ...over })
  const look = (id, d) => ({ id, type: 'noul', judge0: 'flags', judge: 'flags', answered: true, outcome: 'perceptual', answer: { type: 'noul', p: 0.9 }, detail: d })
  const record = (run) => store.recordOpinionRun({ run, screen: { id: 'A', name: 'Screen A' }, pageId: 'p', fingerprint: 'fp1', startedAt: Date.now() })
  const view = () => cardOfList(store.$opinionList.get(), { file: store.$beautyFile.get(), v2: settings.$guardrailsV2.get() })
  const notice = () => store.$beautyLint.get().notice

  beforeEach(() => {
    settings.$guardrailsV2.set(emptyGuardrailsV2())
    store.__reloadBeautyFile('f24p6')
  })

  it('SRS-24 AC-15 FR-6.5: Show goes to the place; a place that is gone falls back to the screen with a notice', async () => {
    record(runOf({ pairs: [{ ...pairRow('structure', 0.2, 0.9), detail: detail() }] }))
    const [card] = view().cards
    const shown = () => calls.filter((c) => c.type === ClientQueryType.FOCUS_SHAPES).map((c) => c.payload.shapeIds)
    await store.showFinding(card)
    expect(shown()).toEqual([['p1']])
    calls = []
    const reply = (gone, message) => (type, payload) => { calls.push({ type, payload }); return Promise.resolve(payload.shapeIds[0] === gone ? { success: false, message } : { success: true }) }
    store.__setBeautyTransport(reply('p1', 'Shapes not found: p1.'))
    runner.mockClear()
    expect(await store.showFinding(card)).toBe(true)
    expect(shown()).toEqual([['p1'], ['A']])
    expect(notice()).toBe('That part is no longer there. Showing the screen.')
    await settle(2000)
    expect(runner).not.toHaveBeenCalled()
    // any other failure is the usual one of Show: no second call and no word about the part
    calls = []
    store.__setBeautyTransport(reply('p1', 'The plugin did not answer in time.'))
    expect(await store.showFinding(card)).toBe(false)
    expect(shown()).toEqual([['p1']])
    expect(notice()).toBe("Couldn't show these shapes. They may have been deleted.")
    calls = []
    store.__setBeautyTransport((type, payload) => { calls.push({ type, payload }); return Promise.reject(new Error('gone')) })
    expect(await store.showFinding(card)).toBe(false)
    expect(notice()).toBe("Couldn't show these shapes. They may have been deleted.")
  })

  it('SRS-24 AC-15: Ignore and Restore of a card with a place go by screen and question', () => {
    record(runOf({ pairs: [{ ...pairRow('structure', 0.2, 0.9), detail: detail() }] }))
    store.ignoreFinding(view().cards[0], 'not-a-problem')
    expect(view().cards).toEqual([])
    expect(view().ignored.map((f) => f.ignoreKey)).toEqual(['J:structure@A'])
    store.restoreIgnored('J:structure@A')
    expect(view().cards[0].place).toEqual({ id: 'p1', name: 'Pro' })
  })

  it('SRS-24 AC-12: a High Opinion Warning is first among the Warnings', () => {
    record(runOf({ pairs: [pairRow('structure', 0.2, 0.9), { ...pairRow('similarity', 0.2, 0.9), detail: detail({ impact: 'high' }) }] }))
    expect(view().cards.map((f) => f.rule)).toEqual(['J:similarity', 'J:structure'])
    expect(view().countText).toBe('2 warnings')
  })

  it('SRS-24 AC-27 FR-9.7: the words of main_action never replace a known cause of focal_point', () => {
    const main = { ...look('main_action', detail()), option: 'hard_to_find' }
    const focal = (cause) => ({ ...pairRow('focal_point', 0.2, 0.9), detail: detail({ cause }) })
    record(runOf({ pairs: [focal(null)], findingQuestions: [main] }))
    const [unclear] = view().cards
    store.__reloadBeautyFile('f24focal')
    record(runOf({ pairs: [focal('texts')], findingQuestions: [main] }))
    const [known] = view().cards
    expect(view().cards).toHaveLength(1)
    expect(known.message).not.toBe(unclear.message)
    expect(known.message).toBe(causeText('focal_point', 'texts').what)
  })

  it('SRS-24 AC-27: uneven and a placeholder at its place are one card with both sentences', () => {
    record(runOf({ findingQuestions: [look('uneven', detail()), look('placeholder', detail())] }))
    expect(view().cards.map((f) => f.rule)).toEqual(['J:uneven'])
    expect(view().cards[0].also).toHaveLength(1)
    store.ignoreFinding(view().cards[0], 'not-a-problem')
    expect(view().cards.map((f) => f.rule)).toEqual(['J:placeholder'])
    expect(view().cards[0]).not.toHaveProperty('also')
  })
})

describe('SRS-24 AC-34 the not-confirmed cards in the list (FR-6.1, FR-9.7)', () => {
  const entry = (question, over = {}) => ({
    id: `u1|${question}`, key: `j${question}`, ignoreKey: `J:${question}@u1`, rule: `J:${question}`, question,
    outcome: 'perceptual', level: 'warning', screenId: 'u1', screenName: 'Home', pageId: 'p', at: 1, stale: false, ...over,
  })
  const state = (entries, extra = {}) => ({ pageId: 'p', items: Object.fromEntries(entries.map((e) => [e.id, e])), confirmed: {}, impacts: {}, info: {}, ...extra })
  const view = (entries) => cardOfList(state(entries), { file: { ignored: {}, dismissed: {} }, v2: emptyGuardrailsV2() })
  const high = (question, over) => entry(question, { detail: { cause: null, place: null, whole: true, impact: 'high', sharper: false }, ...over })
  const order = (cards) => cards.map((c) => c.rule)

  it('SRS-24 AC-34: a tagged card is last on its card, also with a High impact', () => {
    const current = entry('structure')
    expect(order(view([current, high('placeholder')]).cards)).toEqual(['J:placeholder', 'J:structure'])
    expect(order(view([current, high('placeholder', { unconfirmed: true })]).cards)).toEqual(['J:structure', 'J:placeholder'])
  })

  it('SRS-24 AC-34, FR-10.9: the same with an Issue: unconfirmed goes after every current one', () => {
    const issue = entry('overlap', { outcome: 'breaker', level: 'issue', unconfirmed: true })
    expect(order(view([issue, entry('structure')]).cards)).toEqual(['J:structure', 'J:overlap'])
  })

  it('SRS-24 AC-34: a tagged and a current finding do not merge; two of one state do', () => {
    const action = (over) => entry('main_action', { option: 'several_compete', ...over })
    for (const [a, b] of [[{ unconfirmed: true }, {}], [{}, { unconfirmed: true }]]) {
      const { cards } = view([entry('focal_point', b), action(a)])
      expect(cards).toHaveLength(2)
      expect(cards.find((c) => c.rule === 'J:focal_point').message).not.toBe('Several actions look equally important')
    }
    expect(view([entry('focal_point', { unconfirmed: true }), action({ unconfirmed: true })]).cards).toHaveLength(1)
  })

  it('SRS-24 AC-34: a run that only tags counts nothing as shown', () => {
    settings.$guardrailsV2.set(emptyGuardrailsV2())
    store.__reloadBeautyFile('f24tag')
    const record = (run) => store.recordOpinionRun({ run, screen: { id: 'A', name: 'Screen A' }, pageId: 'p', fingerprint: 'fp1', startedAt: Date.now() })
    record(runOf({ pairs: [pairRow('structure', 0.2, 0.9)] }))
    const shown = () => store.$beautyLogView.get().total['J:structure']?.judge.shown
    const before = shown()
    record(runOf({ pairs: [{ ...pairRow('structure', 0.2, 0.9), twinAnswer: null, judge: 'unsure', outcome: 'nothing' }], requestLog: [{ ok: true, names: ['structure', 'structure_twin'] }] }))
    expect(Object.values(store.$opinionList.get().items)[0].unconfirmed).toBe(true)
    expect(shown()).toBe(before)
  })
})

describe('SRS-24 the watch an AI review card reads', () => {
  it('SRS-24 AC-44: CONTENT_SAVE, contentrollback and restore raise lastEditAt; filechange and a new file id raise the epoch and reset it', async () => {
    store.initBeautyLint()
    await settle()
    const watch = () => store.$designWatch.get()
    const edits = [[CONTENT_SAVE], [PluginMessageType.FILE_CHANGE, { event: 'contentrollback' }], [PluginMessageType.FILE_CHANGE, { event: 'restore' }]]
    for (const [type, payload] of edits) {
      const before = Date.now()
      await settle(10)
      post(type, payload)
      expect(watch().lastEditAt).toBeGreaterThan(before)
    }
    let { epoch } = watch()
    post(PluginMessageType.FILE_CHANGE, { event: 'filechange' })
    expect(watch().epoch).toBeGreaterThan(epoch)
    expect(watch().lastEditAt).toBe(0)
    post(CONTENT_SAVE)
    epoch = watch().epoch
    $fileSkills.set({ ...$fileSkills.get(), fileId: 'file2' })
    expect(watch()).toEqual({ epoch: epoch + 1, lastEditAt: 0 })
  })

  it('SRS-24 AC-41: $beautyPage follows PAGE_CHANGE, and the row knows the scope it checks', async () => {
    store.initBeautyLint()
    await settle()
    post(PluginMessageType.PAGE_CHANGE, { pageId: 'p2', name: 'Checkout' })
    expect(store.$beautyPage.get()).toEqual({ pageId: 'p2', name: 'Checkout' })
    post(PluginMessageType.FILE_CHANGE, { event: 'filechange' })
    expect(store.$beautyPage.get()).toEqual({ pageId: null, name: '' })
    expect(store.$beautyLint.get().scope).toBe('page')
    select(['a'])
    await settle()
    expect(store.$beautyLint.get().scope).toBe('selection')
  })

  it('SRS-24 FR-12: showFinding with notify gives the failure to the caller, not to the list', async () => {
    store.__setBeautyTransport(async () => ({ success: false }))
    const notify = vi.fn()
    expect(await store.showFinding(findings[0], { notify })).toBe(false)
    expect(notify).toHaveBeenCalledWith("Couldn't show these shapes. They may have been deleted.")
    expect(store.$beautyLint.get().notice).toBeNull()
  })
})

describe('SRS-24 AC-48 Ignore and Show on a group of Page check (FR-11.4)', () => {
  const places = (n, from = 0) => Array.from({ length: n }, (_, i) => F(`k${i + from}`))
  const listed = () => store.$beautyView.get().warnings.map((f) => f.key)
  const focusCalls = () => calls.filter((c) => c.type === ClientQueryType.FOCUS_SHAPES)
  const start = async (list) => { findings = list; store.initBeautyLint(); await settle() }
  const counted = (field) => store.$beautyLogView.get().file['B-1']?.warning?.[field] ?? 0

  it('SRS-24 AC-48: Ignore on a group is one write and counts each place', async () => {
    await start(places(12))
    const writes = vi.spyOn(globalThis.localStorage, 'setItem')
    const changes = []
    const off = store.$beautyFile.listen((f) => changes.push(Object.keys(f.ignored).length))
    expect(store.ignoreFindings(places(12), 'not-a-problem')).toBe(12)
    off()
    expect(changes).toEqual([12])
    expect(writes.mock.calls.filter(([key]) => key.includes('file1'))).toHaveLength(1)
    writes.mockRestore()
    expect(counted('ignoredNotProblem')).toBe(12)
    expect(listed()).toEqual([])
    expect(store.ignoreFindings(places(12), 'hide')).toBe(0)
  })

  it('SRS-24 AC-48: a thirteenth place that comes later is listed (Groups.lean later_listed)', async () => {
    await start(places(12))
    store.ignoreFindings(places(12), 'hide')
    findings = places(13)
    await store.checkAgain()
    expect(listed()).toEqual(['k12'])
  })

  it('SRS-24 FR-11.4: Restore all brings every place back in one write', async () => {
    await start(places(12))
    store.ignoreFindings(places(12), 'hide')
    const changes = []
    const off = store.$beautyFile.listen(() => changes.push(1))
    store.restoreIgnoredMany(places(12).map((f) => f.key))
    store.restoreIgnoredMany(['nothing'])
    off()
    expect(changes).toHaveLength(1)
    expect(listed()).toHaveLength(12)
  })

  it('SRS-24 FR-11.4: Show all selects the union of the shapes in one request', async () => {
    await start(places(2))
    const shared = places(3).map((f) => ({ ...f, container: { id: 'c-all', name: 'Card' } }))
    expect(await store.showFindings(shared)).toBe(true)
    expect(focusCalls()).toHaveLength(1)
    expect(focusCalls()[0].payload).toMatchObject({ shapeIds: ['s-k0', 'c-all', 's-k1', 's-k2'], select: true })
    expect(counted('opened')).toBe(1)
  })

  const showThirty = async () => {
    await start(places(30)) // 30 places, 60 shapes
    await store.showFindings(places(30))
    runner.mockClear()
    return places(30).flatMap((f) => [f.shapes[0].id, f.container.id])
  }
  const selectCut = (ids, total) => applySelectionMessage({ seq: ++seq, pageId: 'p', pageName: 'Home', total, shapes: ids.map((id) => ({ id, name: id, type: 'rectangle' })) })

  it('SRS-24 FR-11.4: showing a group of more than 50 shapes does not turn Page check into your selection only', async () => {
    const ids = await showThirty()
    selectCut(ids.slice(0, 50), 60)
    await settle(2000)
    expect(runner).not.toHaveBeenCalled()
    expect(store.$beautyLint.get().scope).toBe('page')
  })

  it('SRS-24 FR-11.4: the same when Penpot adds a shape to a group of more than 50', async () => {
    const ids = await showThirty()
    selectCut(['parent', ...ids.slice(0, 49)], 61)
    await settle(2000)
    expect(runner).not.toHaveBeenCalled()
    expect(store.$beautyLint.get().scope).toBe('page')
  })

  it('SRS-24 FR-11.4: a real selection after Show all is still taken', async () => {
    await showThirty()
    selectCut(Array.from({ length: 50 }, (_, i) => `mine-${i}`), 70)
    await settle(2000)
    expect(store.$beautyLint.get().scope).toBe('selection')
  })

  it('SRS-24 FR-11.4: when some places are gone, the rest is selected and the list says so', async () => {
    await start(places(3))
    store.__setBeautyTransport((type, payload) => {
      calls.push({ type, payload })
      return Promise.resolve(payload.shapeIds.includes('s-k1') ? { success: false, message: 'Shapes not found: s-k1, c-k1.' } : { success: true })
    })
    runner.mockClear()
    expect(await store.showFindings(places(3))).toBe(true)
    expect(focusCalls().map((c) => c.payload.shapeIds)).toEqual([['s-k0', 'c-k0', 's-k1', 'c-k1', 's-k2', 'c-k2'], ['s-k0', 'c-k0', 's-k2', 'c-k2']])
    expect(runner).toHaveBeenCalledTimes(1) // the list is checked again
    await settle(2000)
    expect(store.$beautyLint.get().notice).toBe('Some of these places are no longer there. Showing the rest.')
  })

  it('SRS-24 FR-11.4: when every place is gone there is one request and the usual text', async () => {
    await start(places(2))
    store.__setBeautyTransport((type, payload) => {
      calls.push({ type, payload })
      return Promise.resolve({ success: false, message: `Shapes not found: ${payload.shapeIds.join(', ')}.` })
    })
    expect(await store.showFindings(places(2))).toBe(false)
    expect(focusCalls()).toHaveLength(1)
    expect(store.$beautyLint.get().notice).toBe("Couldn't show these shapes. They may have been deleted.")
  })

  const others = (total) => selectCut(Array.from({ length: 50 }, (_, i) => `mine-${i}`), total)

  it('SRS-24 FR-11.4: after one place was shown twice, a selection of 80 other shapes is taken', async () => {
    await start(places(1))
    await store.showFinding(places(1)[0])
    await store.showFinding(places(1)[0]) // the same selection: Penpot sends no message
    others(80)
    await settle(2000)
    expect(store.$beautyLint.get().scope).toBe('selection')
  })

  it('SRS-24 FR-11.4: after a group of 60 shapes was shown twice, a selection of 120 others is taken', async () => {
    await showThirty()
    await store.showFindings(places(30))
    others(120)
    await settle(2000)
    expect(store.$beautyLint.get().scope).toBe('selection')
  })

  it('SRS-24 FR-11.4: Restore all leaves an ignored finding outside the group ignored', async () => {
    await start(places(3))
    store.ignoreFindings(places(3), 'hide')
    store.restoreIgnoredMany(places(2).map((f) => f.key))
    expect(Object.keys(store.$beautyFile.get().ignored)).toEqual(['k2'])
    expect(listed()).toEqual(['k0', 'k1'])
  })

  const allGone = () => store.__setBeautyTransport((type, payload) => {
    calls.push({ type, payload })
    return Promise.resolve({ success: false, message: `Shapes not found: ${payload.shapeIds.join(', ')}.` })
  })
  const firstGone = () => store.__setBeautyTransport((type, payload) => Promise.resolve(
    payload.shapeIds.includes('s-k0') ? { success: false, message: 'Shapes not found: s-k0, c-k0.' } : { success: true }))

  it('SRS-24 FR-11.4: the words for places that cannot be shown stay after the list is checked again', async () => {
    await start(places(2))
    allGone()
    runner.mockClear()
    await store.showFindings(places(2))
    await settle(2000)
    expect(runner).toHaveBeenCalledTimes(1)
    expect(store.$beautyLint.get().notice).toBe("Couldn't show these shapes. They may have been deleted.")
  })

  it('SRS-24 FR-11.4: after a Show all that failed, the next selection is the user\'s', async () => {
    await start(places(2))
    allGone()
    await store.showFindings(places(2))
    select(['s-k0'])
    await settle(2000)
    expect(store.$beautyLint.get().scope).toBe('selection')
  })

  it.each([['some', firstGone], ['all', allGone]])('SRS-24 FR-11.4: no late words when the page changed during the check (%s gone)', async (_, gone) => {
    await start(places(3))
    gone()
    runner.mockImplementationOnce(async (req) => { post(PluginMessageType.PAGE_CHANGE, { pageId: 'p2' }); return reply(req) })
    await store.showFindings(places(3))
    expect(store.$beautyPage.get().pageId).toBe('p2')
    expect(store.$beautyLint.get().notice).toBeNull() // at once: a later check would take the words away anyway
  })

  it('SRS-24 FR-11.4: with 500 ignores, a group pushes out the oldest, never its own', async () => {
    await start(places(12))
    store.ignoreFindings(places(495, 100), 'hide')
    store.ignoreFindings(places(12), 'hide')
    const keys = Object.keys(store.$beautyFile.get().ignored)
    expect(keys).toHaveLength(500)
    expect(keys).not.toContain('k106')
    expect(keys).toContain('k107')
    expect(listed()).toEqual([])
  })
})

describe('SRS-15 FR-5.1: a change in what was cut is a change', () => {
  it('SRS-15 FR-5.1: the same listed findings with other cut ones give a new result', async () => {
    const cut = (key) => ({ dropped: 1, cut: [{ rule: 'B-1', level: 'warning', key }] })
    let over = cut('x1')
    store.setLintRunner(async (req) => reply(req, over))
    await store.checkAgain()
    const first = store.$beautyLint.get().result
    await store.checkAgain()
    expect(store.$beautyLint.get().result).toBe(first)
    over = cut('x2')
    await store.checkAgain()
    expect(store.$beautyLint.get().result.cut[0].key).toBe('x2')
  })
})
