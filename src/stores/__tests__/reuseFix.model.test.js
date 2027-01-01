// SRS-26: specs/quint/srs26_reuse_guardrails.qnt followed on the real code. Seeded random walks over a fake file of
// three layers and two library colours (the open file's and a connected library's), with the real lint and R-1,
// reuseAssets, the store's ignore and restore, fixStore, the plugin's fix handlers, the agent's filters and the empty
// state. After every step the invariants of the model are checked, under the model's names.
// Covers FR-1.3, FR-3.3, FR-3.5 to FR-3.11, FR-4.4 to FR-4.6, FR-6.6. MODEL_RUNS raises the number of walks.
//
// The second walk below follows `place`, `finish` and the wait between them on the replacement of part 6: the real R-3,
// fixStore, fix handlers and replaceKind on three drawn parts and a component of this file and of a connected library.
// One difference from the model: it says a fix that changed nothing adds no undo step; the code leaves one empty step
// when it placed an instance and removed it again (U-8).
// Not followed: no_fix_in_move (SRS-25; only its hook is tested, in fixHandlers.test.js). The lossy fix of the first walk
// is a kind registered by this test. Its asset fix is the real `rename-asset` of SRS-25 (FR-6.3) on two colours of the
// fake file, with the user renaming them between the check and the click.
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
import { partSignature } from '@/utils/reuseParts'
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
const NEAR = '#d92d21' // almost the first library colour, for the B-9 button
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
const rename = FIX_KINDS['rename-asset']
let failing = new Set()

registerKindTexts('test-lossy', { ...KIND_TEXTS['link-colour'], preview: () => ({ changes: 'Replace', stays: 'Place', lost: 'The name' }) })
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
}
for (const [name, kind] of Object.entries(kinds)) registerFixKind(name, kind)
afterAll(() => {
  registerFixKind('link-colour', link)
  delete FIX_KINDS['test-lossy']
  registerFixKind('rename-asset', rename)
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

  const local = fake.penpot.library.local
  const red = local.createColor()
  red.color = HEX[0]
  let redGone = false
  const localColours = Object.getOwnPropertyDescriptor(local, 'colors').get
  Object.defineProperty(local, 'colors', { configurable: true, get: () => (redGone ? [] : localColours.call(local)) })

  const named = ['ink', 'sky'].map((name) => Object.assign(local.createColor(), { name, path: 'brand', color: '#654321' }))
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
    named,
    namesSeen: named.map(({ name, path }) => ({ name, path })), // what the last health check read
    acmeColour,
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
  // the "unchecked" sabotage writes whatever the asset is called by now
  registerFixKind('rename-asset', sabotage === 'unchecked' ? { ...rename, same: () => true } : rename)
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
  const lossless = action.lossless
  for (const id of changed) {
    const i = w.ids.indexOf(id)
    const at = named.indexOf(id)
    if (at < 0) { bad.push('only_named_changed'); continue }
    const [ref] = action.expects[at]
    if (pre[i].color !== ref.color || (action.kind === 'test-lossy' && pre[i].name !== ref.name)) bad.push('applied_unchanged')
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
  if (w.acmeColour.name !== 'Blue') bad.push('only_own_assets')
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
    /** The real B-9 button, with its preview; the design may change before the click. */
    async near() {
      const id = pick(w.ids)
      w.history.push(w.snap())
      w.put(id, { color: NEAR, ref: null, name: w.snap()[w.ids.indexOf(id)].name })
      w.lastFix = null
      await store.checkAgain()
      const f = store.$beautyView.get().warnings.find((x) => x.rule === 'B-9' && x.action)
      if (!f) return []
      await fix.openPreview(f.action)
      if (rnd(3) === 0) await steps.edit()
      const bad = await giveFix(f.action, { fromPreview: true })
      if (w.lastFix && w.replies.at(-1)?.payload.fixed?.length) reached.near = true
      return bad
    },
    async apply() {
      const p = fix.$fix.get().preview
      if (p) return giveFix(p.action, { fromPreview: true })
    },
    async closePreview() { fix.closePreview() },
    async assetEdit() {
      const c = pick(w.named)
      c.name = pick(['ink', 'sky', 'Ink', 'Sky', 'mist'])
    },
    async assetCheck() { w.namesSeen = w.named.map(({ name, path }) => ({ name, path })) },
    async assetFix() {
      const own = w.fake.penpot.library.local.id
      const foreign = rnd(5) === 0
      const at = foreign ? [0] : pick([[0], [1], [0, 1]])
      const seen = foreign ? [{ name: 'Blue', path: '' }] : at.map((i) => w.namesSeen[i])
      const action = actionFor('rename-asset', {
        targets: at.map((i) => ({ type: 'asset', id: foreign ? 'b' : w.named[i].id, libraryId: foreign ? 'acme' : own })),
        // a change of case and nothing else
        expects: seen.map((n) => [{ assetType: 'colour', ...n, field: 'name', to: n.name === n.name.toLowerCase() ? n.name.toUpperCase() : n.name.toLowerCase() }]),
        lossless: false,
      })
      const world = { turn: w.turn !== false }
      const pre = w.named.map((c) => c.name)
      const { undoBlockBegin } = w.fake.penpot.history
      let opened = 0
      w.fake.penpot.history.undoBlockBegin = function begin() { opened += 1; return undoBlockBegin.call(this) }
      await fix.runFix(action, { fromPreview: true })
      w.fake.penpot.history.undoBlockBegin = undoBlockBegin
      const changed = w.named.map((c, i) => i).filter((i) => w.named[i].name !== pre[i])
      const bad = []
      if (changed.some((i) => foreign || !at.includes(i))) bad.push('only_named_changed')
      if (changed.some((i) => at.includes(i) && pre[i] !== w.namesSeen[i].name)) bad.push('applied_unchanged')
      if (changed.length && opened !== 1) bad.push('one_undo')
      if (changed.length && world.turn) bad.push('no_fix_in_turn')
      if (changed.length) reached.renamed = true
      else if (!foreign && !world.turn) reached.renameLeft = true
      return bad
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
    expect(reached).toMatchObject({ near: true, partly: true, failed: true, afterTextEdit: true, undone: true, groupHides: true, sentBesideGroup: true, none: true, noneInChecked: true, renamed: true, renameLeft: true })
  }, 120000)

  it.each([
    ['fresh', ['applied_unchanged']],
    ['unchecked', ['applied_unchanged']],
    ['raw', ['group_hidden', 'hidden_not_sent']],
    ['all', ['no_ignored_named']],
    ['complete', ['no_false_none']],
  ])('the walks are not empty: the sabotage "%s" is found', async (sabotage, expected) => {
    const { names } = await walks(sabotage)
    for (const name of expected) expect(names).toContain(name)
  }, 120000)
})

// ---------------------------------------------------------------- place, the wait, finish
const replace = FIX_KINDS['replace-with-component']

/** Kinds that leave out one guard; the walks must find each. */
const REPLACE_SABOTAGE = {
  // the check after the wait always passes
  blindCheck: {
    settle: (target, pp, args, expects, made) => {
      const now = pp.currentPage.getShapeById(target.id) && replace.look(target, pp, args).expects
      return replace.settle(target, pp, args, now || expects, made, true)
    },
  },
  // the original goes before the second check
  removeFirst: {
    write: (target, pp, ...rest) => {
      replace.write(target, pp, ...rest)
      pp.currentPage.getShapeById(target.id).remove()
    },
  },
  // the instance of a stopped target stays
  leftover: {
    settle: (target, pp, args, expects, made, go) => replace.settle(target, pp, args, expects, go ? made : { ...made, id: 'none' }, go),
  },
}

async function makeParts(sabotage) {
  const acme = { id: 'acme', name: 'Acme DS', colors: [], components: [], typographies: [] }
  const fake = createFakePenpot10({ connected: [acme] })
  globalThis.penpot = fake.penpot
  resetTurnState()
  const pp = fake.penpot
  const card = (x, y, name) => {
    const b = pp.createBoard()
    b.x = x
    b.y = y
    b.resize(120, 40)
    b.name = name
    const icon = pp.createRectangle()
    icon.name = 'Icon'
    b.appendChild(icon)
    icon.resize(16, 16)
    icon.x = x + 8
    icon.y = y + 8
    const label = pp.createText('Buy')
    label.name = 'Label'
    b.appendChild(label)
    label.resize(60, 20)
    label.x = x + 40
    label.y = y + 10
    return b
  }
  const home = pp.currentPage
  const elsewhere = pp.createPage()
  const component = () => pp.library.local.createComponent([card(900, 0, 'Product')])
  const components = [component()]
  // the main of the connected component is not a layer of this page
  await pp.openPage(elsewhere)
  components.push(component())
  await pp.openPage(home)
  acme.components.push(components[1])
  const libraries = [pp.library.local.id, 'acme']
  Object.defineProperty(pp.library.local, 'components', { configurable: true, get: () => (components[0].gone ? [] : [components[0]]) })
  // the last part is a weak match: the names of the main, another fill
  const parts = [0, 1, 2].map((i) => {
    const b = card(0, i * 60, i === 2 ? 'Product' : `Card ${i}`)
    if (i === 2) b.fills = [{ fillColor: '#000000', fillOpacity: 1 }]
    return b.id
  })

  const shape = (id) => pp.currentPage.getShapeById(id)
  const all = () => Array.from(home.findShapes())
  const describeShape = (s) => [s.parent?.id, s.name, s.characters, s.x, s.y, s.interactions?.length ?? 0]
  const snap = () => new Map(all().map((s) => [s.id, JSON.stringify(describeShape(s))]))
  const under = (id) => {
    const own = shape(id)
    return own ? JSON.stringify([describeShape(own), Array.from(own.children).map(describeShape)]) : null
  }
  const instances = () => all().filter((s) => s.isComponentCopyInstance?.() || (s.component?.() && !s.isComponentMainInstance?.() && s.isComponentRoot?.()))

  registerFixKind('replace-with-component', { ...replace, ...REPLACE_SABOTAGE[sabotage] })
  store.__resetBeautyLint()
  setOld(settings)
  $streamingMessage.set(null)
  fix.$fix.set({ running: null, preview: null, result: null })
  store.$beautyPage.set({ pageId: home.id, name: 'Page 1' })

  const w = { mainId: components[0].mainInstance().id, fake, pp, home, elsewhere, parts, components, shape, snap, under, instances, removedByUser: new Set(), turn: false, hold: false, release: null, reply: null }
  pp.waitForLayoutUpdate = () => {
    if (!w.hold) return Promise.resolve()
    w.hold = false
    return new Promise((r) => { w.release = r })
  }
  store.__setBeautyTransport(async (type, payload) => {
    const res = await dispatchClientQuery(type, payload)
    if (type === T.APPLY_FIX) w.reply = res
    return res
  })
  store.setLintRunner(async (req, deps) => {
    const mains = {}
    for (const libraryId of libraries) {
      const { payload } = await dispatchClientQuery(T.READ_MAINS, { libraryId, workMs: 1000 })
      const libraryName = libraryId === 'acme' ? 'Acme DS' : 'this file'
      mains[libraryId] = {
        status: 'done',
        mains: (payload?.items ?? []).filter((i) => i.tree).map((i) => ({ id: i.id, name: i.name, path: i.path, libraryId, libraryName, set: null, props: null, signature: partSignature(i.tree) })),
      }
    }
    return runLint({ ...req, rules: ['R-3'] }, { send: deps.send, reuse: { index: null, needsLibraries: true, mains } })
  })
  return w
}

async function replaceWalk(seed, sabotage, reached) {
  const w = await makeParts(sabotage)
  const rnd = rngOf(seed * 6007 + 29)
  const pick = (list) => list[rnd(list.length)]
  const trace = []
  let flying = null // { done, action, pre, atPreview, begun, failOn }
  const opened = new Map() // preview id -> the parts as the preview read them
  const offered = () => [...store.$beautyView.get().warnings, ...store.$beautyView.get().hints].filter((f) => f.rule === 'R-3' && f.action && !f.action.unavailable)
  const editable = () => w.parts.filter((id) => w.shape(id))

  /** The wait resolves; `bad`: one call of Penpot fails from here on. */
  const finish = async () => {
    if (!flying) return []
    const { done, action, atPreview, before, begun } = flying
    const atWait = w.snap()
    const partsAtWait = new Map(action.targets.map((t) => [t.id, w.under(t.id)]))
    const mainAtWait = w.under(w.mainId)
    const world = { turn: w.turn, onPage: w.pp.currentPage.id === w.home.id, main: w.components.map((c) => c.gone) }
    if (rnd(4) === 0) {
      const step = pick(['shape.remove', 'set:name'])
      let failed = false
      w.fake.control.failOn = (n) => n === step && !failed && (failed = true)
    }
    w.release?.()
    await done
    w.fake.control.failOn = null
    w.release = null
    flying = null
    if (w.pp.currentPage.id !== w.home.id) await w.pp.openPage(w.home)
    store.$beautyPage.set({ pageId: w.home.id, name: 'Page 1' })
    return check({ action, atPreview, atWait, partsAtWait, mainAtWait, before, begun, world })
  }

  const check = ({ action, atPreview, atWait, partsAtWait, mainAtWait, before, begun, world }) => {
    const bad = []
    const named = action.targets.map((t) => t.id)
    const reply = w.reply?.success ? w.reply.payload : null
    const gone = named.filter((id) => partsAtWait.get(id) && !w.shape(id))
    const after = w.snap()
    const added = w.instances().filter((s) => !before.has(s.id))
    const unknown = reply?.unknown ?? []
    if (gone.some((id) => partsAtWait.get(id) !== atPreview.get(id))) bad.push('applied_unchanged')
    for (const [id, was] of atWait) {
      const inNamed = (shapeId) => named.includes(shapeId) || named.includes(w.shape(shapeId)?.parent?.id)
      // the layers of the named parts and of the new instances may go; nothing else changes
      if (after.has(id) && after.get(id) !== was && !inNamed(id)) bad.push('only_named_changed')
    }
    if (gone.length && world.turn) bad.push('no_fix_in_turn')
    if (gone.length && !world.onPage) bad.push('no_fix_off_page')
    if (gone.length && world.main[w.components.findIndex((c) => c.id === action.asset.id)]) bad.push('no_dead_link')
    if (gone.length && action.asset.id === w.components[0].id && mainAtWait !== atPreview.get(w.mainId)) bad.push('no_changed_asset')
    if (!reply) {
      if (gone.length || added.length) bad.push('report_exact')
      return bad
    }
    const { fixed, skipped, failed } = reply
    const told = [...fixed, ...skipped, ...failed, ...unknown]
    if (told.length !== named.length || new Set(told).size !== named.length || !named.every((id) => told.includes(id))) bad.push('report_exact')
    if (JSON.stringify([...fixed].sort()) !== JSON.stringify([...gone].sort())) bad.push('report_exact')
    if (named.some((id) => !fixed.includes(id) && !unknown.includes(id) && atPreview.get(id) && !w.removedByUser.has(id) && !w.shape(id))) bad.push('failed_kept')
    if (added.length > fixed.length + unknown.length) bad.push('no_leftover')
    if (w.fake.history.begun - begun !== 1 || w.fake.history.open !== 0) bad.push('one_undo')
    if (fixed.length) reached.wentOn = true
    if (skipped.length) reached.stopped = true
    if (failed.length) reached.failed = true
    if (fixed.length === 2) reached.all = true // both strong matches at once
    if (fixed.includes(w.parts[2])) reached.weak = true
    return bad
  }

  const steps = {
    async edit() {
      const id = pick(editable())
      if (!id) return
      const part = w.shape(id)
      if (w.pp.currentPage.id !== w.home.id) return
      const what = rnd(3)
      if (what === 0) Array.from(part.children).find((s) => s.name === 'Label').characters = `t${rnd(3)}`
      else if (what === 1) part.name = `Card ${rnd(5)}`
      else if (rnd(3) === 0) {
        part.remove()
        w.removedByUser.add(id)
      }
    },
    async world() {
      const what = rnd(6)
      if (what === 0) {
        w.turn = !w.turn
        if (w.turn) beginTurn({ turnId: 't', label: '' })
        else endTurn({ turnId: 't' })
        $streamingMessage.set(w.turn ? { isStreaming: true } : null)
      } else if (what === 1) {
        const off = w.pp.currentPage.id === w.home.id
        await w.pp.openPage(off ? w.elsewhere : w.home)
        store.$beautyPage.set({ pageId: off ? w.elsewhere.id : w.home.id, name: 'Page' })
      } else if (what === 2 && flying) w.components[0].gone = true
      else if (what === 3 && flying && w.pp.currentPage.id === w.home.id && w.shape(w.mainId)) {
        Array.from(w.shape(w.mainId).children).find((s) => s.name === 'Label').characters = `m${rnd(3)}`
      }
      else {
        if (w.turn) endTurn({ turnId: 't' })
        w.turn = false
        $streamingMessage.set(null)
        await w.pp.openPage(w.home)
        store.$beautyPage.set({ pageId: w.home.id, name: 'Page 1' })
        w.components[0].gone = false
      }
    },
    async check() { if (w.pp.currentPage.id === w.home.id) await store.checkAgain() },
    async ignore() {
      const f = pick(offered())
      if (f && rnd(3) === 0) store.ignoreFinding(f, 'hide')
    },
    async openPreview() {
      // fixes are followed on one page; another one is only somewhere to go during the wait
      if (flying || w.pp.currentPage.id !== w.home.id || store.$beautyLint.get().result?.scope.pageId !== w.home.id) return
      const list = offered()
      const f = pick(list)
      if (!f) return
      const action = rnd(2) ? f.action : bulkAction(list.filter((x) => x.asset.id === f.asset.id && x.level === f.level))
      const read = new Map(Array.from(w.home.root.children, (s) => [s.id, w.under(s.id)]))
      await fix.openPreview(action)
      opened.set(fix.$fix.get().preview?.id, read)
    },
    /** The click of the preview, up to the wait. */
    async place() {
      const preview = fix.$fix.get().preview
      if (flying || w.pp.currentPage.id !== w.home.id || !preview?.parts?.send?.targets.length) return
      const begun = w.fake.history.begun
      const before = new Set(w.instances().map((s) => s.id))
      w.reply = null
      w.hold = true
      let over = false
      const done = fix.runFix(preview.action, { fromPreview: true }).then(() => { over = true })
      for (let i = 0; i < 200 && !over && !w.release; i++) await Promise.resolve()
      w.hold = false
      if (w.release) flying = { done, action: { targets: preview.parts.send.targets, asset: preview.action.asset }, atPreview: opened.get(preview.id), before, begun }
      else await done
    },
    finish,
  }
  const names = [...Object.keys(steps), 'openPreview', 'openPreview', 'place', 'place', 'finish', 'finish', 'check']

  let first = null
  await store.checkAgain()
  for (let i = 0; i < STEPS; i++) {
    const name = pick(names)
    trace.push(name)
    const bad = (await steps[name]()) ?? []
    if (!bad.length) continue
    first ??= { seed, step: i, broken: [], trace: [...trace] }
    first.broken = [...new Set([...first.broken, ...bad])]
    if (!sabotage) break
  }
  await finish()
  return first
}

async function replaceWalks(sabotage, runs = RUNS) {
  const reached = {}
  const broken = []
  for (let seed = 1; seed <= runs; seed++) {
    const bad = await replaceWalk(seed, sabotage, reached)
    if (bad) broken.push(bad)
    if (bad && !sabotage) break
  }
  return { reached, broken, names: new Set(broken.flatMap((b) => b.broken)) }
}

describe('SRS-26 model on the real code: place, wait and finish', () => {
  afterAll(() => registerFixKind('replace-with-component', replace))

  it('AC-1, AC-3: no walk breaks an invariant while a replacement waits and ends', async () => {
    const { reached, broken } = await replaceWalks(null)
    expect(broken).toEqual([])
    expect(reached).toMatchObject({ wentOn: true, stopped: true, failed: true, all: true, weak: true })
  }, 120000)

  it.each([
    ['blindCheck', 'applied_unchanged'],
    ['removeFirst', 'failed_kept'],
    ['leftover', 'no_leftover'],
  ])('the walks are not empty: the sabotage "%s" is found', async (sabotage, expected) => {
    const { names } = await replaceWalks(sabotage)
    expect(names).toContain(expected)
  }, 120000)
})

// ---------------------------------------------------------------- the third walk: a lossless fix that waits
// The real R-6, fix store, handlers and `useToken` (FR-3.6, FR-5.5), with a wait that the walk ends.
const useToken = FIX_KINDS['use-token']
const CORNERS = ['borderRadiusTopLeft', 'borderRadiusTopRight', 'borderRadiusBottomRight', 'borderRadiusBottomLeft']

const TOKEN_SABOTAGE = {
  // the check after the wait always passes
  blindCheck: { settle: (target, pp, args, expects, made) => useToken.settle(target, pp, args, [{ property: 'radius', value: pp.currentPage.getShapeById(target.id).borderRadius }], made, true) },
  // the block closes after the layout wait, before Penpot has written the tokens (TR-1)
  noHold: { wait: () => Promise.resolve('ok') },
  // a token that is there does not stop the write, so a second apply takes it off
  onTop: { same: () => true },
}

async function makeTokens(sabotage) {
  const fake = createFakePenpot10({ tokenDelayMs: 1 })
  globalThis.penpot = fake.penpot
  resetTurnState()
  const pp = fake.penpot
  const set = pp.library.local.tokens.addSet({ name: 'core', active: true })
  set.addToken({ type: 'borderRadius', name: 'radius.md', value: '8' })
  set.addToken({ type: 'borderRadius', name: 'radius.sm', value: '4' })
  const ids = [0, 1, 2].map(() => { const r = pp.createRectangle(); r.borderRadius = 8; return r.id })
  const other = pp.createRectangle()
  other.borderRadius = 4
  fake.record(other.id).tokens = Object.fromEntries(CORNERS.map((c) => [c, 'radius.sm']))

  const kind = { ...useToken, ...TOKEN_SABOTAGE[sabotage] }
  // the walk ends the wait: what it does meanwhile happens between the click and the check after it
  registerFixKind('use-token', {
    ...kind,
    wait: sabotage === 'noHold' ? kind.wait : async (mades) => {
      if (w.hold) {
        // Penpot writes the tokens first: what the user does now lands after them
        await new Promise((resolve) => { setTimeout(resolve, 3) })
        w.hold = false
        await new Promise((resolve) => { w.release = resolve })
      }
      return kind.wait(mades)
    },
  })
  store.__resetBeautyLint()
  setOld(settings)
  $streamingMessage.set(null)
  fix.$fix.set({ running: null, preview: null, result: null })
  const home = pp.currentPage
  store.$beautyPage.set({ pageId: home.id, name: 'Page 1' })
  const w = { fake, pp, home, elsewhere: pp.createPage(), ids, turn: false, onPage: true, hold: false, release: null, reply: null }
  store.__setBeautyTransport(async (type, payload) => {
    const res = await dispatchClientQuery(type, payload)
    if (type === T.APPLY_FIX) w.reply = res
    return res
  })
  store.setLintRunner((req, deps) => runLint({ ...req, rules: ['R-6'] }, { send: deps.send, reuse: { index: null, needsLibraries: true, mains: {} } }))
  return w
}

async function tokenWalk(seed, sabotage, reached) {
  const w = await makeTokens(sabotage)
  const rnd = rngOf(seed * 4831 + 7)
  const pick = (list) => list[rnd(list.length)]
  let flying = null // { done, named, before, begun }
  const layer = (id) => w.fake.record(id)
  const state = () => new Map(w.ids.map((id) => [id, { radius: layer(id).borderRadius, tokens: { ...(layer(id).tokens ?? {}) } }]))
  const byHand = new Map() // id -> the token name the user put on
  const ours = (id) => CORNERS.filter((c) => layer(id).tokens?.[c] === 'radius.md').length

  const check = ({ named, before, begun }) => {
    const bad = []
    const reply = w.reply?.success ? w.reply.payload : null
    const { fixed = [], skipped = [], failed = [], unknown = [] } = reply ?? {}
    const told = [...fixed, ...skipped, ...failed, ...unknown]
    if (reply && (told.length !== named.length || !named.every((id) => told.includes(id)))) bad.push('report_exact')
    for (const id of w.ids) {
      if (fixed.includes(id)) {
        if (before.get(id).radius !== 8 || layer(id).borderRadius !== 8 || ours(id) !== 4) bad.push('applied_unchanged')
      } else if (named.includes(id) && !unknown.includes(id) && ours(id) && before.get(id).tokens[CORNERS[0]] !== 'radius.md' && byHand.get(id) !== 'radius.md') bad.push('no_leftover')
      const mine = byHand.get(id)
      if (mine && CORNERS.some((c) => layer(id).tokens?.[c] !== mine)) bad.push('keeps_other_link')
      if (before.get(id).radius !== layer(id).borderRadius && !w.edited?.has(id)) bad.push('lossless_loses_nothing')
    }
    if (fixed.length && (w.turn || !w.onPage)) bad.push('no_fix_in_turn_or_off_page')
    if (reply && (w.fake.history.begun - begun !== 1 || w.fake.history.open !== 0 || w.fake.history.loose)) bad.push('one_undo')
    if (fixed.length) reached.wentOn = true
    if (skipped.length) reached.stopped = true
    if (failed.length) reached.failed = true
    if (fixed.length === 3) reached.all = true
    return bad
  }

  const finish = async () => {
    if (!flying) return []
    const { done } = flying
    w.release?.()
    await done
    await new Promise((resolve) => setTimeout(resolve, 3)) // what Penpot writes late arrives
    w.release = null
    const was = flying
    flying = null
    const bad = check(was)
    if (!w.onPage) { await w.pp.openPage(w.home); w.onPage = true; store.$beautyPage.set({ pageId: w.home.id, name: 'Page 1' }) }
    return bad
  }

  const steps = {
    async edit() {
      const id = pick(w.ids)
      layer(id).borderRadius = pick([8, 8, 12])
      w.edited?.add(id)
    },
    async byHand() {
      const id = pick(w.ids)
      // the same token put on by hand during the wait cannot be told from ours
      const name = flying ? 'radius.own' : pick(['radius.md', 'radius.own'])
      layer(id).tokens = Object.fromEntries(CORNERS.map((c) => [c, name]))
      byHand.set(id, name)
    },
    async world() {
      if (rnd(2)) {
        w.turn = !w.turn
        if (w.turn) beginTurn({ turnId: 't', label: '' })
        else endTurn({ turnId: 't' })
        $streamingMessage.set(w.turn ? { isStreaming: true } : null)
      } else {
        w.onPage = !w.onPage
        await w.pp.openPage(w.onPage ? w.home : w.elsewhere)
        store.$beautyPage.set({ pageId: w.onPage ? w.home.id : w.elsewhere.id, name: 'Page' })
      }
    },
    async reset() {
      if (flying) return
      endTurn({ turnId: 't' })
      w.turn = false
      $streamingMessage.set(null)
      await w.pp.openPage(w.home)
      w.onPage = true
      store.$beautyPage.set({ pageId: w.home.id, name: 'Page 1' })
      for (const id of w.ids) { layer(id).borderRadius = 8; layer(id).tokens = {}; byHand.delete(id) }
      await store.checkAgain()
    },
    async check() { if (w.onPage) await store.checkAgain() },
    /** The click, up to the wait; Penpot fails for one layer now and then. */
    async click() {
      if (flying || !w.onPage) return
      const list = store.$beautyView.get().hints.filter((f) => f.rule === 'R-6' && f.action && !f.action.unavailable)
      const f = pick(list)
      if (!f) return
      const action = rnd(2) ? f.action : bulkAction(list.filter((x) => x.asset.id === f.asset.id))
      const before = state()
      const begun = w.fake.history.begun
      const failAt = rnd(5) === 0 ? rnd(action.targets.length) : -1
      let n = 0
      w.fake.control.failOn = (step) => step === 'shape.applyToken' && n++ === failAt
      w.reply = null
      w.hold = true
      w.edited = new Set()
      let over = false
      const done = fix.runFix(action).then(() => { over = true })
      for (let i = 0; i < 200 && !over && !w.release; i++) await new Promise((resolve) => { setTimeout(resolve, 1) })
      w.hold = false
      w.fake.control.failOn = null
      const flight = { done, named: action.targets.map((t) => t.id), before, begun }
      if (w.release) flying = flight
      else {
        await done
        await new Promise((resolve) => { setTimeout(resolve, 3) }) // what Penpot writes late arrives
        return check(flight)
      }
    },
    finish,
  }
  const names = [...Object.keys(steps), 'click', 'click', 'finish', 'finish', 'check', 'reset']

  let first = null
  await store.checkAgain()
  for (let i = 0; i < STEPS; i++) {
    const name = pick(names)
    const bad = (await steps[name]()) ?? []
    if (!bad.length) continue
    first ??= { seed, step: i, broken: [] }
    first.broken = [...new Set([...first.broken, ...bad])]
    if (!sabotage) break
  }
  const bad = await finish()
  if (bad.length && !first) first = { seed, step: STEPS, broken: bad }
  else if (bad.length) first.broken = [...new Set([...first.broken, ...bad])]
  return first
}

async function tokenWalks(sabotage, runs = RUNS) {
  const reached = {}
  const broken = []
  for (let seed = 1; seed <= runs; seed++) {
    const bad = await tokenWalk(seed, sabotage, reached)
    if (bad) broken.push(bad)
    if (bad && !sabotage) break
  }
  return { reached, broken, names: new Set(broken.flatMap((b) => b.broken)) }
}

describe('SRS-26 model on the real code: a token link that waits', () => {
  afterAll(() => { registerFixKind('use-token', useToken) })

  it('AC-1, AC-3: no walk breaks an invariant while a token link waits and ends', async () => {
    const { reached, broken } = await tokenWalks(null)
    expect(broken).toEqual([])
    expect(reached).toMatchObject({ wentOn: true, stopped: true, failed: true, all: true })
  }, 120000)

  it.each([
    ['blindCheck', 'applied_unchanged'],
    ['onTop', 'keeps_other_link'],
    ['noHold', 'one_undo'],
  ])('the walks are not empty: the sabotage "%s" is found', async (sabotage, expected) => {
    // onTop: a wait for a token it took off lasts 3 s, so fewer walks
    const { names } = await tokenWalks(sabotage, sabotage === 'onTop' ? 15 : undefined)
    expect(names).toContain(expected)
  }, 120000)
})
