// SRS-17 AC-8: SRS-15's clean designs give no Q warning (NFR-5), and the Q rules cost at most 15 ms on 2,000 shapes (NFR-2).
import { afterAll, describe, expect, it } from 'vitest'
import { DEFAULT_RULE_IDS, lintDesign } from '../beautyLint'
import { board, button, page, rect, rng, solid, text } from './beautyFixtures'
import { bare, card, cleanDesign } from './beautyP4Fixtures'
import { Q_RULES, qLint } from './srs17Fixtures'

const SEED = 0x5e15 + 18
const CASES = 300
let hints = 0
afterAll(() => {
  // eslint-disable-next-line no-console
  console.log(`SRS-17 clean designs: seed 0x${SEED.toString(16)}, ${CASES} cases, ${hints} with a Q hint`)
})

describe('SRS-17 AC-8 clean designs', () => {
  it('SRS-17 AC-8 SRS-17 NFR-5: SRS-15\'s clean designs give no Q warning', () => {
    const r = rng(SEED)
    for (let i = 0; i < CASES; i += 1) {
      const res = qLint(cleanDesign(r), Q_RULES)
      if (res.findings.length) hints += 1
      expect(res.findings.filter((f) => f.level === 'warning').map((f) => f.message)).toEqual([])
    }
  })

  it('SRS-17 AC-8 SRS-17 NFR-5: the quiet fixtures of the SRS-15 rule tests give no Q warning', () => {
    const warnings = (tree) => qLint(tree).findings.filter((f) => f.level === 'warning').map((f) => f.message)
    // B-1: a centred button
    expect(warnings(page([button('btn')]))).toEqual([])
    // B-3: an even row
    expect(warnings(page([board('S', 0, 0, 3000, 3000, [20, 136, 252, 368].map((x, i) => rect(`c${i}`, x, 50, 100, 60)))]))).toEqual([])
    // B-6: a pricing row of three cards, 30 px apart
    const cards = [0, 1, 2].map((i) => card(`p${i}`, 40 + i * 150, 40, { w: 120 }))
    expect(warnings(page([bare('S', 0, 0, 1200, 600, cards, { name: 'Pricing' })]))).toEqual([])
    // B-11: equal repeats
    const rep = [0, 1, 2].map((i) => bare(`r${i}`, 40 + i * 240, 40, 200, 100, [text(`r${i}a`, 40 + i * 240 + 16, 56, 100, 20, { growType: 'fixed' }), text(`r${i}b`, 40 + i * 240 + 16, 90, 100, 20, { growType: 'fixed' })]))
    expect(warnings(page([bare('S', 0, 0, 1200, 600, rep)]))).toEqual([])
  })
})

function bigDesign() {
  const screens = []
  for (let s = 0; s < 10; s += 1) {
    const x0 = s * 420
    const cards = []
    for (let c = 0; c < 10; c += 1) {
      const y = 16 + c * 224
      const id = `s${s}c${c}`
      const kids = [rect(`${id}a`, x0 + 32, y + 16, 48, 48), board(`${id}p`, x0 + 96, y + 16, 80, 28, [text(`${id}pt`, x0 + 106, y + 20, 60, 20)], { name: 'Tag', fills: [solid('#e8f0fe')] })]
      for (let k = 0; k < 16; k += 1) kids.push(text(`${id}t${k}`, x0 + 32 + (k % 2) * 160, y + 76 + Math.floor(k / 2) * 17, 150, 14, { fontSize: 12 }))
      cards.push(board(id, x0 + 16, y, 358, 200, kids, { name: `Card ${c}`, fills: [solid('#f7f8fa')] }))
    }
    screens.push(board(`s${s}`, x0, 0, 390, 2400, cards, { name: `Screen ${s}` }))
  }
  return page(screens)
}

// The Q rules are timed alone (all of them minus a run with no rule): they share no cache with the B rules, and
// subtracting two runs of about 20 ms each failed under parallel load.
function qCost(tree) {
  const time = (rules) => {
    const t0 = performance.now()
    lintDesign(tree, { rules })
    return performance.now() - t0
  }
  for (let i = 0; i < 3; i += 1) { time(Q_RULES); time([]) }
  const best = (rules) => Math.min(...Array.from({ length: 9 }, () => time(rules)))
  const bare = best([])
  const withQ = best(Q_RULES)
  return { cost: withQ - bare, withQ, bare }
}

describe('SRS-17 AC-8 speed', () => {
  it('SRS-17 AC-8 SRS-17 NFR-2: the Q rules add at most 15 ms to a lint of 2,000 shapes', () => {
    const tree = bigDesign()
    const first = lintDesign(tree, { rules: DEFAULT_RULE_IDS })
    expect(first.checked).toBeGreaterThanOrEqual(2000)
    expect(first.truncated).toBe(false)
    const { cost } = qCost(tree)
    // eslint-disable-next-line no-console
    console.log(`SRS-17 NFR-2: ${first.checked} shapes, the Q rules take ${cost.toFixed(1)} ms`)
    expect(cost).toBeLessThanOrEqual(15)
  })
})

describe('SRS-17 AC-8 speed on one wide unit', () => {
  it('SRS-17 AC-8 SRS-17 NFR-2: the Q rules add at most 15 ms to a board with 2,000 children', () => {
    const kids = Array.from({ length: 2000 }, (_, i) => rect(`k${i}`, 16 + (i % 20) * 18, 16 + Math.floor(i / 20) * 18, 14, 14))
    const tree = page([board('S', 0, 0, 400, 2000, kids, { name: 'Big' })])
    const { cost } = qCost(tree)
    // eslint-disable-next-line no-console
    console.log(`SRS-17 NFR-2: 2,000 children, the Q rules take ${cost.toFixed(1)} ms`)
    expect(cost).toBeLessThanOrEqual(15)
  })
})

describe('SRS-17 AC-8 caps', () => {
  it('SRS-17 AC-8 SRS-17 NFR-2: Q-5 and Q-4 are capped on wide parents', () => {
    const kids = Array.from({ length: 2000 }, (_, i) => rect(`k${i}`, 16 + (i % 40) * 14, 16 + Math.floor(i / 40) * 14, 10, 10))
    const tree = page([board('S', 0, 0, 800, 2000, kids, { name: 'Big' })])
    expect(lintDesign(tree, { rules: ['Q-4', 'Q-5'] }).findings).toEqual([])
  })

  it('SRS-17 AC-8 SRS-17 NFR-2: Q-6 is capped at 300 texts', () => {
    const kids = Array.from({ length: 2000 }, (_, i) => text(`f${i}`, 16, 20 + i * 4, 100, 20))
    const tree = page([board('S', 0, 0, 400, 9000, kids, { name: 'Home' })])
    const r = lintDesign(tree, { rules: ['Q-6'] })
    expect(r.findings).toHaveLength(300)
    expect(r.dropped).toBeGreaterThan(0)
    const ok = new Set(Array.from({ length: 300 }, (_, i) => `f${i}`))
    for (const f of r.findings) for (const sh of f.shapes) expect(ok.has(sh.id), sh.id).toBe(true)
  })
})
