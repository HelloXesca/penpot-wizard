// SRS-34 part 6.3: the plan of fixes on whole screens (fixScreens/*.json). A file is the reply of the `panel-tree` trial,
// or a rebuilt screen with the shapes that must stay. With FIX_SHOTS_DIR set, before and after pictures are written.
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { DEFAULT_RULE_IDS, lintDesign } from '../../plugin/beautyLint'
import { applyWrites, better, contentBox, indexTree, regionsOf, surfacesOf } from '../fixCopy'
import { damageOf } from '../fixGuard'
import { planFixes } from '../fixPlan'
import { treeToSvg } from './treeSvg'

const DIR = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixScreens')
const SHOTS = process.env.FIX_SHOTS_DIR
const say = (text) => process.stdout.write(`${text}\n`)
const round = (v) => Math.round(v * 10) / 10

const find = (json) => (json?.tree ? json : find(json?.payload ?? json?.result))
const screens = fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).sort()
  .map((f) => [f.replace('.json', ''), find(JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')))])

const insets = (idx, id, on) => {
  const b = contentBox(idx.get(id).node)
  const s = idx.get(on).node
  return [b.x0 - s.x, b.y0 - s.y, s.x + s.width - b.x1, s.y + s.height - b.y1].map(round)
}

function run(screen) {
  const lintOptions = { rules: DEFAULT_RULE_IDS, pageBackground: screen.pageBackground, libraryColours: screen.libraryColours ?? [], layoutStale: false }
  const plan = planFixes(screen.tree, { lintOptions, budgetMs: Infinity, now: () => 0 })
  const after = applyWrites(screen.tree, plan.writes)
  return { plan, after, lintOptions, before: indexTree(screen.tree), end: indexTree(after) }
}

const results = new Map()
const resultOf = (name, screen) => results.get(name) ?? results.set(name, run(screen)).get(name)

describe('SRS-34 AC-20 whole screens', () => {
  describe.each(screens)('%s', (name, screen) => {
    const expected = screen.expect ?? {}

    it('SRS-34 FR-9.4: H1 no shape is harmed', () => {
      const { plan, after } = resultOf(name, screen)
      expect(damageOf(screen.tree, after, { targets: new Set(plan.targets) })).toEqual([])
    })

    it('SRS-34 FR-9.2: H2 what lies on a surface stays with it', () => {
      const { plan, before, end } = resultOf(name, screen)
      for (const id of expected.keepX ?? []) expect(end.get(id).node.x, id).toBeCloseTo(before.get(id).node.x, 1)
      for (const id of expected.keepBox ?? []) {
        const [a, b] = [before.get(id).node, end.get(id).node]
        expect([b.y, b.height], id).toEqual([a.y, a.height])
      }
      for (const [id, on] of expected.keepInset ?? []) {
        // a fix of the shape's own (B-1 centres it, B-2 lines it up) may move it on its surface; H1 still holds for it
        const own = plan.steps.some((s) => ['B-1', 'B-2'].includes(s.rule) && s.writes.some((w) => w.id === id) && !s.writes.some((w) => w.id === on))
        const [a, b] = [insets(before, id, on), insets(end, id, on)]
        for (const side of [0, 1]) expect(Math.abs(a[side] - b[side]), `${id} in ${on}`).toBeLessThanOrEqual(own ? 4 : 0.5)
      }
    })

    // the expected places are written in the file: the code under test does not judge itself
    it.runIf(expected.after)('SRS-34 FR-9.2: H7 the shapes end where expected on their surfaces', () => {
      const { end } = resultOf(name, screen)
      expect(expected.after.map(([id, on]) => [id, on, insets(end, id, on)])).toEqual(expected.after)
    })

    it('SRS-34 FR-9.4: H3 the score is never worse', () => {
      const { plan } = resultOf(name, screen)
      expect(better(plan.base, plan.score)).toBe(false)
    })

    it('SRS-34 AC-20: H4, H5 what changed, and the time', () => {
      const { plan, after, before, end } = resultOf(name, screen)
      const started = performance.now()
      const lintOptions = resultOf(name, screen).lintOptions
      const timed = planFixes(screen.tree, { lintOptions })
      const ms = Math.round(performance.now() - started)
      say(`\n== ${name}: score ${plan.base.join('/')} to ${plan.score.join('/')}, ${plan.steps.length} steps, ${plan.writes.length} writes; with the 300 ms limit: ${ms} ms, cut ${timed.stats.cut}, score ${timed.score.join('/')}`)
      for (const [id, on] of surfacesOf(screen.tree)) {
        const [a, b] = [insets(before, id, on), insets(end, id, on)]
        if (String(a) === String(b)) continue
        const by = plan.steps.filter((s) => s.writes.some((w) => w.id === id || w.id === on)).map((s) => `${s.rule} ${s.action}`)
        say(`  ${before.get(id).node.type} ${id} on ${on}: ${a.join(' ')} to ${b.join(' ')} by ${by.join(', ')}`)
      }
      const why = {}
      for (const l of plan.left) why[`${l.rule} ${l.why}`] = (why[`${l.rule} ${l.why}`] ?? 0) + 1
      say(`  left: ${JSON.stringify(why)}`)
      if (!SHOTS) return
      fs.mkdirSync(SHOTS, { recursive: true })
      const outline = plan.writes.map((w) => w.id)
      const pictures = regionsOf(screen.tree).map((r) => `<div style="display:flex;gap:24px;align-items:flex-start">${treeToSvg(screen.tree, r.id, { outline })}${treeToSvg(after, r.id, { outline })}</div>`)
      const steps = plan.steps.map((s) => `<li>${s.rule} ${s.action}: ${s.writes.map((w) => w.id).join(', ')}</li>`).join('')
      const left = plan.left.map((l) => `<li>${l.rule} ${l.why}</li>`).join('')
      fs.writeFileSync(path.join(SHOTS, `${name}.html`), `<!doctype html><meta charset="utf-8"><body style="font-family:sans-serif;background:${screen.pageBackground}"><h3>${name}: before and after</h3>${pictures.join('')}<h4>Steps</h4><ol>${steps}</ol><h4>Left</h4><ul>${left}</ul>`)
    })

    // checked apart from sideMargins: what a Q-1 finding names is not on a card of its own parent
    it('SRS-17 FR-2.1: H6 no Q-1 finding names what lies on a card', () => {
      const idx = indexTree(screen.tree)
      const { lintOptions } = resultOf(name, screen)
      for (const f of lintDesign(screen.tree, { ...lintOptions, rules: ['Q-1'] }).findings) {
        const ids = [...(f.fix.moves ?? []).map((m) => m.shapeId), f.fix.shapeId].filter((id) => id && id !== f.owner.id)
        for (const id of ids) {
          const { node, parent } = idx.get(id)
          const box = contentBox(node)
          const card = parent.children.slice(0, parent.children.indexOf(node)).find((s) => s.type !== 'text' && s.type !== 'group' &&
            ((s.fills ?? []).length || (s.strokes ?? []).length) &&
            s.x <= box.x0 + 0.05 && s.y <= box.y0 + 0.05 && s.x + s.width >= box.x1 - 0.05 && s.y + s.height >= box.y1 - 0.05 &&
            (s.x - parent.x > 0.05 || parent.x + parent.width - s.x - s.width > 0.05) &&
            // what holds all the others is the unit's background, not a card
            parent.children.some((o) => o !== s && !(o.x >= s.x && o.y >= s.y && o.x + o.width <= s.x + s.width && o.y + o.height <= s.y + s.height)))
          expect(card?.id, `${id} lies on a card`).toBeUndefined()
        }
      }
    })
  })

  it('SRS-34 AC-20: H3 at least 2 of the 3 old screens get a better score', () => {
    const old = ['dashboard', 'panels', 'cards'].map((kind) => screens.find(([name, s]) => s.old && name.startsWith(kind)))
    const gained = old.filter(([name, screen]) => {
      const { plan } = resultOf(name, screen)
      return better(plan.score, plan.base)
    })
    expect(gained.length).toBeGreaterThanOrEqual(2)
  })
})
