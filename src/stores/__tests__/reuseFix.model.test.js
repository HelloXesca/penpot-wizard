// SRS-26: specs/quint/srs26_reuse_guardrails.qnt followed on the real code. Seeded random walks over a fake file of
// three layers and two library colours (the open file's and a connected library's), with the real lint and R-1,
// reuseAssets, the store's ignore and restore, fixStore, the plugin's fix handlers, the agent's filters and the empty
// state. After every step the invariants of the model are checked, under the model's names.
// Covers FR-1.3, FR-3.3, FR-3.5 to FR-3.11, FR-4.4 to FR-4.6, FR-6.6. MODEL_RUNS raises the number of walks.
//
// Not followed in this part: `place`, `finish` and the wait (G_RECHECK_WAIT, G_DELETE_LAST, G_CLEAN, no_leftover: the
// replacements of part 6), and no_fix_in_move (SRS-25; only its hook is tested, in fixHandlers.test.js). The lossy fix
// and the asset fix are kinds registered by this test.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, afterAll } from 'vitest'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { dispatchClientQuery } from '@/plugin/dispatch'
import { beginTurn, endTurn, resetTurnState } from '@/plugin/api10/turnState'
import { FIX_KINDS, registerFixKind } from '@/plugin/fixKinds'
import { runLint } from '@/utils/beautyLintClient'
import { actionFor, bulkAction, needsPreview, registerKindTexts, KIND_TEXTS } from '@/utils/fixActions'
import { effectiveIgnored, parseGroupIgnoreKey } from '@/utils/reuseIgnore'
import { eligibleSuggestions, fixRequest } from '@/utils/beautySuggestions'
import { reuseEmptyText } from '@/utils/reuseAssets'
import { WORDS } from '@/projectSearch/status'
import { ClientQueryType as T } from '@/types/types'

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const { setOld } = await import('./guardrailsTestKit')
const { $streamingMessage } = await import('@/stores/streamingMessageStore')
const fix = await import('@/stores/fixStore')

const RUNS = Number(process.env.MODEL_RUNS) || 300
const STEPS = 30
const HEX = ['#d92d20', '#0000ff', '#00ff00']
const CHANGED = '#123456'
const NONE = 'No missed reuse found on this page.'

const rngOf = (seed) => {
  let s = seed >>> 0 || 1
  return (n) => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0
    return s % n
  }
}

// ---------------------------------------------------------------- the test kinds
const link = FIX_KINDS['link-colour']
const assetValues = new Map()
let failing = new Set()

registerKindTexts('test-lossy', { ...KIND_TEXTS['link-colour'], preview: () => ({ changes: 'Replace', stays: 'Place', lost: 'The name' }) })
registerKindTexts('test-asset', { ...KIND_TEXTS['link-colour'], args: () => ({}) })
const kinds = {
  'link-colour': { ...link, write: (t, ...rest) => { if (!failing.has(t.id)) link.write(t, ...rest) } },
  'test-lossy': {
    ...link,
    read(target, pp, expects) {
      const read = link.read(target, pp, expects)
      return read && { ...read, name: pp.currentPage.getShapeById(target.id).name }
    },
    same: (read, expects) => link.same(read, expects) && expects[0].name === read.name,
    write(target, pp, args, expects) {
      if (failing.has(target.id)) return
      link.write(target, pp, args, expects)
      pp.currentPage.getShapeById(target.id).name = 'replaced'
    },
    restore(target, pp, read) {
      link.restore(target, pp, read)
      pp.currentPage.getShapeById(target.id).name = read.name
    },
  },
  'test-asset': {
    target: 'asset',
    check: () => ({ args: {} }),
    read: (t) => assetValues.get(t.id),
    same: () => true,
    write: (t) => assetValues.set(t.id, 'fixed'),
    wrote: () => true,
    restore: () => {},
  },
}
for (const [name, kind] of Object.entries(kinds)) registerFixKind(name, kind)
afterAll(() => {
  registerFixKind('link-colour', link)
  delete FIX_KINDS['test-lossy']
  delete FIX_KINDS['test-asset']
  delete globalThis.penpot
})

// ---------------------------------------------------------------- the fake file and the model's state
async function makeWorld(sabotage) {
  const acmeColour = { id: 'b', name: 'Blue', path: '', opacity: 1, color: HEX[1], libraryId: 'acme' }
  acmeColour.asFill = () => ({ fillColor: acmeColour.color, fillOpacity: 1, fillColorRefId: 'b', fillColorRefFile: 'acme' })
  const acme = { id: 'acme', name: 'Acme DS', colors: [acmeColour], components: [], typographies: [] }
  const fake = createFakePenpot10({ connected: [acme] })
  globalThis.penpot = fake.penpot
  resetTurnState()
  failing = new Set()
  assetValues.clear()
  assetValues.set('own', 'broken').set('foreign', 'broken')

  const local = fake.penpot.library.local
  const red = local.createColor()
  red.color = HEX[0]
  let redGone = false
  const localColours = Object.getOwnPropertyDescriptor(local, 'colors').get
  Object.defineProperty(local, 'colors', { configurable: true, get: () => (redGone ? [] : localColours.call(local)) })

  const ids = [0, 1, 2].map(() => {
    const r = fake.penpot.createRectangle()
    r.name = 't0'
    r.fills = [{ fillColor: HEX[0], fillOpacity: 1 }]
    return r.id
  })
  const assets = [{ id: red.id, state: 'same' }, { id: 'b', state: 'same' }]
  const setAsset = (i, state) => {
    assets[i].state = state
    const colour = state === 'changed' ? CHANGED : HEX[i]
    if (i === 0) { redGone = false; red.color = colour; redGone = state === 'gone' }
    else { acmeColour.color = colour; acme.colors = state === 'gone' ? [] : [acmeColour] }
  }
  const colourOfAsset = (id) => {
    const i = assets.findIndex((a) => a.id === id)
    return i < 0 || assets[i].state === 'gone' ? null : assets[i].state === 'changed' ? CHANGED : HEX[i]
  }

  const layer = (id) => {
    const r = fake.record(id)
    const f = r.fills[0]
    return { color: f.fillColor.toLowerCase(), ref: f.fillColorRefId ?? null, name: r.name }
  }
  const snap = () => ids.map(layer)
  const put = (id, { color, ref, name }) => {
    const r = fake.record(id)
    r.fills = [{ fillColor: color, fillOpacity: 1, ...(ref ? { fillColorRefId: ref } : {}) }]
    r.name = name
  }

  // the design's undo history: one entry for each block that changed something, and one for each edit
  const history = []
  let blocks = 0
  let open = null
  const h = fake.penpot.history
  const { undoBlockBegin, undoBlockFinish } = h
  h.undoBlockBegin = () => { open = snap(); return undoBlockBegin.call(h) }
  h.undoBlockFinish = (b) => {
    if (open && JSON.stringify(open) !== JSON.stringify(snap())) { history.push(open); blocks += 1 }
    open = null
    return undoBlockFinish.call(h, b)
  }

  const w = {
    fake, ids, assets, setAsset, colourOfAsset, snap, put, history,
    blocks: () => blocks,
    index: null, // what the library search knows; null: the plugin reads the libraries
    mode: 'read',
    onPage: true,
    turn: false,
    atCheck: snap(),
    replies: [],
    lastFix: null,
    undone: null,
  }

  w.search = (mode) => {
    w.mode = mode
    const colours = acme.colors.map(({ id, name, color, opacity }) => ({ id, name, color, opacity }))
    const source = (state) => ({ id: 'acme', name: 'Acme DS', state, colours })
    w.index = mode === 'read' ? null
      : mode === 'full' ? { usable: true, sources: [source(null)], notConnected: [] }
        : mode === 'indexing' ? { usable: true, sources: [source(WORDS.indexing)], notConnected: [] }
          : { usable: true, sources: [], notConnected: [{ name: 'Acme DS' }] }
  }

  // The read-back compares with the expected colour, so it alone would undo a write over another one. The "fresh"
  // sabotage switches it off too, or the walks would only show that the second guard holds.
  registerFixKind('link-colour', sabotage === 'fresh' ? { ...kinds['link-colour'], wrote: () => true } : kinds['link-colour'])
  store.__resetBeautyLint()
  setOld(settings)
  $streamingMessage.set(null)
  fix.$fix.set({ running: null, preview: null, result: null })
  store.$beautyPage.set({ pageId: fake.penpot.currentPage.id, name: 'Page 1' })
  store.__setBeautyTransport(async (type, payload) => {
    let sent = payload
    // sabotage: what the layers hold now takes the place of what the fix relies on
    if (sabotage === 'fresh' && type === T.APPLY_FIX && payload.targets[0].type === 'layer') {
      sent = { ...payload, expects: payload.targets.map((t, i) => payload.expects[i].map((e) => ({ ...e, color: layer(t.id).color }))) }
    }
    const res = await dispatchClientQuery(type, sent)
    if (type === T.APPLY_FIX) w.replies.push(res)
    return res
  })
  store.setLintRunner((req, deps) => {
    w.atCheck = snap()
    const mains = Object.fromEntries([fake.penpot.library.local.id, 'acme'].map((id) => [id, { status: 'done', mains: [] }]))
    return runLint(req, { send: deps.send, reuse: { index: w.index, needsLibraries: w.index === null, mains } })
  })
  return w
}

// ---------------------------------------------------------------- what the user sees and what may be named
const result = () => store.$beautyLint.get().result
const found = () => (result()?.findings ?? []).filter((f) => f.rule === 'R-1')
const ignoredMap = () => store.$beautyFile.get().ignored
const pageId = () => result()?.scope.pageId
const hiddenMap = () => effectiveIgnored(ignoredMap(), found(), pageId())
const shownFindings = (sabotage) => (sabotage === 'raw'
  ? found().filter((f) => !ignoredMap()[f.key])
  : store.$beautyView.get().warnings.filter((f) => f.rule === 'R-1'))

// ---------------------------------------------------------------- the invariants of the model
function checkFix(w, { action, pre, world, blocks, reply }) {
  const bad = []
  const post = w.snap()
  const changed = w.ids.filter((id, i) => JSON.stringify(pre[i]) !== JSON.stringify(post[i]))
  const named = action.targets.map((t) => t.id)
  const lossless = action.kind === 'link-colour'
  for (const id of changed) {
    const i = w.ids.indexOf(id)
    const at = named.indexOf(id)
    if (at < 0) { bad.push('only_named_changed'); continue }
    const [ref] = action.expects[at]
    if (pre[i].color !== ref.color || (!lossless && pre[i].name !== ref.name)) bad.push('applied_unchanged')
    if (pre[i].ref) bad.push('keeps_other_link')
    if (lossless && (post[i].color !== pre[i].color || post[i].name !== pre[i].name)) bad.push('lossless_loses_nothing')
    const now = w.colourOfAsset(post[i].ref)
    if (now === null) bad.push('no_dead_link')
    else if (now !== post[i].color || now === CHANGED) bad.push('no_changed_asset')
  }
  if (new Set(action.expects.map((e) => e[0]?.color)).size > 1 || new Set(changed.map((id) => post[w.ids.indexOf(id)].ref)).size > 1) bad.push('one_asset_per_fix')
  if (w.blocks() - blocks !== (changed.length ? 1 : 0)) bad.push('one_undo')
  if (changed.length && world.turn) bad.push('no_fix_in_turn')
  if (changed.length && !world.onPage) bad.push('no_fix_off_page')
  if (post.length !== w.ids.length || w.ids.some((id) => !w.fake.record(id) || w.fake.record(id).removed)) bad.push('failed_kept')
  if (reply?.success) {
    const { fixed, skipped, failed } = reply.payload
    const all = [...fixed, ...skipped, ...failed]
    const layers = action.targets[0].type === 'layer'
    if (all.length !== named.length || new Set(all).size !== named.length || !named.every((id) => all.includes(id))) bad.push('report_exact')
    if (layers && JSON.stringify([...fixed].sort()) !== JSON.stringify([...changed].sort())) bad.push('report_exact')
  } else if (changed.length) bad.push('report_exact')
  return { bad, changed }
}

function checkState(w, sabotage) {
  const bad = []
  const shown = shownFindings(sabotage)
  const ignored = ignoredMap()
  const groups = Object.keys(ignored).map(parseGroupIgnoreKey).filter(Boolean)
  const inGroup = (f) => groups.some((g) => g.pageId === pageId() && g.ref === `${f.asset.type}:${f.asset.libraryId}:${f.asset.id}`)
  if (shown.some((f) => ignored[f.key])) bad.push('ignored_hidden')
  if (shown.some(inGroup)) bad.push('group_hidden')
  if (found().some((f) => w.atCheck[w.ids.indexOf(f.shapes[0].id)].ref)) bad.push('linked_not_listed')
  if (assetValues.get('foreign') !== 'broken') bad.push('only_own_assets')
  return bad
}

// ---------------------------------------------------------------- the steps
/** One walk. Returns the broken invariants, or null; `reached` collects the states that were seen. */
async function walk(seed, sabotage, reached) {
  const w = await makeWorld(sabotage)
  const rnd = rngOf(seed * 7919 + 13)
  const pick = (list) => list[rnd(list.length)]
  const trace = []

  const giveFix = async (action, { fromPreview = false } = {}) => {
    const world = { turn: w.turn !== false, onPage: w.onPage }
    const pre = w.snap()
    const blocks = w.blocks()
    const before = w.replies.length
    const named = new Set(action.targets.map((t) => t.id))
    const ignoredNamed = found().some((f) => named.has(f.shapes[0].id) && hiddenMap()[f.key] && action.expects.flat().some((e) => e.color === f.measured.color))
    failing = rnd(4) === 0 ? new Set([pick(w.ids)]) : new Set()
    await fix.runFix(action, { fromPreview })
    failing = new Set()
    const reply = w.replies.length > before ? w.replies.at(-1) : null
    if (!reply) return []
    const { bad, changed } = checkFix(w, { action, pre, world, blocks, reply })
    // as in the model, a finding ignored after its preview opened has no invariant
    if (ignoredNamed && !fromPreview) bad.push('no_ignored_named')
    const r = reply.payload
    if (r.fixed?.length && r.skipped?.length) reached.partly = true
    if (r.failed?.length) reached.failed = true
    if (changed.length) w.lastFix = { pre, size: w.history.length }
    if (changed.some((id) => pre[w.ids.indexOf(id)].name !== 't0') && action.kind === 'link-colour') reached.afterTextEdit = true
    return bad
  }

  const lossyOf = (f) => actionFor('test-lossy', {
    targets: f.action.targets, pageId: f.action.pageId, asset: f.action.asset, lossless: false,
    expects: [[{ ...f.action.expects[0][0], name: w.atCheck[w.ids.indexOf(f.shapes[0].id)].name }]],
  })

  const steps = {
    async edit() {
      const id = pick(w.ids)
      const i = w.ids.indexOf(id)
      const color = HEX[rnd(3)]
      const ref = [null, null, null, w.assets[0].id, 'other'][rnd(5)]
      w.history.push(w.snap())
      w.put(id, { color, ref, name: rnd(2) ? w.snap()[i].name : `t${rnd(2)}` })
      w.lastFix = null
    },
    async world() {
      const what = rnd(4)
      if (what === 0) {
        w.turn = pick([false, 'both', 'plugin'])
        endTurn({ turnId: 't' })
        if (w.turn) beginTurn({ turnId: 't', label: '' })
        $streamingMessage.set(w.turn === 'both' ? { isStreaming: true } : null)
      } else if (what === 1) {
        w.onPage = !w.onPage
        store.$beautyPage.set({ pageId: w.onPage ? w.fake.penpot.currentPage.id : 'elsewhere', name: 'Page' })
      } else if (what === 2) w.setAsset(rnd(2), pick(['same', 'changed', 'gone']))
      else {
        w.turn = false
        endTurn({ turnId: 't' })
        $streamingMessage.set(null)
        w.onPage = true
        store.$beautyPage.set({ pageId: w.fake.penpot.currentPage.id, name: 'Page 1' })
        w.setAsset(0, 'same')
        w.setAsset(1, 'same')
      }
    },
    async check() { await store.checkAgain() },
    async ignore() {
      const f = pick(shownFindings(sabotage))
      if (f) store.ignoreFinding(f, rnd(2) ? 'hide' : 'not-a-problem')
    },
    async ignoreGroup() {
      const shown = shownFindings(sabotage)
      const f = pick(shown)
      if (f) store.ignoreGroupOnPage({ findings: shown.filter((x) => x.asset.id === f.asset.id) }, 'hide')
    },
    async restore() {
      const key = pick(Object.keys(ignoredMap()).filter((k) => !parseGroupIgnoreKey(k)))
      if (key) store.restoreIgnored(key)
    },
    async restoreGroup() {
      const key = pick(Object.keys(ignoredMap()).filter((k) => parseGroupIgnoreKey(k)))
      if (key) store.restoreGroupOnPage(key)
    },
    async click() {
      const f = pick(shownFindings(sabotage))
      if (f && !needsPreview(f.action)) return giveFix(f.action)
    },
    async bulk() {
      const all = sabotage === 'all' ? found() : shownFindings(sabotage)
      const f = pick(all)
      if (!f) return []
      const action = bulkAction(all.filter((x) => x.asset.id === f.asset.id))
      return action && !needsPreview(action) ? giveFix(action) : []
    },
    async openPreview() {
      const f = pick(shownFindings(sabotage))
      if (f) await fix.openPreview(lossyOf(f))
    },
    async apply() {
      const p = fix.$fix.get().preview
      if (p) return giveFix(p.action, { fromPreview: true })
    },
    async closePreview() { fix.closePreview() },
    async assetFix() {
      const own = w.fake.penpot.library.local.id
      const [id, libraryId] = pick([['own', own], ['foreign', 'acme']])
      const action = actionFor('test-asset', { targets: [{ type: 'asset', id, libraryId }], asset: { type: 'colour', id, libraryId, name: id }, lossless: true, expects: [[]] })
      assetValues.set('own', 'broken')
      await fix.runFix(action)
    },
    async undo() {
      if (!w.history.length) return []
      const back = w.history.pop()
      w.ids.forEach((id, i) => w.put(id, back[i]))
      const fixWas = w.lastFix
      w.lastFix = null
      if (!fixWas || fixWas.size !== w.history.length + 1) return []
      reached.undone = true
      return JSON.stringify(w.snap()) === JSON.stringify(fixWas.pre) ? [] : ['one_undo']
    },
    async giveToAgent() {
      const bad = []
      const hidden = hiddenMap()
      const context = { touchedIds: w.ids, createdIds: w.ids, baseline: { status: 'ok', keys: [] } }
      const { eligible } = eligibleSuggestions(found(), { v2: settings.$guardrailsV2.get(), ignored: sabotage === 'raw' ? ignoredMap() : hidden, context })
      const asked = fixRequest(shownFindings(sabotage)).list
      if ([...eligible, ...asked].some((f) => hidden[f.key])) bad.push('hidden_not_sent')
      if (eligible.length && found().some((f) => hidden[f.key]?.group)) reached.sentBesideGroup = true
      return bad
    },
    async search() {
      w.search(pick(['read', 'full', 'indexing', 'notConnected']))
      await store.checkAgain()
    },
    async showEmpty() {
      if (w.turn !== false) return []
      await store.checkAgain()
      if (shownFindings(sabotage).length || !result()?.reuse) return []
      const comparison = sabotage === 'complete' ? { ...result().reuse, complete: true } : result().reuse
      const { text } = reuseEmptyText(comparison)
      if (text === NONE) reached.none = true
      else reached.noneInChecked = true
      return text === NONE && w.mode !== 'full' ? ['no_false_none'] : []
    },
  }
  // the common steps are listed more often, so that walks reach fixes
  const names = [...Object.keys(steps), 'check', 'check', 'check', 'click', 'click', 'bulk', 'bulk', 'edit', 'edit', 'ignoreGroup', 'apply']

  let first = null
  await store.checkAgain()
  for (let i = 0; i < STEPS; i++) {
    const name = pick(names)
    trace.push(name)
    const bad = [...((await steps[name]()) ?? []), ...checkState(w, sabotage)]
    if (found().some((f) => hiddenMap()[f.key]?.group && !ignoredMap()[f.key])) reached.groupHides = true
    if (!bad.length) continue
    first ??= { seed, step: i, broken: [], trace: [...trace] }
    first.broken = [...new Set([...first.broken, ...bad])]
    if (!sabotage) break // a sabotaged walk goes on: one breach must not hide a later one
  }
  return first
}

async function walks(sabotage, runs = RUNS) {
  const reached = {}
  const broken = []
  for (let seed = 1; seed <= runs; seed++) {
    const bad = await walk(seed, sabotage, reached)
    if (bad) broken.push(bad)
    if (bad && !sabotage) break
  }
  return { reached, broken, names: new Set(broken.flatMap((b) => b.broken)) }
}

describe('SRS-26 model on the real code', () => {
  it('AC-3, AC-5, AC-10: no walk breaks an invariant of the Quint model', async () => {
    const { reached, broken } = await walks(null)
    expect(broken).toEqual([])
    expect(reached).toMatchObject({ partly: true, failed: true, afterTextEdit: true, undone: true, groupHides: true, sentBesideGroup: true, none: true, noneInChecked: true })
  }, 120000)

  it.each([
    ['fresh', ['applied_unchanged']],
    ['raw', ['group_hidden', 'hidden_not_sent']],
    ['all', ['no_ignored_named']],
    ['complete', ['no_false_none']],
  ])('the walks are not empty: the sabotage "%s" is found', async (sabotage, expected) => {
    const { names } = await walks(sabotage)
    for (const name of expected) expect(names).toContain(name)
  }, 120000)
})
