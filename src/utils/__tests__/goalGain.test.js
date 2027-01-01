// SRS-34 FR-10.3: what edits by goal take, and that no picked edit does harm. Three sources: the 28 texts of a saved
// test page (goalTrees/plants.json), the whole screens of fixScreens/ and random screens. The kept counts may only rise.
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { DEFAULT_RULE_IDS } from '../../plugin/beautyLint'
import { applyWrites, indexTree, scoreOf } from '../fixCopy'
import { damageOf, filled, harmful } from '../fixGuard'
import { designValues, pickEdit, wentRightWay } from '../goalEdits'
import { screen as deskScreen } from './randomDesk'
import { screen as drawScreen } from './randomScreens'

// what is kept today
const KEPT = { saved: 13, grown: 13 }
const SCREENS = {
  cards: 2, legend: 4, 'real-cards': 2, 'dashboard-rebuilt': 45, 'panels-a': 10, 'panels-b': 12, 'real-agent-hotel': 118, 'real-agent-stay': 84,
  'real-agent-zine': 99, 'real-dashboard': 45, 'real-panels': 8, 'real-s7-1': 6, 'real-s7-3': 11, 'real-s7-6': 3, 'real-s7-8': 12, 'real-s7-9': 14,
}
const RANDOM = 127
const SEVERAL = 296
const DIR = path.dirname(new URL(import.meta.url).pathname)
const say = (text) => process.stdout.write(`${text}\n`)
const find = (json) => (json?.tree ? json : find(json?.payload ?? json?.result))
const load = (file) => find(JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8')))
const optionsOf = (page) => ({
  rules: DEFAULT_RULE_IDS, pageBackground: page.pageBackground ?? '#eeeeee', libraryColours: page.libraryColours ?? [], layoutStale: false,
})
// no time limit: the result must not depend on the machine's load
const pick = (tree, lintOptions, request) => pickEdit(tree, request, { lintOptions, budgetMs: Infinity, now: () => 0 })
const textsOf = (tree) => [...indexTree(tree).values()].filter((h) => h.node.type === 'text' && !h.node.hidden).map((h) => h.node.id)
const linedUp = (tree) => [...indexTree(tree).values()]
  .filter(({ node, parent }) => parent?.children.some((c) => c !== node && !c.hidden && c.type === node.type && c.width === node.width && c.height === node.height))
  .map((h) => h.node.id)

/** What the picked edit does that it may not: damage of any kind, or a new layout error or warning. */
function harmOf(tree, lintOptions, got, before = scoreOf(tree, { lintOptions }).score) {
  const after = applyWrites(tree, got.writes)
  const damage = harmful(damageOf(tree, after, { targets: new Set(got.writes.map((w) => w.id)), asked: filled(got.writes), pageBackground: lintOptions.pageBackground, meant: got.edit.meant }), got.edit)
  const score = scoreOf(after, { lintOptions }).score
  return [...damage.map((d) => d.kind), ...(score[0] > before[0] || score[1] > before[1] ? ['score'] : [])]
}

/** "Bigger, clearly" on every text. `grow`: every box grows with its text, as the spike measured it too. */
function plants(grow) {
  const page = load('goalTrees/plants.json')
  if (grow) {
    for (const { node } of indexTree(page.tree).values()) {
      if (node.type !== 'text') continue
      node.growType = 'auto-height'
      node.height = Math.round(node.textBounds.height / (node.fontSize * node.lineHeight)) * Math.ceil(node.fontSize * node.lineHeight)
    }
  }
  const lintOptions = optionsOf(page)
  const out = { texts: 0, kept: 0, small: 0, harmed: 0, refused: {} }
  for (const id of textsOf(page.tree)) {
    out.texts += 1
    const got = pick(page.tree, lintOptions, { shapeIds: [id], goal: 'bigger', amount: 'clearly' })
    if (got.status !== 'ok') {
      for (const kind of Object.keys(got.refusedBy ?? {})) out.refused[kind] = (out.refused[kind] ?? 0) + 1
      continue
    }
    out.kept += 1
    if (got.edit.value / got.edit.old < 1.25) out.small += 1
    if (harmOf(page.tree, lintOptions, got).length) out.harmed += 1
  }
  return out
}

const requests = (tree) => [
  ...textsOf(tree).flatMap((id) => ['bigger', 'smaller'].flatMap((goal) => ['a-little', 'clearly', 'a-lot']
    .map((amount) => ({ shapeIds: [id], goal, amount })))),
  ...linedUp(tree).map((id) => ({ shapeIds: [id], goal: 'line-up', line: 'left' })),
]

/** Kept counts and harm over a list of requests on one screen. */
function judgeAll(page, list) {
  const lintOptions = optionsOf(page)
  const before = scoreOf(page.tree, { lintOptions }).score
  let kept = 0
  const harm = []
  for (const request of list) {
    const got = pick(page.tree, lintOptions, request)
    if (got.status !== 'ok') continue
    kept += 1
    const found = harmOf(page.tree, lintOptions, got, before)
    if (found.length) harm.push([request.goal, request.amount, request.shapeIds[0], ...new Set(found)])
  }
  return { kept, harm }
}

/** The texts of one parent, and those of them that are equal: two or more, asked for together. */
function groupsOf(tree) {
  const out = []
  for (const { node } of indexTree(tree).values()) {
    const texts = (node.children ?? []).filter((c) => c.type === 'text' && !c.hidden)
    const equal = Object.values(Object.groupBy(texts, (t) => `${t.fontSize} ${t.width} ${t.height}`))
    for (const group of equal) if (group.length > 1) out.push({ ids: group.map((t) => t.id), equal: true })
    if (texts.length > 1 && equal.length > 1) out.push({ ids: texts.map((t) => t.id), equal: false })
  }
  return out
}

/** True when some one size of the design, given to all of them, is an edit the check after writing keeps. */
function oneSizeKept(page, ids, goal) {
  const { tree } = page
  const lintOptions = optionsOf(page)
  const old = indexTree(tree).get(ids[0]).node.fontSize
  const before = scoreOf(tree, { lintOptions }).score
  return designValues(tree, { typographySizes: tree.typographySizes }).textSizes
    .filter((v) => (goal === 'bigger' ? v / old > 1.02 && v / old <= 4 : v / old < 0.98 && v / old >= 0.25))
    .some((v) => {
      const writes = ids.map((id) => ({ id, fs: v }))
      const edit = { kind: 'fs', measures: ids.map((id) => (after) => indexTree(after).get(id).node.fontSize) }
      return wentRightWay(edit, goal, tree, applyWrites(tree, writes)) && !harmOf(tree, lintOptions, { writes, edit }, before).length
    })
}

describe('SRS-34 AC-21 AC-23 what edits by goal take', () => {
  it('SRS-34 AC-21: the 28 texts, as saved and with boxes that grow', () => {
    const saved = plants(false)
    const grown = plants(true)
    say(`== plants saved ${JSON.stringify(saved)}\n== plants growing ${JSON.stringify(grown)}`)
    expect([saved.texts, saved.kept, saved.harmed]).toEqual([28, KEPT.saved, 0])
    expect([grown.kept, grown.harmed]).toEqual([KEPT.grown, 0])
  })

  it('SRS-34 FR-10.3: no picked edit harms a whole screen', { timeout: 600000 }, () => {
    const counts = {}
    const harm = []
    for (const file of fs.readdirSync(path.join(DIR, 'fixScreens')).filter((f) => f.endsWith('.json')).sort()) {
      const page = load(`fixScreens/${file}`)
      const got = judgeAll(page, requests(page.tree))
      counts[file.replace('.json', '')] = got.kept
      harm.push(...got.harm.map((h) => [file, ...h]))
    }
    say(`== whole screens ${JSON.stringify(counts)}`)
    expect(harm).toEqual([])
    for (const [name, least] of Object.entries(SCREENS)) expect(counts[name], name).toBeGreaterThanOrEqual(least)
  })

  it('SRS-34 FR-10.1: several texts at once: what the check keeps is not refused, and nothing taken does harm', { timeout: 600000 }, () => {
    let [asked, kept, changed] = [0, 0, 0]
    const harm = []
    const lost = []
    for (const file of ['goalTrees/plants.json', ...fs.readdirSync(path.join(DIR, 'fixScreens')).map((f) => `fixScreens/${f}`)]) {
      const page = load(file)
      const lintOptions = optionsOf(page)
      for (const { ids, equal } of groupsOf(page.tree)) {
        for (const goal of ['bigger', 'smaller']) {
          const got = pick(page.tree, lintOptions, { shapeIds: ids, goal, amount: 'clearly' })
          asked += 1
          if (got.status === 'ok') {
            kept += 1
            changed += got.writes.length
            const found = harmOf(page.tree, lintOptions, got)
            if (found.length) harm.push([file, goal, ids[0], ...found])
          }
          if (equal && oneSizeKept(page, ids, goal) && (got.status !== 'ok' || got.skipped?.length)) lost.push([file, goal, ...ids])
        }
      }
    }
    say(`== several texts: ${kept} of ${asked} requests taken, ${changed} writes`)
    expect(harm).toEqual([])
    expect(lost).toEqual([])
    // texts that fit only after another is changed are tried again, so this may only rise
    expect(changed).toBeGreaterThanOrEqual(SEVERAL)
  })

  it('SRS-34 FR-10.3: more and less space: the only damage a taken edit may do is the gap between the shapes it spaced', { timeout: 600000 }, () => {
    let [asked, kept, gaps] = [0, 0, 0]
    const other = []
    const judge = (name, page, ids) => {
      const lintOptions = optionsOf(page)
      const idx = indexTree(page.tree)
      for (const goal of ['more-space', 'less-space']) {
        for (const amount of ['a-little', 'clearly', 'a-lot']) {
          const got = pick(page.tree, lintOptions, { shapeIds: ids, goal, amount })
          asked += 1
          if (got.status !== 'ok') continue
          kept += 1
          const after = applyWrites(page.tree, got.writes)
          // not by `harmful`: the damage as it is, against the parents of the shapes themselves
          const spacedIn = new Set(got.writes.flatMap((w) => (w.gap ? [w.id] : w.x !== undefined || w.y !== undefined ? [idx.get(w.id).parent.id] : [])))
          for (const d of damageOf(page.tree, after, { targets: new Set(got.writes.map((w) => w.id)), asked: filled(got.writes), pageBackground: page.pageBackground, meant: got.edit.meant })) {
            const between = d.kind === 'apart' && d.side.startsWith('gap ') &&
              idx.get(d.id).parent === idx.get(d.side.slice(4)).parent && spacedIn.has(idx.get(d.id).parent.id)
            if (between) gaps += 1
            else other.push([name, goal, amount, ids[0], d.kind, d.id, d.side])
          }
        }
      }
    }
    const containers = (tree) => [...indexTree(tree).values()].filter(({ node, parent }) => parent && !node.hidden && (node.children?.length ?? 0) > 1).map((h) => h.node.id)
    for (const file of fs.readdirSync(path.join(DIR, 'fixScreens')).filter((f) => f.endsWith('.json'))) {
      const page = load(`fixScreens/${file}`)
      for (const id of containers(page.tree)) judge(file, page, [id])
    }
    for (let seed = 1; seed <= 200; seed += 1) {
      for (const [name, drawn] of [['screen', drawScreen(seed)], ['desk', deskScreen(seed, 1)]]) {
        const list = containers(drawn.tree)
        if (list.length) judge(`${name} ${seed}`, { tree: drawn.tree }, [list[seed % list.length]])
        if (list.length > 1) judge(`${name} ${seed}`, { tree: drawn.tree }, [list[seed % list.length], list[(seed + 1) % list.length]])
      }
    }
    say(`== spacing: ${kept} of ${asked} requests taken, ${gaps} gaps of the spaced shapes`)
    expect(other.slice(0, 20)).toEqual([])
  })

  // one text and one shape per screen: every request on 400 screens would take many minutes
  it('SRS-34 FR-10.3: no picked edit harms a random screen', { timeout: 600000 }, () => {
    let kept = 0
    const harm = []
    for (let seed = 1; seed <= 200; seed += 1) {
      for (const [name, drawn] of [['screen', drawScreen(seed)], ['desk', deskScreen(seed, 1)]]) {
        const texts = textsOf(drawn.tree)
        const shapes = linedUp(drawn.tree)
        const list = [
          ...(texts.length ? ['bigger', 'smaller'].map((goal) => ({ shapeIds: [texts[seed % texts.length]], goal, amount: 'clearly' })) : []),
          ...(shapes.length ? [{ shapeIds: [shapes[seed % shapes.length]], goal: 'line-up', line: 'left' }] : []),
        ]
        const got = judgeAll({ tree: drawn.tree }, list)
        kept += got.kept
        harm.push(...got.harm.map((h) => [name, seed, ...h]))
      }
    }
    say(`== random screens kept ${kept}`)
    expect(harm.slice(0, 20)).toEqual([])
    expect(kept).toBeGreaterThanOrEqual(RANDOM)
  })
})
