// SRS-34 FR-9.4: the plan of fixes on random screens (randomScreens.js), judged by what the screen was drawn to be.
// The normal run takes 200 seeds; FIX_SEEDS=2000 is the full mark. FIX_SHOTS_DIR writes pictures of the worse ones.
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { DEFAULT_RULE_IDS, lintDesign } from '../../plugin/beautyLint'
import { applyWrites } from '../fixCopy'
import { planFixes } from '../fixPlan'
import { judge as deskJudge, screen as deskScreen } from './randomDesk'
import { judge, screen } from './randomScreens'
import { treeToSvg } from './treeSvg'

const SEEDS = +process.env.FIX_SEEDS || 200
const SHOTS = process.env.FIX_SHOTS_DIR
const lintOptions = { rules: DEFAULT_RULE_IDS, pageBackground: '#eeeeee', libraryColours: [], layoutStale: false }
const fixable = (tree) => lintDesign(tree, lintOptions).findings.filter((f) => f.fix).map((f) => f.key)

describe('SRS-34 AC-20 random screens', () => {
  it(`SRS-34 FR-9.4: nothing is worse on ${SEEDS} random screens after the plan of fixes`, { timeout: 600000 }, () => {
    const worse = []
    const kinds = {}
    let [found, gone, changed] = [0, 0, 0]
    for (let seed = 1; seed <= SEEDS; seed += 1) {
      const drawn = screen(seed)
      // no time limit: the result must not depend on the machine's load
      const plan = planFixes(drawn.tree, { lintOptions, budgetMs: Infinity, now: () => 0 })
      const after = applyWrites(drawn.tree, plan.writes)
      const before = fixable(drawn.tree)
      const left = new Set(fixable(after))
      found += before.length
      gone += before.filter((k) => !left.has(k)).length
      changed += plan.writes.length ? 1 : 0
      const problems = judge(drawn, after)
      if (!problems.length) continue
      worse.push([seed, ...problems[0]])
      for (const k of new Set(problems.map((p) => p[0]))) kinds[k] = (kinds[k] ?? 0) + 1
      if (SHOTS) {
        fs.mkdirSync(SHOTS, { recursive: true })
        fs.writeFileSync(path.join(SHOTS, `seed-${seed}.html`), `${treeToSvg(drawn.tree, 'S')}\n${treeToSvg(after, 'S')}\n<pre>${JSON.stringify({ problems, writes: plan.writes }, null, 1)}</pre>`)
      }
    }
    process.stdout.write(`\n== random screens: ${SEEDS} seeds, ${changed} changed, ${gone} of ${found} findings with a fix repaired, ${worse.length} screens worse ${JSON.stringify(kinds)}\n`)
    expect(worse.slice(0, 20)).toEqual([])
  })
})

// A second source (randomDesk.js) with its own judge: tables, forms, price cards, charts and dialogs over a scrim.
const DIALOG = new Set(['dlg', 'dt', 'dp', 'no', 'not', 'ok', 'okt', 'x'])

describe('SRS-34 AC-20 random desktop and phone pages', () => {
  it(`SRS-34 FR-9.4: nothing is worse and nothing behind a scrim is touched on ${SEEDS} pages`, { timeout: 600000 }, () => {
    const worse = []
    let [changed, dialogs] = [0, 0]
    for (let seed = 1; seed <= SEEDS; seed += 1) {
      const drawn = deskScreen(seed, 1)
      const plan = planFixes(drawn.tree, { lintOptions, budgetMs: Infinity, now: () => 0 })
      changed += plan.writes.length ? 1 : 0
      const scrim = JSON.stringify(drawn.tree).includes('"id":"dlg"')
      dialogs += scrim ? 1 : 0
      if (scrim) for (const w of plan.writes) if (!DIALOG.has(w.id)) worse.push([seed, 'behind the scrim', w.id])
      // the judge knows no scrim: a dialog shape "meeting" a shape of the hidden page is nothing anybody sees
      const seen = deskJudge(deskScreen(seed, 0), drawn, applyWrites(drawn.tree, plan.writes)).filter((p) => {
        const ids = p[1].split(/\/| on /)
        return !(scrim && ids.length === 2 && DIALOG.has(ids[0]) !== DIALOG.has(ids[1]))
      })
      if (seen.length) worse.push([seed, ...seen[0]])
    }
    process.stdout.write(`\n== random pages: ${SEEDS} seeds (${dialogs} with a dialog), ${changed} changed, ${worse.length} worse\n`)
    expect(worse.slice(0, 20)).toEqual([])
  })
})
