import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { SPEED_PROMPTS, GATE_PROMPTS, SPEED_PAGE_PREFIX, fixtureScript, searchResultsScript, checklistScript } from '../speedPrompts.js'
import { findSesForbiddenTokens, prepareScript } from '@/codeMode/prepareScript'
import { searchResults } from '@/plugin/__tests__/srs17Fixtures'
import { CLEARABLE_PAGE, BOARD_OF_A } from '@/plugin/e2eSrs34Probe'
import { agents } from '@/assets/agents/agents'

const brief = readFileSync(resolve(process.cwd(), '.gluecharm/docs/plans/m5-results/gallery/p1.txt'), 'utf8').replace(/\n$/, '')

function draw(code) {
  const made = []
  const create = (type) => () => {
    const shape = { type, children: [], resize(w, h) { Object.assign(this, { width: w, height: h }) }, appendChild(c) { this.children.push(c) } }
    made.push(shape)
    return shape
  }
  const penpot = { createBoard: create('board'), createRectangle: create('rectangle'), createText: create('text') }
  // the script is the body of an async function, as in runScript
  // eslint-disable-next-line no-new-func
  return new Function('penpot', `return (async () => {${code}})()`)(penpot).then((result) => ({ result, made }))
}

const nodes = (n) => 1 + n.children.reduce((sum, c) => sum + nodes(c), 0)

describe('SRS-34 speed prompts', () => {
  it('SRS-34 AC-1: prompt B is the stored brief, letter for letter', () => {
    expect(SPEED_PROMPTS.B.text).toBe(brief)
  })

  it('SRS-34 AC-1: prompt A asks for the Dashboard only and goes to the Drawer', () => {
    const lines = brief.split('\n')
    const [intro, dashboard, rules] = SPEED_PROMPTS.A.text.split('\n')
    expect(intro).toContain('ONE 390x844 phone screen, board "1 Dashboard"')
    expect(dashboard).toBe(lines[1])
    expect(rules).toBe(lines.at(-1))
    expect(SPEED_PROMPTS.A.text).not.toContain('2 Transactions')
    expect(SPEED_PROMPTS.A.agentId).toBe('drawer')
    expect(SPEED_PROMPTS.A.text).toContain(`board "${BOARD_OF_A}"`)
  })

  it('SRS-34 AC-1: the four prompts are frozen and name agents that exist', () => {
    expect(Object.keys(SPEED_PROMPTS)).toEqual(['A', 'B', 'C', 'D'])
    expect(Object.isFrozen(SPEED_PROMPTS)).toBe(true)
    const ids = agents.map((a) => a.id)
    for (const p of Object.values(SPEED_PROMPTS)) {
      expect(Object.isFrozen(p)).toBe(true)
      expect(ids).toContain(p.agentId)
    }
    expect(SPEED_PROMPTS.D.text).toBeNull()
    expect(SPEED_PAGE_PREFIX).toBe(CLEARABLE_PAGE)
  })

  it('SRS-34 AC-1: the fixture script creates one shape per node of Search Results', async () => {
    const tree = searchResults()
    const { result, made } = await draw(searchResultsScript())
    expect(made).toHaveLength(nodes(tree) - 1) // the page itself is there already
    expect(result).toEqual({ created: made.length })
    const screen = made[0]
    expect(screen).toMatchObject({ type: 'board', name: 'Search Results', x: 0, y: 0, width: 390, height: 844 })
    expect(made.find((s) => s.name === '$80')).toMatchObject({ type: 'text', x: 331, y: 260, fontSize: '16', align: 'right', growType: 'fixed' })
    expect(fixtureScript(tree)).toBe(searchResultsScript())
  })
})

describe('SRS-34 AC-11: the quality gate', () => {
  const runs = [SPEED_PROMPTS.C, ...Object.values(GATE_PROMPTS)]

  /** A page as the checklist reads it, from the plain tree of the fixture. */
  function pageOf(nodes) {
    const all = []
    const make = (n) => {
      const shape = { ...n, id: `s${all.length}` }
      all.push(shape)
      shape.children = (n.children ?? []).map(make)
      return shape
    }
    nodes.forEach(make)
    return { all, penpot: { currentPage: { findShapes: () => all } } }
  }
  // eslint-disable-next-line no-new-func
  const read = (run, penpot) => new Function('penpot', checklistScript(run))(penpot)
  const fixtureNodes = () => JSON.parse(searchResultsScript().match(/const nodes = (.*);\n/)[1])

  it('SRS-34 AC-11: five edits and five components, each with a checklist a script can read', () => {
    expect(runs.map((r) => r.id)).toEqual(['C', 'E2', 'E3', 'E4', 'E5', 'K1', 'K2', 'K3', 'K4', 'K5'])
    const ids = agents.map((a) => a.id)
    for (const run of runs) {
      expect(ids).toContain(run.agentId)
      const { total, passed } = read(run, pageOf([]).penpot)
      expect(total, run.id).toBeGreaterThanOrEqual(2)
      expect(total, run.id).toBeLessThanOrEqual(4)
      expect(passed, `${run.id}: an empty page does not pass`).toBeLessThan(total)
      expect(findSesForbiddenTokens(checklistScript(run))).toEqual([])
      expect(() => prepareScript(checklistScript(run))).not.toThrow()
    }
  })

  it('SRS-34 AC-11: an edit does not pass on the screen as drawn and passes once done', () => {
    const done = {
      E2: (all) => { for (const name of ['View map button', 'Sort chip']) all.find((s) => s.name === name).fills = [{ fillColor: '#0F766E' }] },
      E3: (all) => { for (const name of ['Dr. Ana Ruiz', 'Dr. Li Wei']) all.find((s) => s.name === name).fontSize += 2 },
      E4: (all) => { const card = all.find((s) => s.name === 'Card 2'); for (const s of [card, ...card.children]) s.y += 8 },
      E5: (all) => {
        const card = all.find((s) => s.name === 'Card 1')
        const label = { id: 'new', type: 'text', name: 'Sponsored', characters: 'Sponsored', fontSize: 14, fills: [], children: [] }
        card.children.push(label)
        all.push(label)
      },
    }
    for (const [id, edit] of Object.entries(done)) {
      const page = pageOf(fixtureNodes())
      const run = GATE_PROMPTS[id]
      const untouched = read(run, page.penpot)
      expect(untouched.passed, id).toBeLessThan(untouched.total)
      edit(page.all)
      const after = read(run, page.penpot)
      expect(after.passed, id).toBe(after.total)
    }
  })
})
