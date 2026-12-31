// @vitest-environment node
// SRS-34 FR-7.6: the check of the start files, on small made-up builds.
import { describe, it, expect, afterAll } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkStartBundle, MARKERS } from '../checkStartBundle.js'

const made = []
afterAll(() => { for (const dir of made) rmSync(dir, { recursive: true, force: true }) })

const HTML = `<script type="module" crossorigin src="/assets/index.js"></script>
<link rel="modulepreload" crossorigin href="/assets/pre.js">`
const GOOD = {
  'index.js': 'import "./static.js";export * from "./again.js";const id="penpot-user-guide-rag";import("./rag.js")',
  'pre.js': 'export const a=1',
  'static.js': 'export const b=1',
  'again.js': 'export const c=1',
  'rag.js': `export const m="${MARKERS[0]}"`,
}

function build(changes = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'pw-start-'))
  made.push(dir)
  mkdirSync(join(dir, 'assets'))
  writeFileSync(join(dir, 'index.html'), HTML)
  for (const [name, text] of Object.entries({ ...GOOD, ...changes })) writeFileSync(join(dir, 'assets', name), text)
  return dir
}

describe('SRS-34 AC-12: the start bundle check', () => {
  it('SRS-34 AC-12: passes when the knowledge base code is behind a dynamic import', () => {
    const { problems, files } = checkStartBundle(build())
    expect(problems).toEqual([])
    expect(files.sort()).toEqual(['assets/again.js', 'assets/index.js', 'assets/pre.js', 'assets/static.js'])
  })

  for (const [where, file, source] of [
    ['a static import', 'static.js', `export const m="${MARKERS[2]}"`],
    ['an export from', 'again.js', `export const m="${MARKERS[1]}"`],
    ['a preload link', 'pre.js', `export const m="${MARKERS[0]}"`],
  ]) {
    it(`SRS-34 AC-12: finds a marker reached by ${where}`, () => {
      expect(checkStartBundle(build({ [file]: source })).problems).toEqual([expect.stringContaining(`assets/${file}`)])
    })
  }

  it('SRS-34 AC-12: cannot pass on an empty or changed build', () => {
    expect(checkStartBundle(build({ 'rag.js': '' })).problems).toEqual([expect.stringContaining('no later file')])
    expect(checkStartBundle(build({ 'index.js': 'import("./rag.js")' })).problems).toEqual([expect.stringContaining('no start file')])
  })
})
