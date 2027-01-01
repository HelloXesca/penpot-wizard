// @vitest-environment node
// SRS-20 AC-15 FR-13.3: scripts/exportGuardrailRules.js parses its arguments, adds the commit outside the hash,
// writes the file and runs end to end.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { parseArgs, serialize, writeExport, gitCommit } from '../exportGuardrailRules.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const PINNED_VERSION = '1.1h8xclh'

describe('SRS-20 AC-15 FR-13.3 exportGuardrailRules', () => {
  it('SRS-20 AC-15 parseArgs: default path, explicit path, flags, errors', () => {
    expect(parseArgs([]).out.endsWith('guardrail-rules.json')).toBe(true)
    expect(parseArgs(['/x/y.json']).out).toBe('/x/y.json')
    expect(parseArgs(['--stdout']).stdout).toBe(true)
    expect(parseArgs(['--help']).help).toBe(true)
    expect(() => parseArgs(['--nope'])).toThrow(/unknown argument/)
    expect(() => parseArgs(['a.json', 'b.json'])).toThrow(/one output path/)
  })

  it('SRS-20 AC-15 serialize puts version first, then plugin.commit, then the content', () => {
    const text = serialize({ version: '1.abc', rules: [], levels: ['issue'] }, 'deadbeef')
    expect(text.endsWith('\n')).toBe(true)
    const json = JSON.parse(text)
    expect(Object.keys(json)).toEqual(['version', 'plugin', 'rules', 'levels'])
    expect(json.plugin).toEqual({ commit: 'deadbeef' })
    expect(text).toContain('\n  "version"')
  })

  it('SRS-20 AC-15 gitCommit is a hash or unknown', () => {
    expect(gitCommit(ROOT)).toMatch(/^([0-9a-f]{40}(-dirty)?|unknown)$/)
    expect(gitCommit(tmpdir())).toMatch(/^([0-9a-f]{40}(-dirty)?|unknown)$/)
  })

  it('SRS-20 AC-15 writeExport writes the text to the path', () => {
    const dir = mkdtempSync(join(tmpdir(), 'guardrail-export-'))
    try {
      const out = join(dir, 'rules.json')
      expect(writeExport({ out, text: '{"a":1}\n' })).toBe(out)
      expect(readFileSync(out, 'utf8')).toBe('{"a":1}\n')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('SRS-20 AC-15 --stdout prints the export with the pinned version', () => {
    const text = execFileSync('node', ['scripts/exportGuardrailRules.js', '--stdout'], { encoding: 'utf8', cwd: ROOT })
    const json = JSON.parse(text)
    expect(json.version).toBe(PINNED_VERSION)
    expect(json.plugin.commit).toMatch(/^([0-9a-f]{40}(-dirty)?|unknown)$/)
    expect(json.rules).toHaveLength(55)
    // whatever the switch says, the export is that of relocation off
    expect(text).not.toContain('Plan the move puts it in the home.')
  }, 30000)
})
