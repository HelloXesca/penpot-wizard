// SRS-25 FR-5.11, FR-1.2 rule 1, FR-1.7: the model specs/lean/srs26/Srs26/WaysOut.lean followed on the real code, on
// seeded files. The model has one home; with several home boards the page of a unit's target stands for it.
import { describe, it, expect } from 'vitest'
import { decideHome, placeKind, storedOf, strayTarget } from '../dsHome.js'
import { buildPlan, cantMove, waysOut } from '../dsMove.js'

const FILES = 1000

const random = (seed) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), a | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// the model
const here = (pageId, units) => units.filter((u) => u.top.pageId === pageId).length
const left = (pageId, units) => units.filter((u) => u.top.pageId !== pageId).length

/** 1 to 6 pages with and without a COMPONENTS board, 0 to 30 units, a saved choice or none. */
function file(seed) {
  const next = random(seed)
  const int = (n) => Math.floor(next() * n)
  const pages = Array.from({ length: 1 + int(6) }, (_, i) => {
    const boards = [{ id: `s${i}`, name: 'Checkout' }]
    if (next() < 0.5) boards.unshift({ id: `k${i}`, name: next() < 0.8 ? 'COMPONENTS' : ' Components ' })
    return { id: `p${i}`, name: i === 0 && next() < 0.5 ? 'Design system' : `Page ${i}`, boards }
  })
  const tops = pages.flatMap((p) => [
    ...p.boards.map((b) => ({ id: b.id, name: b.name, type: 'board', pageId: p.id, units: 0, other: 1, cut: false })),
    { id: p.id, name: p.name, type: 'page', pageId: p.id, units: 0, other: 1, cut: false },
  ])
  // some files keep their components on component boards, which is a structure of their own (FR-1.2 rule 2)
  const structured = next() < 0.3
  const kits = tops.filter((t) => t.type === 'board' && /^components$/i.test(t.name.trim()))
  const units = Array.from({ length: int(31) }, (_, i) => {
    const page = pages[int(pages.length)]
    const own = tops.filter((t) => t.pageId === page.id)
    const top = structured && kits.length && next() < 0.93 ? kits[int(kits.length)] : own[int(own.length)]
    return { id: `u${i}`, componentIds: [`c${i}`], family: `F${int(3)}`, top }
  })
  const page = pages[int(pages.length)]
  const stored = !structured && next() < 0.6
    ? storedOf({ pageId: page.id, boardId: next() < 0.5 && page.boards.length > 1 ? page.boards[0].id : null })
    : ''
  return { pages, tops, units, stored }
}

const stateOf = (u) => ({
  id: u.id, name: u.id, path: u.family, componentIds: u.componentIds, pageId: u.top.pageId,
  top: u.top.type === 'page' ? null : u.top.id, topName: u.top.type === 'page' ? null : u.top.name, kind: 'plain', variants: 0, why: null,
})

const homeOf = (f, stored) => decideHome({ stored, pages: f.pages, units: f.units, tops: f.tops })
const planOf = (f, home, extra = {}) => buildPlan({ id: 'x', home, units: f.units, states: f.units.map(stateOf), pages: f.pages, ...extra })

/** The first theorem of the model that the code breaks on this file, or null. */
function broken(f, { plan = planOf, ways = waysOut, reached = new Set() } = {}) {
  const was = JSON.stringify(f)
  const home = homeOf(f, f.stored)
  const p = plan(f, home)
  const moves = new Set(p.units.map((u) => u.id))
  const cant = new Set(cantMove(p).map((u) => u.id))
  for (const u of f.units) {
    const stray = placeKind(u, home) !== null
    const away = stray && strayTarget(u, home, f.units).pageId !== u.top.pageId
    const second = stray && !away && placeKind(u, home) === 'W-2'
    if (cant.has(u.id) !== away || moves.has(u.id) !== (stray && !away && !second)) return 'split'
    if (away) reached.add('can not move')
    if (home.places.length > 1 && stray) reached.add('several home boards')
  }
  const found = cant.size ? ways({ units: f.units, home, pages: f.pages }) : []
  for (const way of found) {
    reached.add(way.way === 'board' && !way.boardId ? 'board to be made' : `way ${way.way}`)
    if (way.here !== here(way.pageId, f.units) || way.left !== left(way.pageId, f.units) || way.here + way.left !== f.units.length) return 'left_counts'
    if (way.way === 'page') {
      if (f.pages.some((q) => way.left > left(q.id, f.units))) return 'most_units_least_left'
      const after = homeOf(f, storedOf({ pageId: way.pageId, boardId: null }))
      if (f.units.some((u) => u.top.pageId === way.pageId && placeKind(u, after) !== null)) return 'page_home_none_left_there'
    } else {
      const after = way.boardId ? homeOf(f, storedOf({ pageId: way.pageId, boardId: way.boardId })) : home
      const next = plan(f, after, way.boardId ? {} : { homeAs: { pageId: way.pageId, create: 'COMPONENTS' } })
      const stuck = new Set(cantMove(next).map((u) => u.id))
      const listed = new Set(next.units.map((u) => u.id))
      const onPage = f.units.filter((u) => u.top.pageId === way.pageId && (!way.boardId || placeKind(u, after) !== null))
      // a second COMPONENTS board of the page is left alone with its own reason
      if (onPage.some((u) => stuck.has(u.id) || (!listed.has(u.id) && !/^components$/i.test(u.top.name.trim())))) return 'board_home_all_movable_there'
    }
  }
  return JSON.stringify(f) === was ? null : 'choice_moves_nothing'
}

/** The first of the seeded files that breaks something. */
function first(options) {
  for (let seed = 1; seed <= FILES; seed += 1) {
    const bad = broken(file(seed), options)
    if (bad) return bad
  }
  return null
}

describe('SRS-25 the model of the ways out, on the real code', () => {
  it('AC-14 (FR-5.11): the theorems hold on 1,000 seeded files, and the files are not empty', () => {
    const reached = new Set()
    expect(first({ reached })).toBeNull()
    expect([...reached].sort()).toEqual(['board to be made', 'can not move', 'several home boards', 'way board', 'way page'])
  })

  it('AC-14: a way to the page with the fewest units breaks most_units_least_left', () => {
    const fewest = (args) => waysOut(args).map((w) => {
      if (w.way !== 'page') return w
      const [page] = [...args.pages].sort((a, b) => here(a.id, args.units) - here(b.id, args.units))
      return { ...w, pageId: page.id, here: here(page.id, args.units), left: left(page.id, args.units) }
    })
    expect(first({ ways: fewest })).toBe('most_units_least_left')
  })

  it('AC-14: a plan told that T-2 passed breaks split', () => {
    expect(first({ plan: (f, home, extra) => planOf(f, home, { ...extra, crossPage: true }) })).toBe('split')
  })
})
