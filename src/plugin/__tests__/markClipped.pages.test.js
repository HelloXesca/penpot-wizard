// SRS-41 AC-3, AC-4: the saved pages of SRS-34.
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { analyzeLayout, clippedMarks, painted } from '../layoutCheck.js'

const DIR = path.join(path.dirname(new URL(import.meta.url).pathname), '../../utils/__tests__/fixScreens')
const find = (json) => (json?.tree ? json : find(json?.payload ?? json?.result))
const pages = fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).sort()
  .map((f) => [f.replace('.json', ''), find(JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))).tree])

describe('SRS-41 AC-4: what the fixes by code read does not change', () => {
  it.each(pages)('SRS-41 FR-3.5: analyzeLayout on %s', (name, tree) => {
    expect(JSON.stringify(analyzeLayout(tree, { maxIssues: 40 }))).toMatchSnapshot()
  })
})

// one rule for "painted", for the saved lint nodes too
const paints = (list, kind) => (list || []).map((p) => ({ [`${kind}Color`]: p.color, [`${kind}Opacity`]: p.opacity, [`${kind}Image`]: p.kind === 'image' || undefined, [`${kind}ColorGradient`]: p.kind?.includes('gradient') || undefined }))
const layout = (n) => ({
  ...n,
  painted: n.type === 'text' || n.type === 'image' || (n.type !== 'group' && painted(paints(n.fills, 'fill'), paints(n.strokes, 'stroke'))),
  path: ['path', 'bool', 'boolean'].includes(n.type),
  children: (n.children || []).map(layout),
})

describe('SRS-41 AC-3: the saved pages', () => {
  it('SRS-41 FR-2.7: two cut-off buttons, the same one on a page and on its rebuilt copy', () => {
    const issues = pages.flatMap(([name, tree]) => clippedMarks(layout(tree)).map((i) => `${name}|${i.shape.name}|${i.by.name}|${i.side}|${i.missing}|${i.visible}`))
    expect(issues).toEqual(['dashboard-rebuilt|group1|board3|top|16|0.65', 'real-dashboard|group1|board3|top|16|0.65'])
  })
})
