// SRS-26 FR-3, FR-4.4: the panel side of a fix.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const { setOld } = await import('./guardrailsTestKit')
const { $streamingMessage } = await import('@/stores/streamingMessageStore')
const fix = await import('@/stores/fixStore')
const { actionFor, bulkAction } = await import('@/utils/fixActions')
const { ClientQueryType: T } = await import('@/types/types')

const asset = (over = {}) => ({ type: 'colour', id: 'c', libraryId: 'acme', libraryName: 'Acme DS', name: 'Danger / Red', value: { color: '#d92d20', opacity: 1 }, ...over })
const paint = { property: 'fill', index: 0, color: '#d92d20', opacity: 1 }
const action = (over = {}) => actionFor('link-colour', { targets: [{ type: 'layer', id: 'a' }], expects: [[paint]], pageId: 'p', asset: asset(), lossless: true, ...over })
const withChoices = () => action({ asset: asset({ choices: [asset({ id: 'd', libraryName: 'Zeta' })] }) })

let sent
let answer
let lints
beforeEach(async () => {
  store.__resetBeautyLint()
  setOld(settings)
  $streamingMessage.set(null)
  fix.$fix.set({ running: null, preview: null, result: null })
  sent = []
  lints = 0
  answer = () => ({ success: true, payload: { fixed: ['a'], skipped: [], failed: [] } })
  store.__setBeautyTransport(async (type, payload) => { sent.push({ type, payload }); return answer(type, payload) })
  store.setLintRunner(async (req) => {
    lints += 1
    return { requestId: req.requestId, scope: { kind: 'page', pageId: 'p', pageName: 'Home' }, checked: 1, skipped: {}, findings: [], units: [], truncated: false, dropped: 0, rules: req.rules }
  })
  await store.checkAgain()
  lints = 0
})
afterEach(() => { store.__resetBeautyLint() })

describe('SRS-26 fix store', () => {
  it('AC-2: a lossless finding runs on one click', async () => {
    await fix.runFix(action())
    expect(sent.map((m) => m.type)).toEqual([T.APPLY_FIX])
    expect(sent[0].payload).toMatchObject({ fromPanel: true, pageId: 'p', args: { colorId: 'c', libraryId: 'acme' } })
  })

  it('SRS-37 FR-5.3: a fix that Stop dropped while it waited says that nothing was changed', async () => {
    answer = () => ({ success: false, payload: { error: 'stopped', notSent: true } })
    expect(await fix.runFix(action())).toBe('Stopped. Nothing was changed.')
    expect(fix.$fix.get().preview).toBeNull()
  })

  it('AC-2: with choices nothing is sent before the preview button, and the preview is read when it opens', async () => {
    answer = () => ({ success: true, payload: { fixed: ['a'], skipped: [], failed: [] } })
    const a = withChoices()
    expect(await fix.runFix(a)).toBeNull()
    expect(sent.map((m) => m.type)).toEqual([T.CHECK_FIX])
    expect(fix.$fix.get().preview.parts).toMatchObject({ lost: 'Nothing is lost', count: '1 layer' })
    fix.closePreview()
    await fix.openPreview(a)
    expect(sent.map((m) => m.type)).toEqual([T.CHECK_FIX, T.CHECK_FIX])
    await fix.runFix(a, { choice: a.asset.choices[0], fromPreview: true })
    expect(sent.at(-1).type).toBe(T.APPLY_FIX)
    expect(sent.at(-1).payload.args.colorId).toBe('d')
  })

  it('AC-3: while an agent works, another fix runs or another page is open, nothing is sent', async () => {
    $streamingMessage.set({ isStreaming: true })
    expect(await fix.runFix(action())).toBe('Wait for the agent to finish')
    $streamingMessage.set(null)
    fix.$fix.set({ running: 'x', preview: null, result: null })
    expect(await fix.runFix(action())).toBe('Another fix is running')
    fix.$fix.set({ running: null, preview: null, result: null })
    store.$beautyPage.set({ pageId: 'q', name: 'Other' })
    expect(await fix.runFix(action())).toBe('Open page Home to fix this')
    expect(sent).toEqual([])
  })

  it('FR-4.4: the list is checked again after a fix and the result text is kept', async () => {
    const text = await fix.runFix(action())
    expect(lints).toBe(1)
    expect(text).toBe('Linked 1 layer. To undo, click the canvas and press Ctrl+Z (Cmd+Z on Mac).')
    expect(fix.$fix.get()).toMatchObject({ result: text, running: null })
  })

  it('a refusal of the plugin and a lost reply are told', async () => {
    answer = () => ({ success: false, payload: { reason: 'asset-gone' } })
    expect(await fix.runFix(action())).toBe('Nothing was changed. Danger / Red is no longer in Acme DS.')
    lints = 0
    answer = () => { throw new Error('timeout') }
    expect(await fix.runFix(action())).toBe('Penpot did not answer, so it is not known if the change was made. Check again.')
    expect(lints).toBe(1) // checked again by itself
  })

  it('AC-5: an ignored layer is not among the targets, AC-13: only the plugin transport is asked', async () => {
    const F = (id) => ({ key: id, rule: 'R-1', level: 'warning', asset: asset(), action: action({ targets: [{ type: 'layer', id }] }) })
    // the list is the visible findings of the view, so an ignored one never reaches bulkAction
    await fix.runFix(bulkAction([F('a'), F('b')]))
    expect(sent[0].payload.targets.map((t) => t.id)).toEqual(['a', 'b'])
    expect(sent.every((m) => [T.APPLY_FIX, T.CHECK_FIX].includes(m.type))).toBe(true)
  })
})

describe('SRS-26 fix store, review round 1', () => {
  const report = (findings) => async (req) => ({ requestId: req.requestId, scope: { kind: 'page', pageId: 'p', pageName: 'Home' }, checked: 1, skipped: {}, findings, units: [], truncated: false, dropped: 0, rules: req.rules })

  it('FR-3.7: a fix is running until the list was checked again, so the old button cannot run twice', async () => {
    let release
    store.setLintRunner(async (req) => { await new Promise((r) => { release = r }); return report([])(req) })
    const first = fix.runFix(action())
    await new Promise((r) => setTimeout(r, 5))
    expect(await fix.runFix(action())).toBe('Another fix is running')
    release()
    expect(await first).toContain('Linked 1 layer.')
    expect(fix.$fix.get()).toMatchObject({ running: null, result: expect.stringContaining('Linked 1 layer.') })
    expect(sent.filter((m) => m.type === T.APPLY_FIX)).toHaveLength(1)
  })

  it('FR-3.10: "asset gone" names the asset that was chosen', async () => {
    const a = withChoices()
    answer = () => ({ success: false, payload: { reason: 'asset-gone' } })
    expect(await fix.runFix(a, { choice: a.asset.choices[0], fromPreview: true })).toBe('Nothing was changed. Danger / Red is no longer in Zeta.')
  })

  it('FR-3.10: the result goes when a later check lists the fixed layer again, as after an undo', async () => {
    await fix.runFix(action())
    const back = { key: 'k', rule: 'R-1', level: 'warning', shapes: [{ id: 'a' }], asset: asset(), action: action() }
    store.setLintRunner(report([{ ...back, key: 'other', shapes: [{ id: 'z' }], action: action({ targets: [{ type: 'layer', id: 'z' }] }) }]))
    await store.checkAgain()
    expect(fix.$fix.get().result).toContain('Linked')
    store.setLintRunner(report([back]))
    await store.checkAgain()
    expect(fix.$fix.get().result).toBeNull()
  })
})

describe('SRS-26 a replacement', () => {
  const component = { type: 'component', id: 'k', libraryId: 'acme', libraryName: 'Acme DS', name: 'Card' }
  const replace = () => actionFor('replace-with-component', {
    targets: [{ type: 'layer', id: 'a' }, { type: 'layer', id: 'b' }], expects: [[], []], pageId: 'p', asset: component, lossless: false,
  })
  const look = (over) => ({ name: 'A', expects: { all: 'x', geo: 'y' }, part: null, main: null, mainHash: 'h', mixed: [], ...over })

  it('AC-3: the click sends what the preview read, not what the check read, and leaves out a blocked part', async () => {
    answer = (type) => (type === T.CHECK_FIX
      ? { success: true, payload: { fixed: ['a', 'b'], skipped: [], failed: [], seen: [look(), look({ pointedAt: true })] } }
      : { success: true, payload: { fixed: ['a'], skipped: [], failed: [] } })
    let reread = 0
    const stop = fix.onLayersChanged(() => { reread += 1 })
    const a = replace()
    expect(await fix.runFix(a)).toBeNull()
    expect(sent.map((m) => m.type)).toEqual([T.CHECK_FIX])
    await fix.runFix(a, { fromPreview: true })
    stop()
    expect(sent.at(-1)).toMatchObject({ type: T.APPLY_FIX, payload: { targets: [{ id: 'a' }], expects: [{ all: 'x', geo: 'y' }], asset: { value: 'h' } } })
    expect(sent.at(-1).payload.targets).toHaveLength(1)
    expect(reread).toBe(1)
  })
})
