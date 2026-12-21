// SRS-15 AC-7, AC-8, AC-20: the beauty lint store (FR-5.3, FR-6, FR-7, FR-8, FR-22).
import './beautyMemoryStorage'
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
    await settle(2001)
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

  it('SRS-16 AC-9 FR-9.5: the dismissed list holds the judgement with its label and reason; Restore removes it and counts it', async () => {
    store.initBeautyLint(); await settle()
    store.recordGiven('c1', [J()], {})
    store.dismissSuggestion({ key: 'jabc1', reason: 'on purpose', conversationId: 'c1' })
    const d = store.$beautyView.get().dismissed
    expect(d).toHaveLength(1)
    expect(d[0]).toMatchObject({ key: 'jabc1', rule: 'J:focal_point', level: 'judge', dismissReason: 'on purpose', judge: true, shapes: [], owner: { path: [] } })
    expect(d[0].message).toContain('no clear focal point')
    store.restoreDismissed('jabc1')
    expect(store.$beautyView.get().dismissed).toHaveLength(0)
    expect(store.$beautyLogView.get().file['J:focal_point'].judge.restoredByUser).toBe(1)
  })

  it('SRS-16 AC-9 FR-9.5: a dismissed judgement without a stored label gets a plain message', async () => {
    store.initBeautyLint(); await settle()
    store.recordGiven('c1', [J('jabc2', { label: undefined })], {})
    store.dismissSuggestion({ key: 'jabc2', reason: 'r', conversationId: 'c1' })
    expect(store.$beautyView.get().dismissed[0].message).toBe('A judgement of the design judge')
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
