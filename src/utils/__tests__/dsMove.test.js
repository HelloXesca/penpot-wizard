// SRS-25 part 3: the plan of a move and the run as a state machine (FR-5.1 to FR-5.4, FR-5.7, FR-5.15 to FR-5.17).
import { describe, it, expect } from 'vitest'
import { buildPlan, chosen, toggleUnit, planLines, runReducer, resultText, recordAction, INITIAL_MOVE, OTHER_MS } from '../dsMove.js'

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

  it('AC-13 (FR-5.16): the four answers for a record', () => {
    const record = { by: 'me', at: 1000, s: 'screen' }
    const read = { unit: { top: 'screen' }, copy: true }
    const at = { session: 'me', now: 2000, inHome: false }
    expect(recordAction(null, read, at)).toBe('none')
    expect(recordAction(record, read, at)).toBe('ask')
    expect(recordAction(record, { ...read, copy: false }, at)).toBe('clear')
    expect(recordAction(record, read, { ...at, inHome: true })).toBe('clear')
    expect(recordAction(record, { unit: null, copy: false }, at)).toBe('clear')
    expect(recordAction({ ...record, by: 'them' }, read, at)).toBe('other')
    expect(recordAction({ ...record, by: 'them' }, read, { ...at, now: 1000 + OTHER_MS })).toBe('ask')
  })
})
