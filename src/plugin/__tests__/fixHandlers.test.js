// SRS-26 FR-3.5 to FR-3.9, FR-3.14, FR-5.1: CHECK_FIX and APPLY_FIX.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'
import { dispatchClientQuery } from '../dispatch'
import { beginTurn, endTurn, resetTurnState } from '../api10/turnState'
import { handleTurnChanges, resetTouched } from '../api10/touched'
import { setWriteNotifier } from '../projectAssets'
import { fixHandlers, setMoveProbe } from '../fixHandlers'
import { registerFixKind, FIX_KINDS } from '../fixKinds'
import { ClientQueryType as T } from '../../types/types'

let fake
let colour
beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
  resetTouched()
  setMoveProbe(() => false)
  colour = fake.penpot.library.local.createColor()
  colour.color = '#D92D20'
})
afterEach(() => { setWriteNotifier(null); delete globalThis.penpot })

const layer = (extra = {}) => {
  const r = fake.penpot.createRectangle()
  r.fills = [{ fillColor: '#D92D20', fillOpacity: 1 }]
  Object.assign(r, extra)
  return r
}
const paint = (over = {}) => ({ property: 'fill', index: 0, color: '#d92d20', opacity: 1, refId: null, token: false, ...over })
const payload = (shapes, over = {}) => ({
  kind: 'link-colour', pageId: fake.penpot.currentPage.id, targets: shapes.map((s) => ({ type: 'layer', id: s.id })),
  expects: shapes.map(() => [paint()]), asset: { type: 'colour', id: colour.id, value: { color: '#d92d20', opacity: 1 } },
  args: { colorId: colour.id, libraryId: fake.penpot.library.local.id }, fromPanel: true, ...over,
})
const apply = (p) => dispatchClientQuery(T.APPLY_FIX, p)
const check = (p) => dispatchClientQuery(T.CHECK_FIX, p)
const fills = (s) => Array.from(s.fills)
const writes = () => fake.calls.filter((c) => c.startsWith('set:')).length
const reason = async (p) => (await apply(p)).payload.reason

describe('SRS-26 AC-3 safe apply', () => {
  it('AC-3: links the paint, keeps the other fills, the opacity and the stroke width (FR-5.1)', async () => {
    const a = layer({ fills: [{ fillColor: '#D92D20', fillOpacity: 0.5 }, { fillColor: '#000000', fillOpacity: 1 }], strokes: [{ strokeColor: '#D92D20', strokeOpacity: 1, strokeWidth: 4, strokeStyle: 'dashed', strokeAlignment: 'outer' }] })
    const p = payload([a], { expects: [[paint({ opacity: 0.5 }), paint({ property: 'stroke' })]] })
    colour.opacity = 1
    const r = await apply(p)
    expect(r.payload).toMatchObject({ fixed: [a.id], skipped: [], failed: [] })
    expect(fills(a)[0]).toMatchObject({ fillColorRefId: colour.id, fillOpacity: 0.5 })
    expect(fills(a)[1]).toEqual({ fillColor: '#000000', fillOpacity: 1 })
    expect(a.strokes[0]).toMatchObject({ strokeColorRefId: colour.id, strokeWidth: 4, strokeStyle: 'dashed', strokeAlignment: 'outer' })
  })

  it('AC-3: an unrelated edit does not stop a link; a link or a token the user made meanwhile is kept', async () => {
    const a = layer({ name: 'renamed', opacity: 0.4 })
    const linked = layer({ fills: [{ fillColor: '#D92D20', fillOpacity: 1, fillColorRefId: 'other' }] })
    const tokened = layer()
    fake.record(tokened.id).tokens = { fill: 'color.danger' }
    const changed = layer({ fills: [{ fillColor: '#000000', fillOpacity: 1 }] })
    const r = await apply(payload([a, linked, tokened, changed]))
    expect(r.payload.fixed).toEqual([a.id])
    expect(r.payload.skipped).toEqual([linked.id, tokened.id, changed.id])
    expect(fills(linked)[0].fillColorRefId).toBe('other')
  })

  it('AC-3: a deleted asset, a new value, a running turn, a running move, a wrong page and an asset of another file change nothing', async () => {
    const a = layer()
    const before = writes()
    expect(await reason(payload([a], { args: { colorId: 'gone', libraryId: fake.penpot.library.local.id } }))).toBe('asset-gone')
    expect(await reason(payload([a], { asset: { type: 'colour', value: { color: '#000000', opacity: 1 } } }))).toBe('asset-changed')
    beginTurn({ turnId: 't', label: '' })
    expect(await reason(payload([a]))).toBe('turn')
    endTurn({ turnId: 't' })
    setMoveProbe(() => true)
    expect(await reason(payload([a]))).toBe('move')
    setMoveProbe(() => false)
    expect(await reason(payload([a], { pageId: 'other' }))).toBe('page')
    registerFixKind('test-asset', { ...FIX_KINDS['link-colour'], target: 'asset' })
    expect(await reason(payload([], { kind: 'test-asset', pageId: null, targets: [{ type: 'asset', id: 'x', libraryId: 'else' }], expects: [[]] }))).toBe('foreign')
    delete FIX_KINDS['test-asset']
    expect(writes()).toBe(before)
  })

  it('AC-3: a second fix while one runs is refused', async () => {
    const a = layer()
    let release
    registerFixKind('slow', { ...FIX_KINDS['link-colour'], hold: true })
    fake.penpot.waitForLayoutUpdate = () => new Promise((r) => { release = r })
    const first = apply(payload([a], { kind: 'slow' }))
    await new Promise((r) => setTimeout(r, 5))
    expect(await reason(payload([a]))).toBe('busy')
    release()
    await first
    expect(await reason(payload([a]))).toBeUndefined()
    delete FIX_KINDS.slow
  })

  it('AC-3: layers not named never change, and an asset fix runs whatever page is open', async () => {
    const a = layer()
    const b = layer()
    const snapshot = JSON.stringify(fills(b))
    await apply(payload([a]))
    expect(JSON.stringify(fills(b))).toBe(snapshot)
    const written = []
    registerFixKind('test-asset', {
      target: 'asset', check: () => ({ args: {} }), read: (t) => t.id, same: () => true, write: (t) => written.push(t.id), wrote: () => true, restore: () => {},
    })
    const r = await apply({ kind: 'test-asset', pageId: null, targets: [{ type: 'asset', id: 'c1', libraryId: fake.penpot.library.local.id }], expects: [null], args: {}, fromPanel: true })
    expect(r.payload.fixed).toEqual(['c1'])
    delete FIX_KINDS['test-asset']
  })

  it('AC-5: 101 targets are refused, and so are mixed or repeated targets', async () => {
    const many = Array.from({ length: 101 }, (_, i) => ({ type: 'layer', id: `s${i}` }))
    expect(await reason(payload([], { targets: many, expects: many.map(() => [paint()]) }))).toBe('bad')
    const a = layer()
    expect(await reason(payload([a, a]))).toBe('bad')
    expect(await reason(payload([a], { kind: 'nope' }))).toBe('bad')
  })

  it('AC-3: CHECK_FIX reads and writes nothing', async () => {
    const a = layer()
    const before = writes()
    expect((await check(payload([a]))).payload.fixed).toEqual([a.id])
    expect(writes()).toBe(before)
    expect(fixHandlers[T.CHECK_FIX].gate).toEqual({})
  })
})

describe('SRS-26 undo, turn record and index', () => {
  it('AC-4 (FR-3.8): one click is one undo block with all its writes', async () => {
    const list = [layer(), layer(), layer()]
    const begun = fake.history.begun
    await apply(payload(list))
    expect(fake.history.begun).toBe(begun + 1)
    expect(fake.history.open).toBe(0)
  })

  it('AC-4: a click that changes nothing writes nothing', async () => {
    const a = layer({ fills: [{ fillColor: '#000000', fillOpacity: 1 }] })
    const before = writes()
    await apply(payload([a]))
    expect(writes()).toBe(before)
  })

  it('AC-6: the layers of a fix are not in the turn record', async () => {
    beginTurn({ turnId: 't', label: '' })
    endTurn({ turnId: 't' })
    const a = layer()
    await apply(payload([a]))
    const changes = handleTurnChanges({})
    expect(JSON.stringify(await changes)).not.toContain(a.id)
  })

  it('AC-3 (FR-3.14): after a fix the SRS-23 notifier was called before any save', async () => {
    const a = layer()
    const seen = []
    setWriteNotifier(() => seen.push(fills(a)[0].fillColorRefId ?? null))
    await apply(payload([a]))
    expect(seen.length).toBeGreaterThan(0)
  })
})

describe('SRS-26 FR-3.9 read back', () => {
  const link = FIX_KINDS['link-colour']
  afterEach(() => registerFixKind('link-colour', link))

  it('AC-3: a write that changes another fill, or the opacity, is failed and put back', async () => {
    for (const spoil of [(list) => [list[0], { ...list[1], fillColor: '#111111' }], (list) => [{ ...list[0], fillOpacity: 0.2 }, list[1]]]) {
      const a = layer({ fills: [{ fillColor: '#D92D20', fillOpacity: 1 }, { fillColor: '#000000', fillOpacity: 1 }] })
      registerFixKind('link-colour', { ...link, write: (...args) => { link.write(...args); a.fills = spoil(Array.from(a.fills)) } })
      const before = JSON.stringify(fills(a))
      expect((await apply(payload([a]))).payload).toMatchObject({ fixed: [], failed: [a.id] })
      expect(JSON.stringify(fills(a))).toBe(before)
    }
  })

  it('AC-3: a layer that could not be put back is "unknown", not "failed"', async () => {
    const a = layer()
    registerFixKind('link-colour', { ...link, wrote: () => false, restore: () => {} })
    expect((await apply(payload([a]))).payload).toMatchObject({ fixed: [], failed: [], unknown: [a.id] })
  })

  it('FR-3.6: without the value of the asset nothing is written, and a 3 digit hex is the same colour', async () => {
    const a = layer()
    expect(await reason(payload([a], { asset: { type: 'colour', id: colour.id } }))).toBe('bad')
    colour.color = '#F00'
    a.fills = [{ fillColor: '#ff0000', fillOpacity: 1 }]
    const p = payload([a], { expects: [[paint({ color: '#ff0000' })]], asset: { type: 'colour', id: colour.id, value: { color: '#ff0000', opacity: 1 } } })
    expect((await check(p)).payload.fixed).toEqual([a.id])
  })

  it('FR-3.4: a kind may give its preview what it read now', async () => {
    registerFixKind('test-preview', { ...link, preview: (pp, { targets }) => ({ lost: `${targets.length} name` }) })
    expect((await check(payload([layer()], { kind: 'test-preview' }))).payload.preview).toEqual({ lost: '1 name' })
    delete FIX_KINDS['test-preview']
  })
})

describe('SRS-26 FR-3.9 the other fills, as Penpot gives them back', () => {
  const link = FIX_KINDS['link-colour']
  afterEach(() => registerFixKind('link-colour', link))
  const other = { fillOpacity: 0.5, fillColorGradient: { type: 'linear', startX: 0.1, stops: [{ color: '#000000', offset: 0 }] } }
  const again = { fillColorGradient: { stops: [{ offset: 0, color: '#000000', opacity: null }], startX: 0.10000000001, type: 'linear' }, fillImage: null, fillOpacity: 0.5 }

  it('AC-3: another key order, null for missing and rounding do not undo a good link', async () => {
    const a = layer({ fills: [{ fillColor: '#D92D20', fillOpacity: 1 }, other] })
    registerFixKind('link-colour', { ...link, write: (...args) => { link.write(...args); a.fills = [a.fills[0], again] } })
    expect((await apply(payload([a]))).payload).toMatchObject({ fixed: [a.id], failed: [] })
  })
})

describe('SRS-26 FR-3.6 a kind that waits, in the handler', () => {
  let stop
  beforeEach(() => {
    stop = null
    registerFixKind('wait-test', {
      target: 'layer',
      max: 2,
      check: () => (stop ? { reason: stop } : { args: {} }),
      read: (t) => ({ t }),
      same: () => true,
      write: () => {},
      wrote: () => true,
      restore: () => true,
      settle: (t, _pp, _a, _e, _m, go) => (go ? 'fixed' : 'skipped'),
    })
  })
  afterEach(() => { delete FIX_KINDS['wait-test'] })
  const p = (ids) => ({ kind: 'wait-test', pageId: fake.penpot.currentPage.id, targets: ids.map((id) => ({ type: 'layer', id })), expects: ids.map(() => null), args: {}, fromPanel: true })
  const during = (change) => { fake.penpot.waitForLayoutUpdate = async () => change() }

  it('AC-4 (FR-3.8): both passes and both waits are inside one undo block', async () => {
    const open = []
    during(() => open.push(fake.history.open))
    expect((await apply(p(['a']))).payload.fixed).toEqual(['a'])
    expect(open).toEqual([1, 1])
    expect(fake.history.begun).toBe(1)
  })

  it('AC-3: a turn, a deleted asset or another page during the wait stops it, with the reason', async () => {
    during(() => beginTurn({ turnId: 't' }))
    expect((await apply(p(['a']))).payload).toMatchObject({ fixed: [], skipped: ['a'], reason: 'turn' })
    endTurn({ turnId: 't' })
    during(() => { stop = 'asset-gone' })
    expect((await apply(p(['a']))).payload).toMatchObject({ skipped: ['a'], reason: 'asset-gone' })
    stop = null
    const first = fake.penpot.currentPage
    const other = fake.penpot.createPage()
    during(() => fake.penpot.openPage(other))
    expect((await apply(p(['a']))).payload).toMatchObject({ skipped: ['a'], reason: 'page' })
    expect(first.id).not.toBe(other.id)
  })

  it('AC-5 (FR-3.11): more targets than the kind allows are refused', async () => {
    expect((await apply(p(['a', 'b', 'c']))).payload.reason).toBe('bad')
  })
})

describe('SRS-26 FR-1.7 the link of a near colour', () => {
  const near = () => layer({ fills: [{ fillColor: '#D92D21', fillOpacity: 0.5 }, { fillColor: '#000000', fillOpacity: 1 }] })
  const nearPaint = paint({ color: '#d92d21', opacity: 0.5 })
  const p = (shapes, over = {}) => payload(shapes, { expects: shapes.map(() => [nearPaint]), ...over })

  it('AC-3: changes the colour and links it, keeps the opacity and the other fill', async () => {
    const a = near()
    expect((await apply(p([a]))).payload).toMatchObject({ fixed: [a.id], skipped: [], failed: [] })
    expect(fills(a)[0]).toMatchObject({ fillColor: '#D92D20', fillColorRefId: colour.id, fillOpacity: 0.5 })
    expect(fills(a)[1]).toEqual({ fillColor: '#000000', fillOpacity: 1 })
  })

  it('AC-3: a layer recoloured or linked since is left alone; a changed or gone colour changes nothing', async () => {
    const recoloured = near()
    recoloured.fills = [{ fillColor: '#123456', fillOpacity: 0.5 }]
    const linked = near()
    linked.fills = [{ fillColor: '#D92D21', fillOpacity: 0.5, fillColorRefId: 'other' }]
    const a = near()
    expect((await apply(p([recoloured, linked, a]))).payload).toMatchObject({ fixed: [a.id], skipped: [recoloured.id, linked.id] })
    const b = near()
    colour.color = '#000000'
    expect(await reason(p([b]))).toBe('asset-changed')
    expect(await reason(p([b], { args: { colorId: 'gone', libraryId: fake.penpot.library.local.id } }))).toBe('asset-gone')
    expect(fills(b)[0].fillColor).toBe('#D92D21')
  })
})

describe('SRS-26 FR-5.5 use-token', () => {
  let token
  beforeEach(() => {
    token = fake.penpot.library.local.tokens.addSet({ name: 'core', active: true }).addToken({ type: 'borderRadius', name: 'radius.md', value: '8' })
  })
  const box = (radius = 8) => { const r = fake.penpot.createRectangle(); r.borderRadius = radius; return r }
  const p = (shapes, over = {}) => payload(shapes, {
    kind: 'use-token', expects: shapes.map(() => [{ property: 'radius', value: 8 }]),
    asset: { type: 'token', id: token.id, value: { type: 'borderRadius', value: 8 } }, args: { tokenId: token.id }, ...over,
  })
  const onWait = (fn) => { const wait = fake.penpot.waitForLayoutUpdate; let once = false; fake.penpot.waitForLayoutUpdate = () => { if (!once) { once = true; fn() } return wait() } }
  const corners = ['borderRadiusTopLeft', 'borderRadiusTopRight', 'borderRadiusBottomRight', 'borderRadiusBottomLeft']
  const on = Object.fromEntries(corners.map((c) => [c, 'radius.md']))

  it('AC-3: applies after the wait, in one undo block', async () => {
    const a = box()
    const b = box()
    const begun = fake.history.begun
    expect((await apply(p([a, b]))).payload).toMatchObject({ fixed: [a.id, b.id], skipped: [], failed: [] })
    expect(a.tokens).toEqual(on)
    expect(fake.history.begun - begun).toBe(1)
    expect(fake.history.open).toBe(0)
  })

  it('AC-3: a token already there is kept, and another value is left alone', async () => {
    const mine = box()
    fake.record(mine.id).tokens = { ...on }
    const other = box(9)
    expect((await apply(p([mine, other]))).payload).toMatchObject({ fixed: [], skipped: [mine.id, other.id] })
    expect(mine.tokens).toEqual(on)
  })

  it('AC-3: a token the user puts on during the wait is kept', async () => {
    const a = box()
    onWait(() => { queueMicrotask(() => { fake.record(a.id).tokens = { ...on, borderRadiusTopLeft: 'radius.own' } }) })
    expect((await apply(p([a]))).payload).toMatchObject({ fixed: [], skipped: [a.id] })
    expect(a.tokens).toEqual({ borderRadiusTopLeft: 'radius.own' })
  })

  it('AC-3: value edited, turn started or page changed during the wait: the token is taken off', async () => {
    const edited = box()
    onWait(() => { edited.borderRadius = 12 })
    expect((await apply(p([edited]))).payload.skipped).toEqual([edited.id])
    expect(edited.tokens).toEqual({})
    const inTurn = box()
    onWait(() => beginTurn({ turnId: 't', label: '' }))
    expect((await apply(p([inTurn]))).payload).toMatchObject({ reason: 'turn', skipped: [inTurn.id] })
    expect(inTurn.tokens).toEqual({})
    endTurn({ turnId: 't' })
    const other = fake.penpot.createPage()
    const home = fake.penpot.currentPage
    const away = box()
    onWait(() => { fake.penpot.openPage(other) })
    expect((await apply(p([away]))).payload).toMatchObject({ reason: 'page', unknown: [away.id], fixed: [] })
    await fake.penpot.openPage(home)
    // the page of the finding is not the open one: nothing at all
    expect(await reason(p([box()], { pageId: 'elsewhere' }))).toBe('page')
  })

  it('AC-3: a gone or changed token changes nothing', async () => {
    const a = box()
    expect(await reason(p([a], { args: { tokenId: 'gone' } }))).toBe('asset-gone')
    expect(await reason(p([a], { asset: { type: 'token', id: token.id, value: { type: 'borderRadius', value: 4 } } }))).toBe('asset-changed')
    expect(a.tokens).toEqual({})
  })

  // TR-1: waitForLayoutUpdate ends before Penpot has written a token
  it('AC-3: holds the undo block until every layer shows its token, which comes after the layout wait', async () => {
    const a = box()
    const layers = [a, box(), box()]
    await fake.penpot.waitForLayoutUpdate()
    a.applyToken(token, corners)
    await fake.penpot.waitForLayoutUpdate()
    expect(a.tokens).toEqual({}) // the fake as Penpot: not there when the layout wait ends
    await new Promise((r) => setTimeout(r, 40))
    a.applyToken(token, corners)
    await new Promise((r) => setTimeout(r, 40))
    const loose = fake.history.loose
    let atLayout
    onWait(() => { atLayout = a.tokens })
    expect((await apply(p(layers))).payload).toMatchObject({ fixed: layers.map((l) => l.id), failed: [] })
    expect(atLayout).toEqual(on) // the layout is waited for again, once the tokens are there
    expect([fake.history.loose - loose, fake.history.open]).toEqual([0, 0])
  })

  it('AC-3: a layer that cannot take the property is failed after 3 s, and the others stay', async () => {
    const takes = box()
    const never = box()
    fake.record(never.id).type = 'text' // a text takes no corner radius, and Penpot gives no error
    const started = Date.now()
    expect((await apply(p([takes, never]))).payload).toMatchObject({ fixed: [takes.id], failed: [never.id], skipped: [] })
    expect(Date.now() - started).toBeGreaterThanOrEqual(3000)
    expect(takes.tokens).toEqual(on)
    expect([fake.history.loose, fake.history.open]).toEqual([0, 0])
  }, 10000)

  it('AC-3: a layer that cannot take the token holds the block once, not twice', async () => {
    const takes = box()
    const never = box()
    fake.record(never.id).type = 'text'
    const started = Date.now()
    expect((await apply(p([takes, never]))).payload).toMatchObject({ fixed: [takes.id], failed: [never.id] })
    expect(Date.now() - started).toBeLessThan(4000)
  }, 10000)

  it.each([[4000, false], [7000, true]])('AC-3: no token after %i ms on any layer: not known, not failed (turn: %s)', async (ms, turn) => {
    fake = createFakePenpot10({ tokenDelayMs: ms })
    globalThis.penpot = fake.penpot
    token = fake.penpot.library.local.tokens.addSet({ name: 'core', active: true }).addToken({ type: 'borderRadius', name: 'radius.md', value: '8' })
    const layers = [box(), box()]
    if (turn) onWait(() => beginTurn({ turnId: 't', label: '' }))
    const { payload: reply } = await apply(p(layers))
    expect(reply).toMatchObject({ fixed: [], failed: [], skipped: [], unknown: layers.map((l) => l.id) })
    expect(reply.reason).toBe(turn ? 'turn' : undefined)
    if (turn) endTurn({ turnId: 't' })
  }, 10000)

  it('AC-3: a turn or another page during the wait: the block closes only after what was written can be read', async () => {
    const a = box()
    onWait(() => beginTurn({ turnId: 't', label: '' }))
    expect((await apply(p([a]))).payload).toMatchObject({ reason: 'turn', skipped: [a.id] })
    expect([a.tokens, fake.history.loose, fake.history.open]).toEqual([{}, 0, 0])
    endTurn({ turnId: 't' })
    const b = box()
    const home = fake.penpot.currentPage
    const other = fake.penpot.createPage()
    const pending = apply(p([b]))
    fake.penpot.openPage(other)
    expect((await pending).payload).toMatchObject({ unknown: [b.id] })
    expect([b.tokens, fake.history.loose, fake.history.open]).toEqual([on, 0, 0])
    await fake.penpot.openPage(home)
  })

  it('AC-3: a stroke width token shows on the four sides too, and taking it off leaves none', async () => {
    const width = fake.penpot.library.local.tokens.sets[0].addToken({ type: 'borderWidth', name: 'border.md', value: '2' })
    const line = () => { const r = fake.penpot.createRectangle(); r.strokes = [{ strokeColor: '#000000', strokeWidth: 2 }]; return r }
    const pw = (r) => payload([r], {
      kind: 'use-token', expects: [[{ property: 'strokeWidth', value: 2 }]],
      asset: { type: 'token', id: width.id, value: { type: 'borderWidth', value: 2 } }, args: { tokenId: width.id },
    })
    const a = line()
    expect((await apply(pw(a))).payload.fixed).toEqual([a.id])
    expect(Object.keys(a.tokens).sort()).toEqual(['strokeWidth', 'strokeWidthBottom', 'strokeWidthLeft', 'strokeWidthRight', 'strokeWidthTop'])
    const b = line()
    onWait(() => { b.strokes = [{ strokeColor: '#000000', strokeWidth: 3 }] })
    expect((await apply(pw(b))).payload.skipped).toEqual([b.id])
    expect(b.tokens).toEqual({})
    const side = line()
    fake.record(side.id).tokens = { strokeWidthTop: 'mine' }
    expect((await apply(pw(side))).payload.skipped).toEqual([side.id])
    expect(side.tokens).toEqual({ strokeWidthTop: 'mine' })
  })

  it('AC-3: CHECK_FIX writes nothing', async () => {
    const a = box()
    expect((await check(p([a]))).payload.fixed).toEqual([a.id])
    expect(fake.calls).not.toContain('shape.applyToken')
  })
})

describe('SRS-26 FR-5.2 use-text-style', () => {
  let style
  const six = { fontFamily: 'Roboto', fontSize: '16', fontWeight: '400', fontStyle: 'normal', lineHeight: '1.2', letterSpacing: '0', textTransform: 'none' }
  beforeEach(() => {
    style = fake.penpot.library.local.createTypography()
    style.fontSize = '16'
  })
  const word = (over = {}) => {
    const t = fake.penpot.createText('Buy')
    Object.assign(t, { ...six, fontSize: '15', opacity: 0.4, fills: [{ fillColor: '#000000', fillOpacity: 1 }], ...over })
    return t
  }
  const values = (t) => Object.fromEntries(Object.keys(six).map((k) => [k, t[k]]))
  const p = (texts, over = {}) => payload(texts, {
    kind: 'use-text-style', expects: texts.map(() => [{ ...six, fontSize: 15 }]),
    asset: { type: 'typography', id: style.id, value: six }, args: { typographyId: style.id, libraryId: fake.penpot.library.local.id }, ...over,
  })

  it('AC-3 (FR-5.2): a style of a connected library is linked under that library, not under the open file', async () => {
    fake = createFakePenpot10({ connected: [{ id: 'lib-type', name: 'Type', colors: [], typographies: [{ id: 'body', name: 'Body', ...six }] }] })
    globalThis.penpot = fake.penpot
    const a = word()
    const over = { asset: { type: 'typography', id: 'body', value: six }, args: { typographyId: 'body', libraryId: 'lib-type' } }
    expect((await apply(p([a], over))).payload).toMatchObject({ fixed: [a.id] })
    expect(fake.record(a.id)).toMatchObject({ typographyRefId: 'body', typographyRefFile: 'lib-type' })
  })

  it('AC-3: applies the style and keeps content, colour and opacity', async () => {
    const a = word()
    expect((await apply(p([a]))).payload).toMatchObject({ fixed: [a.id], skipped: [], failed: [] })
    expect(values(a)).toEqual({ ...six, textTransform: null }) // the style has no case
    expect([a.characters, a.opacity]).toEqual(['Buy', 0.4])
    expect(a.fills[0].fillColor).toBe('#000000')
  })

  it('AC-3: the case is a value of the style: applied, compared and restored', async () => {
    style.textTransform = 'uppercase'
    const caps = { ...six, textTransform: 'uppercase' }
    const over = { asset: { type: 'typography', id: style.id, value: caps } }
    const edited = word({ textTransform: 'lowercase' })
    expect((await apply(p([edited], over))).payload).toMatchObject({ fixed: [], skipped: [edited.id] })
    const kind = FIX_KINDS['use-text-style']
    registerFixKind('use-text-style', { ...kind, write: (...args) => { kind.write(...args); throw new Error('half done') } })
    const a = word({ textTransform: 'none' })
    const failed = (await apply(p([a], over))).payload
    registerFixKind('use-text-style', kind)
    expect(failed).toMatchObject({ failed: [a.id] })
    expect(a.textTransform).toBe('none')
    expect((await apply(p([a], over))).payload.fixed).toEqual([a.id])
    expect(a.textTransform).toBe('uppercase')
  })

  it('AC-3: a text edited since the check, or with mixed values, is left alone', async () => {
    const edited = word({ fontSize: '20' })
    const mixed = word({ fontWeight: 'mixed' })
    expect((await apply(p([edited, mixed]))).payload).toMatchObject({ fixed: [], skipped: [edited.id, mixed.id] })
    expect(edited.fontSize).toBe('20')
  })

  it('AC-3: a gone or changed style changes nothing; a failed write leaves the six values', async () => {
    const a = word()
    expect(await reason(p([a], { args: { typographyId: 'gone' } }))).toBe('asset-gone')
    expect(await reason(p([a], { asset: { type: 'typography', id: style.id, value: { ...six, fontSize: '18' } } }))).toBe('asset-changed')
    const kind = FIX_KINDS['use-text-style']
    registerFixKind('use-text-style', { ...kind, write: (...args) => { kind.write(...args); throw new Error('half done') } })
    const failed = (await apply(p([a]))).payload
    registerFixKind('use-text-style', kind)
    expect(failed).toMatchObject({ fixed: [], failed: [a.id] })
    expect(values(a)).toEqual({ ...six, fontSize: '15', textTransform: null }) // null is "none"
  })

  it('AC-3: CHECK_FIX writes nothing', async () => {
    const a = word()
    expect((await check(p([a]))).payload.fixed).toEqual([a.id])
    expect(a.fontSize).toBe('15')
  })
})

describe('SRS-26 a token on the text is kept', () => {
  const text = (tokens) => {
    const t = fake.penpot.createText('Buy')
    Object.assign(t, { fontFamily: 'Roboto', fontSize: '16', fontWeight: '400', fontStyle: 'normal', lineHeight: '1.2', letterSpacing: '0', textTransform: 'none' })
    fake.record(t.id).tokens = tokens
    return t
  }

  it('AC-3: use-token leaves a text with a typography token alone', async () => {
    const token = fake.penpot.library.local.tokens.addSet({ name: 'core', active: true }).addToken({ type: 'fontSizes', name: 'size.md', value: '16' })
    const a = text({ typography: 'type.body' })
    const r = await apply(payload([a], {
      kind: 'use-token', expects: [[{ property: 'fontSize', value: 16 }]],
      asset: { type: 'token', id: token.id, value: { type: 'fontSizes', value: 16 } }, args: { tokenId: token.id },
    }))
    expect(r.payload).toMatchObject({ fixed: [], skipped: [a.id] })
    expect(fake.calls).not.toContain('shape.applyToken')
  })

  it('AC-3: use-text-style leaves a text with a token put on since the check alone', async () => {
    const style = fake.penpot.library.local.createTypography()
    style.fontSize = '18'
    const six = { fontFamily: 'Roboto', fontSize: '18', fontWeight: '400', fontStyle: 'normal', lineHeight: '1.2', letterSpacing: '0', textTransform: 'none' }
    const texts = ['typography', 'fontSize', 'fontFamilies'].map((k) => text({ [k]: 'mine' }))
    const r = await apply(payload(texts, {
      kind: 'use-text-style', expects: texts.map(() => [{ ...six, fontSize: 16 }]),
      asset: { type: 'typography', id: style.id, value: six }, args: { typographyId: style.id, libraryId: fake.penpot.library.local.id },
    }))
    expect(r.payload).toMatchObject({ fixed: [], skipped: texts.map((t) => t.id) })
  })
})

describe('SRS-26 FR-5.5 use-token, a value edited during the wait', () => {
  it('AC-3: skipped, also when Penpot took the token off with the edit', async () => {
    const token = fake.penpot.library.local.tokens.addSet({ name: 'core', active: true }).addToken({ type: 'borderRadius', name: 'radius.md', value: '8' })
    const a = fake.penpot.createRectangle()
    a.borderRadius = 8
    const wait = fake.penpot.waitForLayoutUpdate
    let once = false
    fake.penpot.waitForLayoutUpdate = async () => {
      await wait()
      if (!once) { once = true; a.borderRadius = 12; fake.record(a.id).tokens = {} }
    }
    const r = await apply(payload([a], {
      kind: 'use-token', expects: [[{ property: 'radius', value: 8 }]],
      asset: { type: 'token', id: token.id, value: { type: 'borderRadius', value: 8 } }, args: { tokenId: token.id },
    }))
    expect(r.payload).toMatchObject({ fixed: [], skipped: [a.id], failed: [] })
  })
})

describe('SRS-25 FR-6.3 rename-asset and move-asset-folder', () => {
  const lib = () => fake.penpot.library.local
  const asset = (over = {}) => Object.assign(lib().createColor(), { name: 'Danger', path: 'Misc', ...over })
  const component = (name, path) => {
    const board = fake.penpot.createBoard()
    const c = lib().createComponent([board])
    Object.assign(c, { name, path })
    return c
  }
  const move = (assets, over = {}) => ({
    kind: 'move-asset-folder', pageId: null, fromPanel: true, asset: null, args: {},
    targets: assets.map((a) => ({ type: 'asset', id: a.id, libraryId: lib().id })),
    expects: assets.map((a) => [{ assetType: 'colour', name: a.name, path: a.path, field: 'path', to: 'Acme / Misc', ...over }]),
  })
  const rename = (a, field, to, assetType = 'component') => ({
    ...move([a]), kind: 'rename-asset', expects: [[{ assetType, name: a.name, path: a.path, field, to }]],
  })

  it('AC-3: moves a colour, keeps its id and name, and a check writes nothing', async () => {
    const a = asset()
    const { id } = a
    expect((await check(move([a]))).payload.fixed).toEqual([id])
    expect(a.path).toBe('Misc')
    expect((await apply(move([a]))).payload).toMatchObject({ fixed: [id], skipped: [], failed: [] })
    expect([a.id, a.name, a.path]).toEqual([id, 'Danger', 'Acme / Misc'])
  })

  it('AC-3: renames a component by case only, by name or by folder', async () => {
    const a = component('primary', 'button')
    expect((await apply(rename(a, 'path', 'Button'))).payload.fixed).toEqual([a.id])
    expect((await apply(rename(a, 'name', 'Primary'))).payload.fixed).toEqual([a.id])
    expect([a.path, a.name]).toEqual(['Button', 'Primary'])
  })

  it('AC-3: another name, a "/" in a name, a token and an asset of another library are refused', async () => {
    const a = component('primary', 'Button')
    expect(await reason(rename(a, 'name', 'Secondary'))).toBe('bad')
    const slash = component('a / b', '')
    expect(await reason(rename(slash, 'name', 'A / B'))).toBe('bad')
    expect(await reason(move([asset()], { assetType: 'token' }))).toBe('bad')
    expect(await reason({ ...move([a]), targets: [{ type: 'asset', id: a.id, libraryId: 'other' }] })).toBe('foreign')
    expect(a.name).toBe('primary')
  })

  it('AC-3: an asset renamed or gone since the check is left alone', async () => {
    const a = asset()
    const p = move([a])
    a.name = 'Error'
    const gone = { ...move([asset()]), targets: [{ type: 'asset', id: 'nothing', libraryId: lib().id }] }
    expect((await apply(p)).payload).toMatchObject({ fixed: [], skipped: [a.id] })
    expect((await apply(gone)).payload).toMatchObject({ fixed: [], skipped: ['nothing'] })
    expect([a.name, a.path]).toEqual(['Error', 'Misc'])
  })

  it('AC-3: a write that Penpot reads back otherwise is taken back', async () => {
    const a = asset()
    const view = { id: a.id, assetType: 'colour', name: 'Danger', path: 'Misc' }
    // as a "/" would do: the folder written also changes the name
    const odd = { id: a.id, get name() { return view.name }, set name(n) { view.name = n }, get path() { return view.path }, set path(p) { view.path = p; if (p !== 'Misc') view.name = 'split' } }
    vi.spyOn(fake.penpot.library, 'local', 'get').mockReturnValue({ id: 'file-1', colors: [odd] })
    const p = { ...move([a]), targets: [{ type: 'asset', id: a.id, libraryId: 'file-1' }], expects: [[{ assetType: 'colour', name: 'Danger', path: 'Misc', field: 'path', to: 'Acme' }]] }
    expect((await apply(p)).payload).toMatchObject({ fixed: [], failed: [a.id] })
    expect(view).toMatchObject({ name: 'Danger', path: 'Misc' })
  })

  it('AC-3: at most 20 in one click, and it runs with any page open but not during a turn', async () => {
    const many = Array.from({ length: 21 }, () => asset())
    expect(await reason(move(many))).toBe('bad')
    beginTurn(1)
    expect(await reason(move(many.slice(0, 20)))).toBe('turn')
    endTurn(1)
    expect((await apply(move(many.slice(0, 20)))).payload.fixed).toHaveLength(20)
  })
})
