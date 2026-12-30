// SRS-10 FR-16.3: built-in skills name only tools that exist. A skill that names a removed tool,
// or a tool that is not shipped yet, sends agents after something they cannot call.
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tools } from '@/assets/tools/index.js'
import { agents } from '@/assets/agents/agents'

const SKILLS_DIR = resolve(__dirname, '../../assets/skills')

// Property values and icon set variants the skills quote; not tools.
const NOT_TOOLS = new Set([
  'auto-height', 'fit-content', 'column-reverse', 'row-reverse', 'row-gap', 'column-gap', 'font-size',
  'space-around', 'space-between', 'space-evenly', 'stroke-color',
  'outline-24', 'solid-16', 'solid-20', 'solid-24',
])

function mdFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) return mdFiles(p)
    return name.endsWith('.md') ? [p] : []
  })
}

describe('built-in skills name only registered tools (SRS-10 FR-16.3)', () => {
  const toolIds = new Set(tools.map((t) => t.id))
  const skillNames = new Set(readdirSync(SKILLS_DIR).filter((n) => statSync(join(SKILLS_DIR, n)).isDirectory()))
  const agentIds = new Set(agents.map((a) => a.id))

  it.each(mdFiles(SKILLS_DIR).map((f) => [f.slice(SKILLS_DIR.length + 1), f]))('%s', (_rel, file) => {
    const text = readFileSync(file, 'utf8')
    const names = [...text.matchAll(/`([a-z][a-z0-9]*(?:-[a-z0-9]+)+)`/g)].map((m) => m[1])
    const unknown = [...new Set(names)].filter((n) => !toolIds.has(n) && !skillNames.has(n) && !agentIds.has(n) && !NOT_TOOLS.has(n))
    expect(unknown).toEqual([])
  })

  it('SRS-23 D-1: no built-in skill names skill-glob, skill-grep or skill-read', () => {
    const textFiles = (dir) => readdirSync(dir).flatMap((name) => {
      const p = join(dir, name)
      if (statSync(p).isDirectory()) return textFiles(p)
      return /\.(md|txt)$/.test(name) ? [p] : []
    })
    const old = textFiles(SKILLS_DIR).filter((f) => /skill-(glob|grep|read)/.test(readFileSync(f, 'utf8')))
    expect(old.map((f) => f.slice(SKILLS_DIR.length + 1))).toEqual([])
  })

  it('design-system-setup no longer says library styles are missing (FR-16.1)', () => {
    const text = readFileSync(join(SKILLS_DIR, 'design-system-setup/SKILL.md'), 'utf8')
    expect(text).not.toMatch(/not for library styles/)
    expect(text).not.toMatch(/\bstring\b.*token/)
  })
})
