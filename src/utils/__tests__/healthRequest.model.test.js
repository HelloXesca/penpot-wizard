// SRS-25 AC-1, FR-6.5: specs/lean/srs26/Srs26/Request.lean (ordered, askable, request) and its theorems, followed on
// the real fixRequest. Bounds: 1,000 seeded lists of up to 45 findings of the four kinds. A passing bounded check is
// evidence, not proof; the proofs are the Lean file's.
import { describe, it, expect } from 'vitest'
import { fixRequest, FIX_REQUEST_MAX } from '../beautySuggestions'
import { rng } from '@/plugin/__tests__/beautyFixtures'

const RULE = { page: 'B-4', reuse: 'R-1', health: 'H-4', misplaced: 'H-1' }
const KINDS = Object.keys(RULE)

const finding = (kind, key) => ({
  key: `k${key}`, kind, rule: RULE[kind], level: 'warning', message: `m${key}`, shapes: [],
  ...(kind === 'health' || kind === 'misplaced'
    ? { subject: { assetType: 'component', id: `c${key}`, libraryName: 'this file', name: `N${key}`, path: '' } }
    : { owner: { path: ['P'] } }),
})

// the model, as the Lean file writes it
const of = (fs, k) => fs.filter((f) => f.kind === k)
const ordered = (fs) => [...of(fs, 'page'), ...of(fs, 'reuse'), ...of(fs, 'health'), ...of(fs, 'misplaced')]
const askable = (fs) => ordered(fs).filter((f) => f.kind !== 'misplaced')
const request = (fs) => askable(fs).slice(0, FIX_REQUEST_MAX)

/** The names of the theorems that `ask` breaks on a list. */
function broken(ask, fs) {
  const { list, total, label } = ask(fs)
  const pages = of(fs, 'page')
  const theorems = {
    never_misplaced: list.every((f) => f.kind !== 'misplaced'),
    from_list: list.every((f) => fs.includes(f)),
    at_most_max: list.length <= FIX_REQUEST_MAX,
    page_first: pages.slice(0, FIX_REQUEST_MAX).every((f, i) => list[i] === f),
    never_pushed_out: pages.length > FIX_REQUEST_MAX || pages.every((f) => list.includes(f)),
    count_exact: list.length === Math.min(FIX_REQUEST_MAX, askable(fs).length) && total === askable(fs).length,
    no_button_iff: (label === '') === fs.every((f) => f.kind === 'misplaced'),
    request: list.map((f) => f.key).join() === request(fs).map((f) => f.key).join(),
  }
  return Object.keys(theorems).filter((name) => !theorems[name])
}

function lists(n) {
  return Array.from({ length: n }, (_, seed) => {
    const random = rng(seed + 1)
    // some seeds lean to one kind, so that the limit and the empty request occur
    const only = random() < 0.2 ? KINDS[Math.floor(random() * 4)] : null
    return Array.from({ length: Math.floor(random() * 46) }, (_, i) => finding(only ?? KINDS[Math.floor(random() * 4)], i))
  })
}

describe('SRS-25 AC-1 the request against its model (Request.lean)', () => {
  it('AC-1: every theorem holds for the real fixRequest', () => {
    const found = new Set(lists(1000).flatMap((fs) => broken(fixRequest, fs)))
    expect([...found]).toEqual([])
  })

  it('AC-1: the two examples of the file', () => {
    const many = Array.from({ length: 30 }, (_, i) => finding('reuse', i))
    const low = finding('page', 100)
    expect(fixRequest([...many, low]).list).toContain(low)
    expect(fixRequest([finding('misplaced', 200)])).toMatchObject({ list: [], label: '' })
  })

  it('AC-1: without the H-1 filter never_misplaced fails', () => {
    const unfiltered = (fs) => {
      const list = ordered(fs).slice(0, FIX_REQUEST_MAX)
      return { list, total: fs.length, label: list.length ? 'ask' : '' }
    }
    expect(new Set(lists(1000).flatMap((fs) => broken(unfiltered, fs)))).toContain('never_misplaced')
  })
})
