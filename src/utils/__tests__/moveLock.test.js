// SRS-36 FR-2, FR-4.7: what the lock and the design together say (AC-2, AC-3, AC-4). Pure.
import { describe, it, expect } from 'vitest'
import { answers, hashOf, judgeLock, mayGo, OTHER_MS, parseLock, pickLock, sameAsApproved, verdictsOf } from '../moveLock.js'
import { interruptedText } from '../../assets/moveTexts.js'

// a main between a title and a foot in the screen 's', which stands at (70,30)
const F = [70, 30, 600, 600, 0, 0, 0]
const HOME = [-800, 0, 600, 600]
const BOX = [100, 50, 120, 40, 0]
const title = ['t', 100, 10, 200, 20, 0]
const foot = ['n', 100, 400, 120, 40, 0]
const rest = { g: null, f: F, l: '', kids: [title, ['m', ...BOX], foot] }
const unit = (extra) => ({
  id: 'm', c: 'comp', h: 'home', s: 's', p: 's', i: 1, box: BOX, cell: null, copy: 'k', st: 'moving', bare: false, e: 'i', ...extra,
})
const copyOf = (extra) => ({ id: 'k', box: BOX, cell: null, abs: false, ...extra })
/** The design after a whole move. */
const read = (extra) => ({
  main: { parent: 'home', box: [-800, 0, 120, 40, 0] }, home: HOME, homeName: 'Components', gone: false, lay: false, f: F, l: '',
  copies: [copyOf()], stray: false, kids: [title, ['k', ...BOX], foot], name: 'Button', screen: 'Login', inside: 'i', ...extra,
})
const HOLE = { copies: [], kids: [title, foot] }
const IN_SCREEN = { main: { parent: 's', box: [170, 80, 120, 40, 0] }, copies: [], kids: [title, ['m', ...BOX], foot] }
const BESIDE = { main: IN_SCREEN.main, kids: [title, ['m', ...BOX], ['k', ...BOX], foot] }
const lock = (units = [unit()], extra) => ({ v: 5, run: 'move-100', by: 'me', at: 1000, units, rest: { s: rest }, ...extra })
const of = (r = {}, u, extra) => verdictsOf(lock([unit(u)], extra), { m: read(r) }, true).m
const judge = (args, r = { m: read() }) => judgeLock({ session: 'me', now: 2000, ...args }, r)
const lost = { m: read(HOLE) }
const moved = (i, d, kids = [title, ['k', ...BOX], foot]) => kids.map((k) => (k[0] === 'n' ? k.map((v, j) => (j === i ? v + d : v)) : k))

describe('SRS-36 FR-2.2 the verdict of one unit', () => {
  it.each([
    ['moved and in place', {}, {}, 'finished', []],
    ['the original is gone', { main: null }, {}, 'gone', []],
    ['the user moved the original elsewhere', { main: { parent: 'other', box: [0, 0, 1, 1, 0] } }, {}, 'gone', []],
    ['the screen is gone', { gone: true, kids: [], copies: [] }, {}, 'finished', []],
    ['a unit the run did not begin that the user moved home', HOLE, { st: 'todo', copy: null }, 'gone', []],
    ['not moved', IN_SCREEN, { st: 'todo', copy: null }, 'untouched', []],
    ['in the screen with no copy, while in progress', IN_SCREEN, {}, 'untouched', []],
    ['checked and in place', {}, { st: 'checked' }, 'finished', []],
    ['checked, and the user deleted the copy', HOLE, { st: 'checked' }, 'gone', []],
    ['checked, and the copy moved by the user', { copies: [copyOf({ box: [300, 50, 120, 40, 0] })] }, { st: 'checked' }, 'finished', []],
    ['the copy is missing', HOLE, {}, 'untouched', ['missing']],
    ['the copy is beside the original', BESIDE, {}, 'untouched', ['extra']],
    ['checked, and Penpot took the move back', BESIDE, { st: 'checked' }, 'untouched', ['extra']],
    ['the original lies outside its board', { main: { parent: 'home', box: [700, 0, 120, 40, 0] } }, {}, 'untouched', ['outside']],
    ['the original has another size', { main: { parent: 'home', box: [-800, 0, 121, 40, 0] } }, {}, 'changed', ['unchecked']],
    ['the original is turned', { main: { parent: 'home', box: [-800, 0, 120, 40, 90] } }, {}, 'changed', ['unchecked']],
    ['the lock names a copy that is somewhere else', { ...HOLE, stray: true }, {}, 'changed', ['missing']],
    ['two copies that could be the run\'s', { copies: [copyOf({ id: 'a' }), copyOf({ id: 'b' })], kids: [title, ['a', ...BOX], ['b', ...BOX], foot] }, { copy: null }, 'changed', ['unchecked']],
    ['a copy the lock does not name beside the original', BESIDE, { copy: null }, 'changed', ['extra']],
    ['a repair that did not pass', {}, { x: 1 }, 'changed', ['unchecked']],
  ])('%s', (_name, r, u, state, left) => {
    expect(of(r, u)).toMatchObject({ state, left })
  })

  it.each([
    ['the screen moved in x', { f: [570, 30, 600, 600, 0, 0, 0] }],
    ['the screen moved in y', { f: [70, 31, 600, 600, 0, 0, 0] }],
    ['the screen wider', { f: [70, 30, 800, 600, 0, 0, 0] }],
    ['the screen higher', { f: [70, 30, 600, 700, 0, 0, 0] }],
    ['the screen turned', { f: [70, 30, 600, 600, 15, 0, 0] }],
    ['the screen flipped', { f: [70, 30, 600, 600, 0, 1, 0] }],
    ['a changed layout value', { l: '["row",8]' }],
    ['a layer moved', { kids: moved(1, 1) }],
    ['a layer lower', { kids: moved(2, 1) }],
    ['a layer wider', { kids: moved(3, 1) }],
    ['a layer higher', { kids: moved(4, 1) }],
    ['a layer turned', { kids: moved(5, 15) }],
    ['another order', { kids: [foot, ['k', ...BOX], title] }],
    ['a layer added', { kids: [title, ['k', ...BOX], foot, ['z', 0, 0, 10, 10, 0]] }],
    ['a layer deleted', { kids: [['k', ...BOX], foot] }],
    ['the copy resized', { copies: [copyOf({ box: [100, 50, 130, 40, 0] })], kids: [title, ['k', 100, 50, 130, 40, 0], foot] }],
    ['the copy moved', { copies: [copyOf({ box: [140, 50, 120, 40, 0] })], kids: [title, ['k', 140, 50, 120, 40, 0], foot] }],
  ])('FR-4.7: %s alone is changed, with the copy there and without it', (_name, r) => {
    expect(of(r).state).toBe('changed')
    if (!r.copies) expect(of({ ...r, copies: [], kids: (r.kids ?? read().kids).filter(([id]) => id !== 'k') }).state).toBe('changed')
  })

  it('FR-4.7: 0.4 px is not a change', () => {
    expect(of({ f: [70.4, 30, 600, 600, 0, 0, 0], kids: moved(1, 0.4) }).state).toBe('finished')
  })

  it('FR-4.5: a copy that its layout has not placed yet is to lay out, and after a layout it is changed', () => {
    const stale = { lay: true, copies: [copyOf({ box: [0, 0, 120, 40, 0] })], kids: [title, ['k', 0, 0, 120, 40, 0], foot] }
    expect(of(stale)).toMatchObject({ state: 'untouched', left: ['layout'] })
    expect(verdictsOf(lock(), { m: read(stale) }, true, 'm').m).toMatchObject({ state: 'changed', left: ['unchecked'] })
    // another size is not a place
    expect(of({ ...stale, copies: [copyOf({ box: [0, 0, 130, 40, 0] })], kids: [title, ['k', 0, 0, 130, 40, 0], foot] }).state).toBe('changed')
    // an absolute child is placed by the plugin
    expect(of({ ...stale, copies: [copyOf({ box: [0, 0, 120, 40, 0], abs: true })] }).state).toBe('changed')
  })

  it('in a grid another cell is changed', () => {
    const cell = { row: 1, column: 1, rowSpan: 1, columnSpan: 1 }
    const grid = (c) => ({ lay: true, copies: [copyOf({ cell: c })] })
    expect(of(grid(cell), { cell }).state).toBe('finished')
    expect(of(grid({ ...cell, column: 2 }), { cell }).state).toBe('changed')
    expect(of(grid(null), { cell }).state).toBe('changed')
  })

  it('no places kept for the screen is changed; a variant set is judged by its home only', () => {
    expect(of({}, {}, { rest: {} }).state).toBe('changed')
    const set = { bare: true, copy: null }
    expect(of({ ...HOLE, f: [1, 1, 1, 1, 0, 0, 0] }, set).state).toBe('finished')
    expect(of({ ...HOLE, main: { parent: 'home', box: [700, 0, 120, 40, 0] } }, set)).toMatchObject({ state: 'untouched', left: ['outside'], back: false })
  })

  it('a unit the run did not begin that left its screen is a change of that screen', () => {
    const two = lock([unit(), unit({ id: 'n', st: 'todo', copy: null })])
    const gone = { m: read({ kids: [title, ['k', ...BOX]] }), n: read({ main: { parent: 'home', box: [-600, 0, 1, 1, 0] } }) }
    expect(verdictsOf(two, gone, true).m.state).toBe('changed')
  })
})

describe('SRS-36 FR-3.4 where the place to put a component back is certain', () => {
  const moved500 = { f: [570, 30, 600, 600, 0, 0, 0] }
  const wider = [title.map((v, i) => (i === 3 ? v + 60 : v)), ['k', ...BOX], foot]
  it.each([
    ['the screen moved', moved500, {}, true],
    ['the screen moved, the copy missing', { ...HOLE, ...moved500 }, {}, true],
    ['another layer moved and resized', { kids: wider }, {}, true],
    ['the screen moved, the copy still beside the original', { ...BESIDE, ...moved500 }, {}, true],
    ['the screen turned', { f: [70, 30, 600, 600, 90, 0, 0] }, {}, false],
    ['the screen resized', { f: [70, 30, 800, 600, 0, 0, 0] }, {}, false],
    ['the screen flipped', { f: [70, 30, 600, 600, 0, 1, 0] }, {}, false],
    ['a changed layout value', { l: '["row"]' }, {}, false],
    ['a layer added', { kids: [...read().kids, ['z', 0, 0, 1, 1, 0]] }, {}, false],
    ['a layer deleted', { kids: [['k', ...BOX], foot] }, {}, false],
    ['another order', { kids: [foot, ['k', ...BOX], title] }, {}, false],
    ['the copy resized', { ...moved500, copies: [copyOf({ box: [100, 50, 130, 40, 0] })], kids: [title, ['k', 100, 50, 130, 40, 0], foot] }, {}, false],
    ['the original resized', { ...moved500, main: { parent: 'home', box: [-800, 0, 130, 40, 0] } }, {}, false],
    ['a copy the lock does not name', moved500, { copy: 'other' }, false],
    ['after a Go back that did not pass', moved500, { x: 2 }, false],
  ])('%s: %s %s', (_name, r, u, back) => {
    const v = of(r, u)
    expect([v.state, !!v.back]).toEqual(['changed', back])
  })

  it('a grid: a layer that moved leaves no free cell for sure', () => {
    const grid = { rest: { s: { ...rest, g: [2, 2] } } }
    expect(of({ ...HOLE, ...moved500, lay: true }, {}, grid).back).toBe(true)
    expect(of({ lay: true, ...HOLE, kids: moved(1, 100, [title, foot]) }, {}, grid).back).toBe(false)
  })
})

describe('SRS-36 FR-2 the locks together', () => {
  it('AC-2: a text that cannot be read, and an older record, are no lock', () => {
    expect([parseLock('{'), parseLock(''), parseLock(null), parseLock('{"v":1,"c":"x"}')]).toEqual([null, null, null, null])
    expect(judge({})).toEqual({ action: 'none' })
    expect(parseLock('{"v":3,"units":[]}')).toBeNull()
    expect(parseLock('{"v":5,"units":[]}')).toEqual({ v: 5, units: [] })
  })

  it('AC-2: of two locks the newer run counts; of one run the state of the file and either copy id', () => {
    const file = lock([unit({ st: 'todo', copy: null }), unit({ id: 'b', st: 'checked' })])
    const browser = lock([unit({ st: 'moving', copy: 'k', x: 2 }), unit({ id: 'b', st: 'todo' })])
    expect(pickLock(file, browser).units.map((u) => [u.st, u.copy, u.x])).toEqual([['todo', 'k', 2], ['checked', 'k', undefined]])
    const older = lock([], { run: 'move-99' })
    expect([pickLock(file, older).run, pickLock(older, file).run, pickLock(null, older).run]).toEqual(['move-100', 'move-100', 'move-99'])
  })

  it('FR-1.5: the lock of a run that ended goes without a question only when nothing of it is unsettled', () => {
    expect(judge({ file: lock(), ended: ['move-100'] }).action).toBe('clear')
    expect(judge({ file: lock(), ended: ['move-100'] }, lost).action).toBe('ask')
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

  it('finding 5: a colleague who continued my run holds it', () => {
    const file = lock([unit()], { by: 'them' })
    expect(judge({ file, browser: lock(), live: false }, lost).action).toBe('other')
  })

  it('finding 1: the browser saying checked does not excuse an original without its copy', () => {
    const ahead = judge({ file: lock(), browser: lock([unit({ st: 'checked' })]) }, lost)
    expect(ahead.summary.faults[0].left).toEqual(['missing'])
    expect(judge({ browser: lock([unit({ st: 'checked' })]) }, lost).action).toBe('ask')
    expect(judge({ file: lock([unit({ st: 'checked' })]) }, lost).action).toBe('clear')
  })

  it('FR-2.3: all moved and in place, or none moved, asks nothing', () => {
    expect(judge({ file: lock() }).action).toBe('clear')
    expect(judge({ file: lock([unit({ st: 'todo', copy: null })]) }, { m: read(IN_SCREEN) }).action).toBe('clear')
    expect(judge({ file: lock() }, { m: read({ main: null }) }).action).toBe('clear')
    expect(mayGo(lock(), { m: { state: 'changed', left: [] } }, 'left')).toBe(false)
    expect(mayGo(lock(), { m: { state: 'untouched', left: ['missing'] } }, 'left')).toBe(false)
  })

  it('counts what was moved and names what is wrong', () => {
    const units = [unit(), unit({ id: 'x', st: 'checked', copy: 'gone' })]
    const out = judge({ file: lock(units, { rest: { s: rest } }) }, { m: read(HOLE), x: read() })
    expect(out.summary).toEqual({
      total: 2, moved: 1, changed: false, elsewhere: false,
      faults: [{ id: 'm', left: ['missing'], changed: false, back: true, x: undefined, name: 'Button', screen: 'Login', home: 'Components' }],
    })
    expect(answers(out.summary)).toEqual({ go: true, restore: true, back: false })
  })

  it('says the original is back after a Go back that did not pass only while it is there', () => {
    const said = (r) => interruptedText(judge({ file: lock([unit({ x: 2 })]) }, { m: read(r) }).summary, { go: false, restore: false, back: false }).text
    expect(said({ ...IN_SCREEN, copies: [] })).toContain('is in Login again')
    expect(said(HOLE)).toContain('Button is missing from Login.')
    expect(said(HOLE)).not.toMatch(/again|Continue could not/)
  })

  it('FR-3.4: a change in a screen of the run elsewhere takes the version away; then the component is put back alone', () => {
    const other = { s: rest, o: { ...rest, kids: [['q', 0, 0, 10, 10, 0]] } }
    const units = [unit(), unit({ id: 'q', p: 'o', s: 'o', st: 'todo', copy: null })]
    const design = (dx) => ({ m: read(HOLE), q: read({ main: { parent: 'o', box: [0, 0, 120, 40, 0] }, copies: [], kids: [['q', dx, 0, 10, 10, 0]] }) })
    const same = judge({ file: lock(units, { rest: other }) }, design(0))
    expect([same.summary.elsewhere, answers(same.summary)]).toEqual([false, { go: true, restore: true, back: false }])
    const changed = judge({ file: lock(units, { rest: other }) }, design(5))
    expect([changed.summary.elsewhere, answers(changed.summary)]).toEqual([true, { go: true, restore: false, back: true }])
  })

  it.each([
    ['deleted', { main: null }],
    ['resized', { main: { parent: 'home', box: [-800, 0, 130, 40, 0] } }],
  ])('FR-3.4: a moved component that somebody %s takes the version away', (_name, r) => {
    const units = [unit(), unit({ id: 'x', st: 'checked' })]
    const out = judge({ file: lock(units) }, { m: read(HOLE), x: read(r) })
    expect([out.summary.elsewhere, answers(out.summary).restore]).toEqual([true, false])
  })

  it('FR-3.4: the component in progress that somebody deletes takes the version away', () => {
    const units = [unit(), unit({ id: 'x' })]
    const out = judge({ file: lock(units) }, { m: read(HOLE), x: read({ ...HOLE, main: null }) })
    expect(answers(out.summary).restore).toBe(false)
  })

  it.each([[null, false], [{}, true]])('FR-3.4: a screen a set left is not compared only where it has a layout (%j)', (l, restore) => {
    const other = { s: rest, o: { ...rest, kids: [['q', 0, 0, 10, 10, 0]] } }
    const units = [unit(), unit({ id: 'q', p: 'o', s: 'o', bare: true, copy: null, st: 'checked', l })]
    const q = read({ main: { parent: 'home', box: [-600, 0, 120, 40, 0] }, f: [99, 30, 600, 600, 0, 0, 0], copies: [], kids: [] })
    expect(answers(judge({ file: lock(units, { rest: other }) }, { m: read(HOLE), q }).summary).restore).toBe(restore)
  })

  it.each([
    ['the component in progress, taken to a place the run does not compare', { ...HOLE, main: { parent: 'other', box: [0, 0, 120, 40, 0] } }, 'moving'],
    ['the screen of a moved component, deleted', { gone: true, kids: [], copies: [] }, 'checked'],
  ])('FR-3.4: %s takes the version away', (_name, r, st) => {
    const units = [unit(), unit({ id: 'x', st })]
    const out = judge({ file: lock(units) }, { m: read(HOLE), x: read(r) })
    expect(answers(out.summary).restore).toBe(false)
  })

  it.each([
    ['its group', { p: 'o', gr: 1 }, true],
    ['a group in a layout, and another parent of the screen', { p: 'g', gr: 2 }, true],
    ['a group without a layout around, but not another parent', { p: 'g', gr: 1 }, false],
  ])('FR-3.4: a set that left a group: %s is not compared', (_name, set, restore) => {
    const other = { s: rest, o: { ...rest, kids: [['q', 0, 0, 10, 10, 0]] } }
    const units = [unit(), unit({ id: 'q', s: 'o', bare: true, copy: null, st: 'checked', l: null, ...set }), unit({ id: 'n', p: 'o', s: 'o', st: 'todo', copy: null })]
    const q = read({ main: { parent: 'home', box: [-600, 0, 120, 40, 0] }, f: [99, 30, 600, 600, 0, 0, 0], copies: [], kids: [] })
    const n = read({ main: { parent: 'o', box: [0, 0, 120, 40, 0] }, copies: [], kids: [['q', 5, 0, 10, 10, 0]] })
    const out = judge({ file: lock(units, { rest: { ...other, g: other.o } }) }, { m: read(HOLE), q, n })
    expect(answers(out.summary).restore).toBe(restore)
  })

  it('with nothing unfinished and no version, says why', () => {
    const none = interruptedText({ moved: 1, total: 2, faults: [] }, { go: true, restore: false, back: false })
    expect(none.note).toContain("so the plugin doesn't restore a version")
  })

  it('FR-3.2: a component is left out when its parent, name or size changed', () => {
    const state = { parentId: 's', name: 'Primary', path: 'Button', variants: 0, w: 120, h: 40 }
    const u = unit({ q: hashOf(state) })
    expect(sameAsApproved(u, state, u.h)).toBe(true)
    for (const changed of [{ name: 'Other' }, { parentId: 'x' }, { w: 121 }]) expect(sameAsApproved(u, { ...state, ...changed }, u.h)).toBe(false)
    expect(sameAsApproved(u, state, 'other')).toBe(false)
  })
})

describe('SRS-36 FR-3.6 what the question says', () => {
  const fault = (extra) => ({ id: 'm', left: ['missing'], changed: false, back: true, name: 'Button', screen: 'Login', home: 'Components', ...extra })
  const said = (faults, can = { go: true, restore: true }) => interruptedText({ moved: 4, total: 10, faults }, can)
  const head = 'A move was interrupted. 4 of 10 components were moved. '

  it('unchanged screens', () => {
    expect(said([fault()])).toEqual({
      text: `${head}Button in Login is missing from its screen.`,
      stays: 'Ignore changes nothing: Button stays missing in Login. Its original is in Components.', note: null,
    })
    expect(said([]).text).toBe(`${head}Nothing is missing.`)
    expect(said([fault({ left: ['layout'] })]).text).toBe(`${head}Nothing is missing.`)
    expect(said([fault({ left: ['extra'] })]).stays).toBe('Ignore changes nothing: the extra copy of Button stays in Login.')
    expect(said([fault({ left: ['outside'] })]).stays).toBe('Ignore changes nothing: Button stays moved and unchecked.')
  })

  it('changed screens, what Go back does and why there is none', () => {
    const can = { go: false, restore: false, back: true }
    expect(said([fault({ changed: true })], can)).toMatchObject({
      text: `${head}Button is missing from Login. Login is not as the plugin left it, so the plugin does not repair it.`,
      note: 'Go back puts Button back into Login. Nothing else changes.',
    })
    expect(said([fault({ changed: true, left: ['unchecked'] })], can)).toMatchObject({
      text: `${head}Button was moved, but Login is not as the plugin left it, so the plugin could not check it.`,
      note: 'Go back puts Button back into Login and removes its copy. Nothing else changes.',
    })
    expect(said([fault({ changed: true, left: ['extra'] })], can).text).toBe(`${head}Login has an extra copy of Button, and is not as the plugin left it.`)
    expect(said([fault({ changed: true, x: 1 })], can).text).toContain('Continue could not finish Button in Login. Button is missing from Login.')
    expect(said([fault({ changed: true, x: 2 })], can).text).toContain("Button is in Login again, but the plugin can't confirm its place. Check it. Undo takes this step back.")
    expect(said([fault({ changed: true })], { go: false, restore: false, back: false }).note).toContain("The plugin can't put it back safely.")
    const four = ['a', 'b', 'c', 'd'].map((name) => fault({ name }))
    expect(said(four).text).toContain('And 1 more.')
    expect(said(four, can).note).toBe('Go back puts a, b, c and 1 more back into their screens. Nothing else changes.')
  })
})

describe('SRS-36 FR-4.7, FR-3.4: what somebody changed inside a copy or an original (B1)', () => {
  const edited = (r) => ({ ...r, copies: (r.copies ?? [copyOf()]).map((c) => ({ ...c, edited: true })) })

  it.each([
    ['beside the original', edited(BESIDE), {}, ['extra', 'edited']],
    ['beside the original, checked and taken back by Penpot', edited(BESIDE), { st: 'checked' }, ['extra', 'edited']],
    ['left in the screen, the original already home', edited({}), {}, ['edited']],
  ])('an edited copy %s counts as changed, and nothing puts it back', (_name, r, u, left) => {
    expect(of(r, u)).toMatchObject({ state: 'changed', left, back: false })
  })

  it('a moved and checked component whose copy was edited later does not hold the others', () => {
    const units = [unit(), unit({ id: 'x', st: 'checked' })]
    const out = judge({ file: lock(units) }, { m: read(HOLE), x: read(edited({})) })
    expect(out.verdicts.x.state).toBe('finished')
    expect(answers(out.summary)).toEqual({ go: true, restore: false, back: true })
  })

  it.each([
    ['an original was edited', {}, { inside: 'other' }],
    ['the lock has nothing of the original', { e: null }, {}],
    ['the original cannot be told', {}, { inside: null }],
  ])('the version is not offered when %s', (_name, u, r) => {
    const out = judge({ file: lock([unit(u)]) }, { m: read({ ...HOLE, ...r }) })
    expect(answers(out.summary)).toMatchObject({ go: true, restore: false })
  })

  it('the question names the copy and says why only Ignore is left', () => {
    const out = judge({ file: lock() }, { m: read(edited(BESIDE)) })
    const can = answers(out.summary)
    expect(can).toEqual({ go: false, restore: false, back: false })
    const { text, note } = interruptedText(out.summary, can)
    expect(text).toContain('The copy of Button in Login was edited since the move stopped, so the plugin does not remove it.')
    expect(note).toBe('Continue and Go back would remove that copy. Ignore keeps everything as it is: delete the copy or the original yourself.')
  })

  it('FR-1.5: the state after three undos of a finished move, with the copy gone, asks (fault 37)', () => {
    const units = [unit({ st: 'checked' }), unit({ id: 'b', st: 'moving', copy: null }), unit({ id: 'c', st: 'todo', copy: null })]
    const design = { m: read(HOLE), b: read(HOLE), c: read(HOLE) }
    expect(judge({ file: lock(units), ended: ['move-100'] }, design).action).toBe('ask')
  })
})
