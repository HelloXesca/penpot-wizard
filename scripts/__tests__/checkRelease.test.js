// @vitest-environment node
// Part 6.16: the release gate.
// @covers SRS-25 AC-11
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { releaseProblems, isRelease } from '../checkRelease.js'
import { SWITCHES } from '../../src/utils/switches.js'

const switches = { a: true, b: false }

describe('the release gate', () => {
  it('asks for a decision for every switch', () => {
    expect(releaseProblems(switches, { a: { main: null } })).toHaveLength(2)
    expect(releaseProblems(switches, { a: { main: 'yes' }, b: { main: 'off' } })).toHaveLength(1)
  })

  it('fails when the code differs from the decision', () => {
    expect(releaseProblems(switches, { a: { main: 'off' }, b: { main: 'on' } })).toHaveLength(2)
  })

  it('passes when all are decided and the code says the same', () => {
    expect(releaseProblems(switches, { a: { main: 'on' }, b: { main: 'off' } })).toEqual([])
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
