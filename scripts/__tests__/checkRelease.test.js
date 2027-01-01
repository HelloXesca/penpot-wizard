// @vitest-environment node
// Part 6.16: the release gate.
// @covers SRS-25 AC-11
import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { releaseProblems, isRelease, changesSince } from '../checkRelease.js'
import { SWITCHES } from '../../src/utils/switches.js'

const switches = { a: true, b: false }
const yes = (main, more = {}) => ({ main, date: '2027-01-02', commit: 'abc', ...more })
const same = () => []

describe('the release gate', () => {
  it('asks for a decision for every switch', () => {
    expect(releaseProblems(switches, { a: { main: null } }, same)).toHaveLength(2)
    expect(releaseProblems(switches, { a: yes('yes'), b: yes('off') }, same)).toHaveLength(1)
  })

  it('fails when the code differs from the decision', () => {
    expect(releaseProblems(switches, { a: yes('off'), b: yes('on') }, same)).toHaveLength(2)
  })

  it('passes when all are decided and the code says the same', () => {
    expect(releaseProblems(switches, { a: yes('on'), b: yes('off') }, same)).toEqual([])
  })

  it('SRS-37 FR-4.2: an answer needs its date and its commit', () => {
    expect(releaseProblems(switches, { a: yes('on', { date: null }), b: yes('off', { commit: null }) }, same)).toHaveLength(2)
  })

  it('SRS-37 FR-4.2: an old answer does not pass', () => {
    const problems = releaseProblems(switches, { a: yes('on'), b: yes('off', { commit: 'gone' }) },
      (commit) => (commit === 'gone' ? null : ['src', 'the fault list']))
    expect(problems).toEqual(['a: ask again, src and the fault list changed since abc', 'b: commit gone is not known here'])
  })

  it('SRS-37 FR-4.2: src and the fault list of SRS-37 §3 count, other files do not', () => {
    const root = mkdtempSync(join(tmpdir(), 'release-gate-'))
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root, stdio: 'pipe' }).toString().trim()
    const put = (file, text) => {
      mkdirSync(dirname(join(root, file)), { recursive: true })
      writeFileSync(join(root, file), text)
    }
    const srs = (fault, other) => `## 2. Scope\n${other}\n## 3. Faults\n| 1 | ${fault} |\n## 4. The switches\n`
    try {
      git('init', '-q')
      put('src/a.js', '1')
      put('.gluecharm/docs/srs/srs-37.md', srs('one', 'x'))
      git('add', '.')
      git('commit', '-qm', 'asked')
      const changed = changesSince(root)
      const sha = git('rev-parse', 'HEAD')
      put('release-decisions.json', '{}')
      put('.gluecharm/docs/srs/srs-37.md', srs('one', 'y'))
      expect(changed(sha)).toEqual([])
      put('.gluecharm/docs/srs/srs-37.md', srs('two', 'y'))
      expect(changed(sha)).toEqual(['the fault list'])
      put('src/new.js', '2')
      expect(changed(sha)).toEqual(['src', 'the fault list'])
      expect(changed('0000000')).toBeNull()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('runs inside test:all only for a release', () => {
    expect(isRelease('develop')).toBe(false)
    expect(isRelease('feat/x', { RELEASE: '1' })).toBe(true)
    expect(isRelease('main')).toBe(true)
    expect(isRelease('release/1.0')).toBe(true)
  })

  it('release-decisions.json has a line for every switch and no other', () => {
    const decisions = JSON.parse(readFileSync('release-decisions.json', 'utf8'))
    expect(Object.keys(decisions)).toEqual(Object.keys(SWITCHES))
  })
})
