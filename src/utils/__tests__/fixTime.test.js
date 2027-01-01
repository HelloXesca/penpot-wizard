// SRS-34 FR-9.4: the real time of one plan on large pages. The limit is far above what is measured, so that a loaded
// machine cannot break it; it is there to catch a cost that grows out of hand. The times are printed.
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { board, page, rect, rng, text } from '../../plugin/__tests__/beautyFixtures'
import { DEFAULT_RULE_IDS } from '../../plugin/beautyLint'
import { planFixes } from '../fixPlan'
import { guardOf } from '../fixGuard'

const LIMIT_MS = 15000
const DIR = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixScreens')
const find = (json) => (json?.tree ? json : find(json?.payload ?? json?.result))
const count = (node) => (node.children ?? []).reduce((n, c) => n + 1 + count(c), 0)

const largestReal = () => fs.readdirSync(DIR).filter((f) => f.startsWith('real-'))
  .map((f) => find(JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))))
  .sort((a, b) => count(b.tree) - count(a.tree))[0].tree

/** 20 cards of 19 layers on one wide board, a few pixels off here and there. */
const large = () => {
  const r = rng(400)
  const off = () => (r() < 0.3 ? Math.round(r() * 6) - 3 : 0)
  const cards = Array.from({ length: 20 }, (_, i) => {
    const x = 16 + (i % 5) * 320
    const y = 16 + Math.floor(i / 5) * 380
    const rows = Array.from({ length: 6 }, (_, k) => [
      rect(`i${i}-${k}`, x + 16 + off(), y + 16 + k * 56 + off(), 32, 32),
      text(`a${i}-${k}`, x + 60 + off(), y + 16 + k * 56, 120, 18, { fontSize: 14 }),
      text(`b${i}-${k}`, x + 60 + off(), y + 36 + k * 56, 90, 15, { fontSize: 12 }),
    ]).flat()
    return board(`c${i}`, x, y, 300, 360, rows)
  })
  return page([board('S', 0, 0, 1616, 1536, cards)])
}

describe('SRS-34 FR-9.4 the time of a plan', () => {
  it.each([['the largest real tree', largestReal], ['a page of 400 layers', large]])('SRS-34 FR-9.4: %s', { timeout: 120000 }, (name, make) => {
    const tree = make()
    let from = performance.now()
    guardOf(tree)
    const setUp = performance.now() - from
    from = performance.now()
    const plan = planFixes(tree, { lintOptions: { rules: DEFAULT_RULE_IDS } })
    const took = performance.now() - from
    from = performance.now()
    const whole = planFixes(tree, { lintOptions: { rules: DEFAULT_RULE_IDS }, budgetMs: Infinity })
    const full = performance.now() - from
    process.stdout.write(`\n== ${name}: ${count(tree)} layers, plan ${Math.round(took)} ms (set-up of the check ${Math.round(setUp)} ms), ${plan.steps.length} steps, cut ${plan.stats.cut}; without the budget ${Math.round(full)} ms, ${whole.steps.length} steps\n`)
    expect(took).toBeLessThan(LIMIT_MS)
    expect(full).toBeLessThan(LIMIT_MS)
  })
})
