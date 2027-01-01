// SRS-25 part 3: the plan of a move and the run as a state machine (FR-5.1 to FR-5.4, FR-5.7, FR-5.15 to FR-5.17).
import { describe, it, expect } from 'vitest'
import {
  buildPlan, chosen, toggleUnit, planLines, runReducer, resultText, canContinue, INITIAL_MOVE, cantMove, waysOut,
  byHandSteps, planTitle, T2_PASSED, T3_PASSED,
} from '../dsMove.js'
import { MOVE_TEXTS } from '../../assets/moveTexts.js'

const pages = [{ id: 'p1', name: 'Design system' }, { id: 'p2', name: 'Screens' }]
const home = (places, reason = 'default') => ({ reason, places, exists: true, choiceLost: false })
const place = (pageId, boardId = 'kit', boardName = 'COMPONENTS') => ({ pageId, pageName: pages.find((p) => p.id === pageId).name, boardId, boardName })
const unit = (id, { pageId = 'p1', top = 'screen', family = 'Button', name = 'COMPONENTS' } = {}) => ({
  id, componentIds: [`c-${id}`], family, top: { id: top, name: top === 'kit' ? name : top, type: 'board', pageId },
})
const state = (u, extra = {}) => ({
  id: u.id, name: u.id, path: u.family, componentIds: u.componentIds, pageId: u.top.pageId, top: u.top.id, topName: 'Checkout',
  kind: 'plain', variants: 0, why: null, ...extra,
})
const plan = (units, extra = {}) => buildPlan({
  id: 'plan-1', home: home([place('p1')]), units, states: units.map((u) => state(u)), pages,
  homes: [{ id: 'kit', layout: 'flex' }], ...extra,
})

describe('SRS-25 FR-5.1 the plan of a move', () => {
  it('AC-11 (FR-5.1): a plan names the home, what is created, each unit with from, to and copies', () => {
    const units = [unit('Primary'), unit('held', { top: 'kit' })]
    const p = plan(units, { counts: { 'c-Primary': 3 } })
    expect(p.homeText).toBe('Home: board COMPONENTS on page Design system (default)')
    expect(p.create).toEqual([])
    expect(p.units).toHaveLength(1)
    expect(p.units[0]).toMatchObject({
      name: 'Button / Primary', copies: 3, kind: 'plain', lands: 'flow', on: true,
      from: { pageName: 'Design system', topName: 'Checkout', loose: false }, to: { boardId: 'kit', boardName: 'COMPONENTS' },
    })
    const lines = planLines(p, 'p2')
    expect(lines.title).toBe('Move 1 component to COMPONENTS on page Design system')
    expect(lines.button).toBe('Move 1 component')
    expect(lines.opens).toEqual(['The plugin will open page Design system.'])
    expect(lines.units[0].lines).toContain('A copy stays in Checkout, so the screen looks the same.')
    expect(lines.units[0].lines).toContain('3 copies in this file.')
    expect(lines.footer[0]).toBe("Other files may use these components. The plugin can't see them.")
    const missing = plan([unit('a')], { home: home([place('p1', null)]) })
    expect(missing.create).toEqual([{ pageId: 'p1', pageName: 'Design system', name: 'COMPONENTS' }])
  })

  it('AC-11 (FR-5.2): each reason is listed and its unit is not among the units to move', () => {
    const units = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => unit(id))
    const [a, b, c, d, e, f] = units
    const p = plan(units, {
      states: [state(a, { why: 'nested' }), state(b, { why: 'locked' }), state(c, { why: 'mask' }), state(d, { why: 'links' }), state(e), state(f)],
      linksTo: ['e'], flows: ['f'],
    })
    expect(p.units).toEqual([])
    expect(Object.fromEntries(p.left.map((u) => [u.id, u.why]))).toEqual({ a: 'nested', b: 'locked', c: 'mask', d: 'links', e: 'links', f: 'flow' })
    expect(planLines(p).left.every((l) => l.reason)).toBe(true)
  })

  it('AC-11: a unit on another page than its home is left alone and named', () => {
    const far = unit('far', { pageId: 'p2' })
    const second = unit('second', { top: 'other-kit' })
    second.top.name = 'COMPONENTS'
    const p = plan([far, second])
    expect(p.units).toEqual([])
    expect(p.left.map((u) => [u.id, u.why])).toEqual([['second', 'second-board'], ['far', 'other-page']])
    // FR-1.4 with two home boards: the family's board is on another page, so the plugin cannot take it there
    const held = unit('held', { pageId: 'p2', top: 'kit2' })
    const stray = unit('stray')
    const two = buildPlan({
      id: 'x', pages, units: [held, stray], states: [state(stray)], home: home([place('p1'), place('p2', 'kit2')], 'structure'),
    })
    expect(two.left.map((u) => [u.id, u.why])).toEqual([['stray', 'other-page']])
  })

  it('AC-11: a unit switched off is not sent', () => {
    const p = toggleUnit(plan([unit('a'), unit('b')]), 'a')
    expect(chosen(p).map((u) => u.id)).toEqual(['b'])
    expect(planLines(p).button).toBe('Move 1 component')
  })

  it('AC-12 (FR-5.17): the plan says "last in the board" for a flex or grid home and "below" for a plain one', () => {
    for (const [layout, text] of [['flex', 'Lands last in the board.'], ['grid', 'Lands last in the board.'], ['none', 'Lands below the last component, 40 px apart.']]) {
      const p = plan([unit('a')], { homes: [{ id: 'kit', layout }] })
      expect(planLines(p).units[0].lines).toContain(text)
    }
  })

  it('AC-11: the same reads give the same plan in any order of the input', () => {
    let seed = 7
    const next = (n) => { seed = (seed * 16807) % 2147483647; return seed % n }
    const shuffle = (list) => {
      const out = [...list]
      for (let i = out.length - 1; i > 0; i -= 1) { const j = next(i + 1); [out[i], out[j]] = [out[j], out[i]] }
      return out
    }
    for (let run = 0; run < 200; run += 1) {
      const units = Array.from({ length: 1 + next(6) }, (_, i) => unit(`u${i}`, {
        pageId: next(3) ? 'p1' : 'p2', family: ['Button', 'Card', 'Chip'][next(3)], top: next(3) ? 'screen' : 'kit',
      }))
      const states = units.map((u) => state(u, { why: next(5) ? null : 'locked' }))
      const one = plan(units, { states })
      const two = plan(shuffle(units), { states: shuffle(states) })
      expect(two).toEqual(one)
    }
  })
})

describe('SRS-25 the run', () => {
  const planned = (p = plan([unit('a'), unit('b'), unit('c')])) => runReducer(runReducer(INITIAL_MOVE, { type: 'reading' }), { type: 'planned', plan: p })
  const go = (s, ...events) => events.reduce((state_, e) => runReducer(state_, typeof e === 'string' ? { type: e } : e), s)
  const running = () => go(planned(), 'approve', { type: 'begin-ok', version: {}, planId: 'plan-1' })

  it('AC-13 (FR-5.15): each moment has its text, with the counts', () => {
    const start = running()
    const name = { type: 'unit-start', index: 1, name: 'Button / a' }
    expect(resultText(go(start, 'unit-fixed', 'unit-fixed', 'unit-fixed', 'end'))).toBe(
      '3 components moved. All copies in this file are still linked. A version from before the move is saved.')
    const linked = plan([unit('a'), unit('b'), unit('c')], { linksTo: ['c'] })
    expect(resultText(go(planned(linked), 'approve', { type: 'begin-ok', planId: 'plan-1' }, 'unit-fixed', 'unit-skipped', 'end'))).toBe(
      '1 of 3 moved. 1 changed since the plan and was skipped. 1 has prototype links and was left in place.')
    expect(resultText(go(start, 'unit-fixed', name, 'unit-failed'))).toBe(
      'Stopped at Button / a. Penpot did not apply the move, so it is back where it was. 1 of 3 moved.')
    expect(resultText(go(start, name, 'unit-stuck'))).toBe(
      'Stopped at Button / a. It could not be put back. Restore the version from before the move.')
    expect(resultText(go(start, 'unit-fixed', 'page-changed'))).toBe('Paused: you opened another page. 1 of 3 moved.')
    expect(resultText(go(start, 'turn'))).toBe('Stopped: the agent started working. 0 of 3 moved.')
    expect(resultText(go(start, 'stop', 'unit-fixed'))).toBe('Stopped. 1 of 3 moved.')
    expect(resultText(planned(plan([])))).toBe('Everything is already in place.')
    expect(resultText(go(start, 'unit-fixed', 'end', { type: 'rollback', name: 'Button / a' }))).toContain('back where it was. 0 of 3 moved.')
  })

  it('AC-13 (FR-5.4): a new plan, a stop, a page change, a turn and a reload each end the approval', () => {
    const approved = go(planned(), 'approve')
    expect(approved.approvedId).toBe('plan-1')
    for (const type of ['new-plan', 'stop', 'page-changed', 'turn', 'reload', 'reading']) {
      const after = go(approved, type)
      expect(after.approvedId, type).toBeNull()
      expect(go(after, { type: 'begin-ok' }).state, type).not.toBe('running')
    }
    expect(go(approved, { type: 'toggle', id: 'a' })).toMatchObject({ state: 'planned', approvedId: null })
    expect(go(planned(), { type: 'begin-ok' }).state).toBe('planned')
    expect(go(planned(plan([])), 'approve').state).toBe('planned')
  })

  it('AC-13 (FR-5.7): nothing is sent after a failure', () => {
    const failed = go(running(), { type: 'unit-start', index: 1, name: 'x' }, 'unit-failed')
    for (const type of ['unit-start', 'unit-fixed', 'end', 'approve', 'begin-ok']) {
      expect(runReducer(failed, { type, index: 2, name: 'y' })).toBe(failed)
    }
  })
})

describe('SRS-36 a continued run', () => {
  it('SRS-36 FR-3.6: counts from the lock and says what is back and what was left out', () => {
    const plan = { id: 'p', resume: true, units: [], left: [], pages: [] }
    let s = { ...INITIAL_MOVE, state: 'planned', plan }
    const resume = { total: 10, moved: 9, leftOut: ['Chip'] }
    for (const event of [{ type: 'approve' }, { type: 'begin-ok', planId: 'p', resume }, { type: 'mended', name: 'Button', screen: 'Login' }, { type: 'end' }]) {
      s = runReducer(s, event)
    }
    expect(resultText(s)).toBe('10 of 10 components moved. Button in Login is back. Left out, changed since the plan: Chip.')
  })

  it('SRS-25 9.3: Continue is offered only when a unit did not move', () => {
    expect([{ moved: 2, total: 2, skipped: 0 }, { moved: 1, total: 2, skipped: 0 }, { moved: 2, total: 2, skipped: 1 }].map(canContinue))
      .toEqual([false, true, true])
  })
})

describe('SRS-25 FR-5.11 units on another page', () => {
  const files = [{ id: 'p1', name: 'Design system', boards: [{ id: 'kit', name: 'COMPONENTS' }] }, { id: 'p2', name: 'Screens', boards: [] }, { id: 'p3', name: 'Other', boards: [] }]
  const at = (pageId, n, extra = {}) => Array.from({ length: n }, (_, i) => unit(`${pageId}-${i}`, { pageId, ...extra }))
  const kit = () => home([place('p1')])
  const make = (units, extra = {}) => buildPlan({
    id: 'x', home: kit(), units, states: units.map((u) => state(u)), pages: files, ...extra,
  })

  it('AC-14 (FR-5.11): with T-2 failed a unit on another page is under "The plugin can\'t move these" and never among the units to move', () => {
    const p = make([...at('p1', 1), ...at('p2', 2)])
    expect([T2_PASSED, T3_PASSED]).toEqual([false, true])
    expect(p.units.map((u) => u.id)).toEqual(['p1-0'])
    expect(cantMove(p).map((u) => [u.id, u.pageName, u.topName, u.mainId])).toEqual([
      ['p2-0', 'Screens', 'Checkout', 'p2-0'], ['p2-1', 'Screens', 'Checkout', 'p2-1'],
    ])
    const lines = planLines(p)
    expect(lines.left).toEqual([])
    expect(lines.cant.units).toHaveLength(2)
    expect(MOVE_TEXTS.cantTitle).toBe("The plugin can't move these")
    // the constant only hides: told otherwise, the plan would list them as movable
    expect(make(at('p2', 1), { crossPage: true }).units).toHaveLength(1)
  })

  it('AC-14: the first way names the page with the most units, the second the page with the most units that can\'t move', () => {
    const held = at('p1', 4, { top: 'kit' })
    const ways = waysOut({ units: [...held, ...at('p2', 2), ...at('p3', 3)], home: kit(), pages: files })
    // page p1 holds the most and is the home board, not the whole page: that way is another home
    expect(ways.map((w) => [w.way, w.pageName])).toEqual([['page', 'Design system'], ['board', 'Other']])
    expect(planLines(make([...held, ...at('p3', 1)])).cant.ways[0].label).toBe('Use page Design system as the home')
  })

  it('AC-14: ties go to the first page', () => {
    const ways = waysOut({ units: [...at('p3', 2), ...at('p2', 2)], home: kit(), pages: files })
    expect(ways.map((w) => w.pageId)).toEqual(['p2', 'p2'])
  })

  it('AC-14: each way counts what it leaves on other pages', () => {
    const units = [...at('p1', 1, { top: 'kit' }), ...at('p2', 5), ...at('p3', 3)]
    const ways = waysOut({ units, home: kit(), pages: files })
    expect(ways.map((w) => [w.here, w.left])).toEqual([[5, 4], [5, 4]])
    const lines = planLines(make(units)).cant.ways
    expect(lines.map((w) => w.line)).toEqual([
      '5 of 9 components are on this page. 4 would be outside the home.',
      '5 of 9 components are on this page. 4 would be on other pages than the home.',
    ])
    expect(MOVE_TEXTS.pageLine(1, 0)).toBe('1 of 1 component is on this page. None would be outside the home.')
  })

  it('AC-14: a way that is the home of today is not offered', () => {
    const whole = home([{ pageId: 'p2', pageName: 'Screens', boardId: null, boardName: null }], 'choice')
    const units = [...at('p2', 3), ...at('p3', 1)]
    expect(waysOut({ units, home: whole, pages: files }).map((w) => [w.way, w.pageId])).toEqual([['board', 'p3']])
    expect(waysOut({ units: at('p1', 2), home: kit(), pages: files })).toEqual([])
  })

  it('AC-14: the second way names the COMPONENTS board when it exists and says when it has to be created', () => {
    const units = at('p2', 2)
    const missing = planLines(make(units)).cant.ways[1]
    expect([missing.boardId, missing.label]).toEqual([null, 'Use a new COMPONENTS board on page Screens'])
    const with2 = files.map((p) => (p.id === 'p2' ? { ...p, boards: [{ id: 'k2', name: ' components ' }] } : p))
    const found = planLines(make(units, { pages: with2 })).cant.ways[1]
    expect([found.boardId, found.label]).toEqual(['k2', 'Use COMPONENTS on page Screens as the home'])
  })

  it('AC-14: a main or a set named Components is never the board of a way out or of the plan', () => {
    const named = files.map((q) => (q.id === 'p2' ? { ...q, boards: [{ id: 'main', name: 'Components' }] } : q))
    const units = [unit('main', { pageId: 'p2', top: 'p2' }), unit('b', { pageId: 'p2' })]
    expect(waysOut({ units, home: kit(), pages: named })[1].boardId).toBeNull()
    const p = make(units, { pages: named, homeAs: { pageId: 'p2' } })
    expect(p.create).toEqual([{ pageId: 'p2', pageName: 'Screens', name: 'COMPONENTS' }])
    expect(p.units.map((u) => u.to.boardId)).toEqual([null, null])
  })

  it('AC-14: a plan for a board to be made lists it under "Will be created", moves the units of that page and offers no way', () => {
    const p = make([...at('p2', 2), ...at('p3', 1)], { homeAs: { pageId: 'p2' } })
    expect(p.create).toEqual([{ pageId: 'p2', pageName: 'Screens', name: 'COMPONENTS' }])
    expect(p.units.map((u) => u.id)).toEqual(['p2-0', 'p2-1'])
    expect(cantMove(p).map((u) => u.id)).toEqual(['p3-0'])
    expect(p.ways).toEqual([])
    expect(p.homeAs).toEqual({ pageId: 'p2', boardId: null, pageName: 'Screens', boardName: 'COMPONENTS' })
    expect(planLines(p).created).toEqual(['Will be created: board COMPONENTS on page Screens.'])
    // nothing is saved yet: no "(your choice)", and no step that names a home
    expect(planLines(p).home).toBe('Approving makes board COMPONENTS on page Screens the home.')
    expect(planLines(p).cant.steps).toEqual([])
  })

  it('AC-14 (T-3): the steps by hand name both pages and end with Plan the move; without T-3 there are none', () => {
    const cant = cantMove(make(at('p2', 1)))
    const steps = byHandSteps(cant)
    expect(steps).toHaveLength(4)
    expect(steps[0]).toBe('Open page Screens and select the component (Show selects it).')
    expect(steps[2]).toContain('Open page Design system and paste')
    expect(steps[3]).toBe('The component is now loose on the page. Plan the move puts it in COMPONENTS.')
    expect(byHandSteps(cant, false)).toEqual([])
    expect(MOVE_TEXTS.byHand('Screens', { pageId: null, pageName: 'Design system', boardName: 'COMPONENTS' })[2]).toContain('Make a page named Design system')
    expect(MOVE_TEXTS.byHand('Screens', { pageId: 'p1', pageName: 'Kit', boardName: null })[3]).toBe('The component is now on page Kit, which is the home.')
  })

  it('AC-14 (D-3): no text of a plan offers to rebuild a component', () => {
    const words = (v) => (typeof v === 'string' ? [v] : typeof v === 'function' ? [String(v)] : Object.values(v ?? {}).flatMap(words))
    expect(words(MOVE_TEXTS).length).toBeGreaterThan(40)
    for (const text of words(MOVE_TEXTS)) expect(text).not.toMatch(/rebuil|recreat/i)
  })

  it('AC-14: a plan with only units that can\'t move has its own title', () => {
    expect(planTitle(make(at('p2', 1)))).toBe('No component can be moved by the plugin yet')
    const locked = make(at('p1', 1), { states: at('p1', 1).map((u) => state(u, { why: 'locked' })) })
    expect(planTitle(locked)).toBe('Nothing can be moved')
  })
})
