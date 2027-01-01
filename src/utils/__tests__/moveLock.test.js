// SRS-36 FR-2: what the lock and the design together say (AC-2, AC-3). Pure.
import { describe, it, expect } from 'vitest'
import { hashOf, judgeLock, keepable, OTHER_MS, parseLock, pickLock, sameAsApproved, unitVerdict, verdictsOf } from '../moveLock.js'
import { interruptedText, saysMoved } from '../../assets/moveTexts.js'

// a main at (1500,0) in screen 's', its home -800..-200, a neighbour at 1500
const unit = (extra) => ({
  id: 'm', c: 'comp', h: 'home', s: 's', p: 's', i: 0, box: [1500, 0, 120, 40], cell: { row: 1, column: 1 }, copy: 'k', st: 'moving', bare: false, ...extra,
})
const rest = { g: [1, 2], kids: [['m', 1500, 0, 120, 40], ['n', 1800, 0, 120, 40]] }
const HOME = [-800, 0, 600, 600]
const copyOf = (extra) => ({ id: 'k', box: [1500, 0, 120, 40], i: 0, cell: { row: 1, column: 1 }, ...extra })
/** The design after a whole move. */
const read = (extra) => ({
  main: { parent: 'home', box: [-800, 0, 120, 40] }, home: HOME, copies: [copyOf()], count: 2, g: [1, 2],
  kids: [['k', 1500, 0, 120, 40], ['n', 1800, 0, 120, 40]], name: 'Button', screen: 'Login', ...extra,
})
const UNTOUCHED = { main: { parent: 's', box: [1500, 0, 120, 40] }, copies: [], kids: [['m', 1500, 0, 120, 40], ['n', 1800, 0, 120, 40]] }
const verdict = (u, r, extra) => unitVerdict(u, r, { rest, standIns: new Map([['m', 'k']]), ...extra })

describe('SRS-36 FR-2.2 the verdict of one unit', () => {
  it.each([
    ['moved and in place', {}, {}, 'whole', []],
    ['not moved', { copy: null, st: 'todo' }, UNTOUCHED, 'untouched', []],
    ['the component is gone', {}, { main: null }, 'finished', []],
    ['the user moved the main elsewhere', {}, { main: { parent: 'other', box: [0, 0, 1, 1] } }, 'finished', []],
    ['the copy is beside the main', {}, { main: UNTOUCHED.main }, 'half', ['extra']],
    ['the screen lost its copy', {}, { copies: [], kids: [['n', 1800, 0, 120, 40]], count: 1 }, 'half', ['missing']],
    ['the user deleted the copy of a checked unit', { st: 'checked' }, { copies: [], count: 1 }, 'finished', []],
    ['the copy stands at 0,0 (part 6.9)', {}, { copies: [copyOf({ box: [0, 0, 120, 40] })] }, 'half', ['misplaced']],
    ['the copy is in another cell', {}, { copies: [copyOf({ cell: { row: 1, column: 2 } })] }, 'half', ['slot']],
    ['the copy in a grid has no cell', {}, { copies: [copyOf({ cell: null })] }, 'half', ['slot']],
    ['the user moved the copy of a checked unit (finding 4)', { st: 'checked' }, { copies: [copyOf({ box: [1550, 0, 120, 40] })] }, 'whole', []],
    ['the main lies outside the board (part 6.9)', {}, { main: { parent: 'home', box: [700, 0, 120, 40] } }, 'half', ['outside']],
    ['a neighbour is 300 px off', {}, { kids: [['k', 1500, 0, 120, 40], ['n', 1500, 0, 120, 40]] }, 'half', ['shifted']],
    ['the grid got a column', {}, { g: [1, 3] }, 'half', ['tracks']],
  ])('%s', (_name, u, r, state, faults) => {
    expect(verdict(unit(u), read(r))).toMatchObject({ state, faults })
  })

  it('takes a new instance for its copy when the lock has no id, and never one that was there before', () => {
    const before = { ...rest, kids: [...rest.kids, ['old', 1500, 100, 120, 40]] }
    const old = copyOf({ id: 'old', box: [1500, 100, 120, 40] })
    const gone = read({ copies: [old], count: 3, kids: [['old', 1500, 100, 120, 40], ['n', 1800, 0, 120, 40]] })
    expect(verdict(unit({ copy: null }), gone, { rest: before }).faults).toEqual(['missing'])
    expect(verdict(unit({ copy: null }), read()).state).toBe('whole')
  })

  it('a variant block leaves no copy, and the layers around one that left may move', () => {
    expect(verdict(unit({ bare: true, copy: null }), read({ copies: [] })).state).toBe('whole')
    const moved = read({ kids: [['k', 1500, -60, 120, 40], ['n', 1800, -60, 120, 40]], copies: [copyOf({ box: [1500, -60, 120, 40] })] })
    expect(verdict(unit(), moved, { reflowed: true }).state).toBe('whole')
  })
})

const lock = (units, extra) => ({ v: 3, run: 'move-100', by: 'me', at: 1000, units, rest: { s: rest }, ...extra })
const judge = (args, r = { m: read() }) => judgeLock({ session: 'me', now: 2000, ...args }, r)
const lost = { m: read({ copies: [], count: 1, kids: [] }) }

describe('SRS-36 FR-2 the locks together', () => {
  it('AC-2: a text that cannot be read, and a record of version 1, are no lock', () => {
    expect([parseLock('{'), parseLock(''), parseLock(null), parseLock('{"v":1,"c":"x"}')]).toEqual([null, null, null, null])
    expect(judge({})).toEqual({ action: 'none' })
    // version 2 kept places on the page: it is no lock
    expect(parseLock('{"v":2,"units":[]}')).toBeNull()
    expect(parseLock('{"v":3,"units":[]}')).toEqual({ v: 3, units: [] })
  })

  it('AC-2: of two locks the newer run counts; of one run the state of the file and either copy id', () => {
    const file = lock([unit({ st: 'todo', copy: null }), unit({ id: 'b', st: 'checked' })])
    const browser = lock([unit({ st: 'moving', copy: 'k' }), unit({ id: 'b', st: 'todo' })])
    expect(pickLock(file, browser).units.map((u) => [u.st, u.copy])).toEqual([['todo', 'k'], ['checked', 'k']])
    const older = lock([], { run: 'move-99' })
    expect([pickLock(file, older).run, pickLock(older, file).run, pickLock(null, older).run]).toEqual(['move-100', 'move-100', 'move-99'])
  })

  it('FR-1.5: the lock of a run that ended is removed without a question', () => {
    expect(judge({ file: lock([unit()]), ended: ['move-100'] }, lost).action).toBe('clear')
  })

  it('AC-3: a lock of another session is left alone while it is younger than 2 minutes', () => {
    const file = lock([unit()], { by: 'them' })
    expect(judge({ file, now: 1000 + OTHER_MS - 1000 }, lost).action).toBe('other')
    expect(judge({ file, now: 1000 + OTHER_MS + 1000 }, lost).action).toBe('ask')
    // this browser holds it too and no tab runs it: it was reloaded
    expect(judge({ file, browser: file, live: false }, lost).action).toBe('ask')
    expect(judge({ file, browser: file, live: true }, lost).action).toBe('other')
    expect(judge({ file, live: false }, lost).action).toBe('other')
  })

  it('FR-2.3: all moved and in place, or none moved, asks nothing', () => {
    expect(judge({ file: lock([unit()]) }).action).toBe('clear')
    expect(judge({ file: lock([unit({ st: 'todo', copy: null })]) }, { m: read(UNTOUCHED) }).action).toBe('clear')
    expect(judge({ file: lock([unit()]) }, { m: read({ main: null }) }).action).toBe('clear')
  })

  it('counts what was moved and names what is wrong', () => {
    const units = [unit(), unit({ id: 'b', st: 'todo', copy: null }), unit({ id: 'x', st: 'checked' })]
    const out = judge({ file: lock(units, { rest: {} }) }, { m: lost.m, b: read(UNTOUCHED), x: read({ main: null }) })
    expect(out.action).toBe('ask')
    expect(out.summary).toEqual({ total: 3, moved: 1, faults: [{ id: 'm', faults: ['missing'], name: 'Button', screen: 'Login' }] })
  })

  it('FR-3.2: a component is left out when its parent, name or size changed', () => {
    const state = { parentId: 's', name: 'Primary', path: 'Button', variants: 0, w: 120, h: 40 }
    const u = unit({ q: hashOf(state) })
    expect(sameAsApproved(u, state, u.h)).toBe(true)
    for (const changed of [{ name: 'Other' }, { parentId: 'x' }, { w: 121 }]) expect(sameAsApproved(u, { ...state, ...changed }, u.h)).toBe(false)
    // finding 7: another home than the approved one
    expect(sameAsApproved(u, state, 'other')).toBe(false)
  })

  it('finding 1: the browser saying checked does not excuse a main without its copy', () => {
    const missing = { m: read({ copies: [], count: 1, kids: [] }) }
    // the file was saved between the two steps: its state counts
    const ahead = judge({ file: lock([unit()]), browser: lock([unit({ st: 'checked' })]) }, missing)
    expect(ahead.summary.faults[0].faults).toContain('missing')
    // without the lock of the file the design decides
    expect(judge({ browser: lock([unit({ st: 'checked' })]) }, missing).action).toBe('ask')
    expect(judge({ file: lock([unit({ st: 'checked' })]) }, missing).action).toBe('clear')
  })

  it('finding 5: a colleague who continued my run holds it', () => {
    const file = lock([unit()], { by: 'them', at: 1000 })
    expect(judge({ file, browser: lock([unit()]), live: false }, lost).action).toBe('other')
  })
})

describe('SRS-36 FR-2.2, a move Penpot took back', () => {
  const back = { main: { parent: 's', box: [0, 0, 120, 40] } }
  it('SRS-36 FR-1.4: checked, the main in its screen and the copy the lock names beside it, is extra', () => {
    const u = unit({ st: 'checked', copy: 'k' })
    const copy = { id: 'k', box: u.box, i: u.i, cell: u.cell }
    expect(verdict(u, read({ ...back, copies: [copy] }))).toEqual({ state: 'half', faults: ['extra'] })
    expect(verdict(u, read({ ...back, copies: [{ ...copy, id: 'theirs' }] })).state).toBe('finished')
  })
})

// FR-4.7: every box is measured from the corner of its parent, so a screen that moved reads as before
describe('SRS-36 FR-4.7 places inside the parent', () => {
  const frame = [600, 600, 0, 0, 0]
  const places = { g: null, f: frame, kids: [['m', 100, 0, 120, 40], ['n', 400, 0, 120, 40]] }
  const plain = (extra) => unit({ box: [100, 0, 120, 40], cell: null, in: true, ...extra })
  const copy = (extra) => ({ id: 'k', box: [100, 0, 120, 40], i: 0, cell: null, abs: false, in: true, ...extra })
  const now = (extra) => ({
    main: { parent: 'home', box: [-800, 0, 120, 40] }, home: HOME, gone: false, lay: false, f: frame, copies: [copy()], count: 2, g: null,
    kids: [['k', 100, 0, 120, 40], ['n', 400, 0, 120, 40]], ...extra,
  })
  const of = (r, extra, u = plain()) => unitVerdict(u, r, { rest: places, standIns: new Map([['m', 'k']]), ...extra }).faults
  const pushed = (box, extra) => now({ copies: [copy({ box, ...extra })], kids: [['k', ...box], ['n', 400, 0, 120, 40]] })

  it('a plain screen: at the kept distance it is whole, 40 px off it is misplaced', () => {
    expect(of(now())).toEqual([])
    expect(of(pushed([140, 0, 120, 40]))).toEqual(['misplaced', 'shifted'])
  })

  it.each([['resized', [800, 600, 0, 0, 0]], ['rotated', [600, 600, 15, 0, 0]], ['flipped', [600, 600, 0, 1, 0]]])(
    'a parent %s by hand: a copy inside it is not compared, one that left it is wrong', (_name, f) => {
      const moved = (extra) => now({ f, copies: [copy({ box: [300, 0, 120, 40], ...extra })] })
      expect(of(moved())).toEqual([])
      expect(of(moved({ in: false }))).toEqual(['misplaced'])
      // the original did not lie inside either
      expect(of(moved({ in: false }), {}, plain({ in: false }))).toEqual([])
      expect(of(now({ f, kids: [['k', 100, 0, 120, 40], ['n', 500, 0, 120, 40]] }))).toEqual(['shifted'])
    })

  it('a flex screen: a pushed copy asks for one layout, and after it only the other layer is said', () => {
    const row = now({ lay: true, copies: [copy({ box: [160, 0, 120, 40] })], kids: [['k', 160, 0, 120, 40], ['n', 460, 0, 120, 40]] })
    expect(of(row)).toEqual(['reflow', 'shifted'])
    expect(of(row, { laid: true })).toEqual(['shifted'])
    const u = plain({ st: 'moving' })
    const file = { units: [u], rest: { s: places } }
    expect(verdictsOf(file, { m: row }, true).m.faults).toEqual(['reflow', 'shifted'])
    expect(verdictsOf(file, { m: row }, true, 'm').m).toMatchObject({ state: 'half', faults: ['shifted'], layers: 1 })
  })

  it.each([['deleted', 1, 0], ['added', 3, 1]])('a flex screen with a layer before %s: the count differs, so no order is read', (_name, count, i) => {
    expect(of(now({ lay: true, count, copies: [copy({ box: [40, 0, 120, 40], i })] }))).toEqual(['reflow'])
  })

  it('a layout: another order with the same count, another cell, and a layer in another cell', () => {
    expect(of(now({ lay: true, copies: [copy({ i: 1 })] }))).toEqual(['slot'])
    const u = plain({ cell: { row: 1, column: 1 } })
    expect(of(now({ lay: true, g: [1, 2], copies: [copy({ cell: { row: 1, column: 2 } })] }), {}, u)).toEqual(['slot'])
    expect(of(now({ lay: true, copies: [copy({ cell: { row: 1, column: 1 } })], kids: [['k', 100, 0, 120, 40], ['n', 100, 60, 120, 40]] }), {}, u))
      .toEqual(['shifted'])
  })

  it('the copy is not one of the other layers where its place says nothing', () => {
    const row = now({ lay: true, copies: [copy({ box: [160, 0, 120, 40] })], kids: [['k', 160, 0, 120, 40], ['n', 400, 0, 120, 40]] })
    expect(of(row)).toEqual(['reflow'])
    const resized = now({ f: [800, 600, 0, 0, 0], copies: [copy({ box: [300, 0, 120, 40] })], kids: [['k', 300, 0, 120, 40], ['n', 400, 0, 120, 40]] })
    expect(of(resized)).toEqual([])
  })

  it('an absolute child of a flex screen is placed by the plugin', () => {
    expect(of(now({ lay: true, copies: [copy({ abs: true, box: [140, 0, 120, 40] })] }))).toEqual(['misplaced'])
  })

  it('FR-2.3: a screen that is gone: finished when the main is home, outside when it lies outside its board', () => {
    const gone = (box) => now({ gone: true, copies: [], kids: [], count: 0, f: null, main: { parent: 'home', box } })
    expect(unitVerdict(plain(), gone([-800, 0, 120, 40]), {})).toEqual({ state: 'whole', faults: [] })
    expect(unitVerdict(plain(), gone([700, 0, 120, 40]), {})).toEqual({ state: 'half', faults: ['outside'] })
    expect(unitVerdict(plain({ st: 'checked' }), gone([-800, 0, 120, 40]), {}).state).toBe('whole')
    expect(unitVerdict(plain(), now({ gone: true, main: { parent: 's', box: [0, 0, 1, 1] } }), {}).state).toBe('finished')
  })

  it('a checked unit in the file is not judged, wherever the copy stands', () => {
    expect(of(pushed([400, 300, 120, 40], { i: 1 }), {}, plain({ st: 'checked' }))).toEqual([])
  })
})

describe('SRS-36 FR-3.2, FR-3.6 what Continue may keep, and what the question says', () => {
  const one = (faults, extra) => ({ id: 'm', faults, name: 'Button', screen: 'Login', layer: 'title', ...extra })
  const text = (...faults) => interruptedText({ moved: 0, total: 2, faults }).text
  const shifted = 'title in Login is not where it was before the move. Continue keeps it where it is now.'
  const slot = 'Button in Login is in another order or cell than before the move. Continue keeps it where it is now.'
  const reflow = 'The layout around Button in Login has changed since the move. Continue lays it out again.'

  it.each([
    [['shifted'], true, true], [['slot'], true, true], [['slot', 'shifted'], true, true], [['reflow', 'shifted'], false, true],
    [['reflow'], false, false], [['misplaced', 'shifted'], false, false], [['missing', 'slot'], false, false], [[], false, false],
  ])('%j: may be kept by the repair %s, asked to be kept by the click %s', (faults, kept, said) => {
    expect([keepable(faults), saysMoved({ faults: [one(faults)] }, 'm')]).toEqual([kept, said])
  })

  it('a unit beyond the three that are named is not accepted', () => {
    const faults = ['a', 'b', 'c', 'm'].map((id) => one(['shifted'], { id }))
    expect(saysMoved({ faults }, 'm')).toBe(false)
  })

  it('says each new line, both sentences when one click takes both, and how many layers', () => {
    expect(text(one(['slot'])).endsWith(slot)).toBe(true)
    expect(text(one(['reflow'])).endsWith(reflow)).toBe(true)
    expect(text(one(['shifted', 'slot'], { layers: 1 })).endsWith(`${shifted} ${slot}`)).toBe(true)
    expect(text(one(['reflow', 'shifted'], { layers: 1 })).endsWith(shifted)).toBe(true)
    expect(text(one(['shifted'], { layers: 3 }))).toContain('title and 2 more in Login are not where they were before the move. Continue keeps them where they are now.')
    expect(text(one(['misplaced', 'slot']))).not.toContain('another order')
  })
})
