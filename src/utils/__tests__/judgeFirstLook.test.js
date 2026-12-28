// SRS-24 FR-9: the first-look questions of J-1, the reading of their answers and the routes.
import { describe, it, expect } from 'vitest'
import {
  firstLookQuestions, firstContext, visibleLayers, readFirstLook, routeOf, ROUTES_ON, KIND_CATEGORY,
} from '../judgeFirstLook'
import { QUESTION_SET } from '../../assets/judgeQuestions'
import { breakerQuestions } from '../judgeCascade'

const IDS = QUESTION_SET.firstLook.findings.map((f) => f.id)
const noul = (p) => ({ type: 'noul', p })
const choice = (value, confidence = 0.9) => ({ type: 'choice', value, confidence, probabilities: {} })
const leaf = (id, over = {}) => ({ id, type: 'rectangle', x: 10, y: 10, width: 50, height: 50, ...over })
const screen = (children, over = {}) => ({ id: 'screen', type: 'board', x: 0, y: 0, width: 400, height: 2000, children, ...over })
const page = (s) => ({ id: 'p', type: 'page', isPage: true, x: 0, y: 0, width: 400, height: 2000, children: [s] })
const layers = (children, pic = {}, over = {}) => visibleLayers(page(screen(children, over)), 'screen', pic)

describe('SRS-24 AC-23 the questions of the first request', () => {
  it('SRS-24 AC-23: with the breakers there are 53, in order; main_action is asked twice, the second reversed', () => {
    const q = firstLookQuestions({ findingIds: IDS })
    const names = Object.keys(q)
    expect(Object.keys(breakerQuestions()).length + names.length).toBe(53)
    const findings = IDS.flatMap((id) => (id === 'main_action' ? [id, 'main_action_b'] : [id])) // the order of the table
    expect(names.slice(0, 10)).toEqual([...findings, 'blank', 'wireframe', 'screen_kind'])
    expect(names.slice(10)).toEqual(QUESTION_SET.firstLook.inventory.map((x) => x.id))
    const options = Object.keys(q.main_action.criteria)
    expect(Object.keys(q.main_action_b.criteria)).toEqual([...options.slice(0, -1).reverse(), 'other'])
    for (const [name, one] of Object.entries(q)) {
      if (one.type === 'noul') expect(Object.keys(one.criteria), name).toEqual(['true', 'false'])
    }
  })

  it('SRS-24 AC-30: a cut picture leaves three out and says so; the inventory can be off; only the rules that run', () => {
    const cut = Object.keys(firstLookQuestions({ findingIds: IDS, cut: true }))
    for (const n of ['cut_off', 'has_footer', 'has_screen']) expect(cut).not.toContain(n)
    expect(cut).toHaveLength(46)
    const off = Object.keys(firstLookQuestions({ findingIds: ['stray'], inventory: false }))
    expect(off).toEqual(['stray', 'blank', 'wireframe', 'screen_kind'])
    expect(firstContext('CTX.', true)).toBe(`${QUESTION_SET.firstLook.context} CTX. ${QUESTION_SET.firstLook.cutContext}`)
    expect(firstContext('CTX.')).toBe(`${QUESTION_SET.firstLook.context} CTX.`)
  })
})

describe('SRS-24 AC-25 almost empty', () => {
  it('SRS-24 AC-25: the visible layers of the screen inside the picture, counted up to 3', () => {
    expect(visibleLayers(null, 'screen', {})).toBeNull()
    expect(visibleLayers(page(screen([])), 'other', {})).toBeNull()
    expect(layers([])).toBe(0)
    expect(layers([leaf('a'), leaf('b')])).toBe(2)
    expect(layers([leaf('a'), leaf('b'), leaf('c'), leaf('d')])).toBe(3)
    const five = [1, 2, 3, 4, 5].map((i) => leaf(`h${i}`))
    expect(layers([{ ...leaf('g'), hidden: true, children: five }])).toBe(0)
    expect(layers([leaf('a', { opacity: 0 }), leaf('b', { width: 0 }), leaf('c', { x: 900 })])).toBe(0)
    expect(layers([leaf('a', { y: 1500 }), leaf('b')])).toBe(2)
    expect(layers([leaf('a', { y: 1500 }), leaf('b')], { cut: true, shown: { width: 400, height: 900 } })).toBe(1)
    expect(layers([{ ...leaf('w'), type: 'board', children: [leaf('t1'), leaf('t2')] }])).toBe(2)
    expect(layers([{ ...leaf('f'), type: 'board', children: [] }])).toBe(1)
    expect(layers([leaf('a', { x: undefined })])).toBe(1)
    expect(layers([{ ...leaf('c'), cut: true }])).toBe(3)
    expect(layers([], {}, { cut: true })).toBe(3)
  })

  it('SRS-24 AC-25: "almost empty" ends the run only with fewer than 3 layers or no tree', () => {
    const read = (p, tree) => readFirstLook({ blank: noul(p) }, { findingIds: [], tree, screenId: 'screen', pic: {} }).blank
    const two = page(screen([leaf('a'), leaf('b')]))
    const three = page(screen([leaf('a'), leaf('b'), leaf('c')]))
    expect(read(0.8, two)).toBe('ended')
    expect(read(0.8, null)).toBe('ended')
    expect(read(0.8, three)).toBe('seen')
    expect(read(0.79, two)).toBeNull()
  })
})

describe('SRS-24 AC-27 the reading', () => {
  const read = (answers, over = {}) => readFirstLook(answers, { findingIds: IDS, screenId: 'screen', ...over })
  const main = (a, b) => read({ main_action: a, main_action_b: b }).findings.find((f) => f.id === 'main_action')

  it('SRS-24 AC-27: main_action flags only when both readings agree on a fault', () => {
    for (const v of ['several_compete', 'hard_to_find']) expect(main(choice(v), choice(v, 0.3))).toMatchObject({ judge: 'flags', option: v, answered: true })
    expect(main(choice('one_clear'), choice('one_clear'))).toMatchObject({ judge: 'fine', answered: true })
    expect(main(choice('several_compete'), choice('hard_to_find'))).toMatchObject({ judge: 'unsure', option: null, answered: false })
    expect(main(choice('several_compete', 0.5), choice('several_compete', 0.5))).toMatchObject({ judge: 'unsure', option: 'several_compete', weak: true, answered: true })
    expect(main(choice('several_compete'), null)).toMatchObject({ judge: 'unsure', answered: false })
  })

  it('SRS-24 AC-27: a yes/no finding reads like a breaker; an unsure wireframe or kind is no answer', () => {
    const rows = Object.fromEntries(read({ placeholder: noul(0.8), stray: noul(0.79), uneven: noul(0.2) }).findings.map((f) => [f.id, f]))
    expect(rows.placeholder).toMatchObject({ judge: 'flags', answered: true })
    expect(rows.stray).toMatchObject({ judge: 'unsure', answered: true })
    expect(rows.uneven).toMatchObject({ judge: 'fine', answered: true })
    expect(rows.stretched).toMatchObject({ judge: 'unsure', answered: false })
    expect(read({ wireframe: noul(0.9) }).wireframe).toBe(true)
    expect(read({ wireframe: noul(0.1) }).wireframe).toBe(false)
    expect(read({ wireframe: noul(0.5) }).wireframe).toBeNull()
    expect(read(undefined, { inventory: false })).toMatchObject({ kind: null, blank: null, seen: [], notSeen: [], unclear: [] })
    expect(read({ has_footer: noul(0.01) }, { cut: true }).notSeen).toEqual([])
  })
})

describe('SRS-24 AC-26 routes (FR-9.6)', () => {
  const none = { skipPairs: [], mute: [], category: '' }
  const look = (over) => ({ wireframe: null, kind: null, ...over })

  it('SRS-24 AC-26, D-10: routes are off in the product', () => {
    expect(ROUTES_ON).toBe(false)
    expect(routeOf(look({ wireframe: true, kind: 'collection' }))).toEqual(none)
  })

  it('SRS-24 AC-26: with routes on each row of FR-9.6 has its effect', () => {
    const on = (over, category) => routeOf(look(over), { on: true, category })
    expect(on({ wireframe: true })).toEqual({ skipPairs: ['engagement', 'colour', 'craft'], mute: ['placeholder'], category: '' })
    expect(on({ kind: 'collection' })).toEqual({ skipPairs: ['focal_point'], mute: ['main_action'], category: '' })
    expect(on({ kind: 'message' })).toEqual({ skipPairs: ['engagement'], mute: [], category: 'message screen' })
    expect(on({ wireframe: true, kind: 'message' }).skipPairs).toEqual(['engagement', 'colour', 'craft'])
    for (const [kind, name] of Object.entries(KIND_CATEGORY)) {
      expect(on({ kind }).category).toBe(name)
      expect(on({ kind }, 'bakery').category).toBe('')
    }
    expect(on({ wireframe: false, kind: null })).toEqual(none)
    expect(routeOf(null, { on: true })).toEqual(none)
  })
})

describe('SRS-24 AC-33 two readings of main_action that agree without being sure', () => {
  const read = (a, b) => readFirstLook({ main_action: a, main_action_b: b }, { findingIds: IDS, screenId: 'screen' })
  const main = (a, b) => read(a, b).findings.find((f) => f.id === 'main_action')

  it('SRS-24 AC-33: a fault at 0.76 and 0.70 is a weak row; the sure answer of the look stays empty', () => {
    for (const v of ['several_compete', 'hard_to_find']) {
      expect(main(choice(v, 0.76), choice(v, 0.7))).toMatchObject({ option: v, weak: true, judge0: 'unsure', judge: 'unsure', answered: true })
      expect(read(choice(v, 0.76), choice(v, 0.7)).mainAction).toBeNull()
    }
    expect(main(choice('several_compete', 0.9), choice('several_compete', 0.3))).toMatchObject({ judge: 'flags', weak: false })
  })

  it('SRS-24 AC-33: a non-fault option, different options or a missing confidence give no answer', () => {
    const none = { option: null, weak: false, answered: false }
    expect(main(choice('one_clear', 0.5), choice('one_clear', 0.5))).toMatchObject(none)
    expect(main(choice('several_compete', 0.5), choice('hard_to_find', 0.5))).toMatchObject(none)
    expect(main(choice('several_compete', 0.5), choice('several_compete', null))).toMatchObject(none)
    expect(main(choice('several_compete', 0.5), null)).toMatchObject(none)
  })
})

describe('SRS-24 AC-33 the lower limit of 0.5 (FR-9.8, D-15)', () => {
  const main = (a, b) => readFirstLook({ main_action: choice('several_compete', a), main_action_b: choice('several_compete', b) }, { findingIds: IDS, screenId: 'screen' })
    .findings.find((f) => f.id === 'main_action')

  it('SRS-24 AC-33: 0.5 and 0.799 are weak; below 0.5 with none of 0.8 is no answer', () => {
    expect(main(0.5, 0.799)).toMatchObject({ weak: true, judge: 'unsure', answered: true })
    expect(main(0.499, 0.79)).toMatchObject({ option: null, weak: false, answered: false, judge: 'unsure' })
  })

  it('SRS-24 AC-33: one reading of 0.8 flags, whatever the other', () => {
    for (const [a, b] of [[0.49, 0.8], [0.3, 0.9]]) expect(main(a, b)).toMatchObject({ judge: 'flags', weak: false })
  })
})
