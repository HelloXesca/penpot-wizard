// SRS-10 §10.4: model-based test. Random traces of the actions of specs/quint/srs10_design_system.qnt
// run on the REAL handlers (dispatchClientQuery, gate included) against the fake Penpot of
// src/plugin/api10/testing/fakePenpot10.js, and the model's invariants are checked after every step.
// Bounds: TRACES traces of STEPS steps, seeded (reproducible). Evidence, not proof.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'
import { resetTurnState } from '../api10/turnState'
import { resetOuterUndo } from '../api10/undoDepth'
import { dispatchClientQuery as q } from '../dispatch'
import { ClientQueryType as T } from '@/types/types'

const TRACES = 150
const STEPS = 30

function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

afterEach(() => {
  delete globalThis.penpot
  resetTurnState()
  resetOuterUndo()
})
beforeEach(() => {
  resetTurnState()
  resetOuterUndo()
})

// Witnesses (like the model's w_*): each case must happen in some trace, or the run proves little.
const stats = {
  createRefusedPage: 0, createOk: 0, destructiveOk: 0, checkpointRefused: 0, themeActivated: 0,
  rollbackReported: 0, foreignDeleteRefused: 0, ownDeleted: 0, placeDeletedRefused: 0,
}

async function runTrace(seed) {
  const r = rng(seed)
  const pick = (arr) => arr[Math.floor(r() * arr.length)]
  const options = { failSaveVersion: false }
  const fake = createFakePenpot10(options)
  globalThis.penpot = fake.penpot
  const log = []
  const m = {
    turn: false,
    observedPage: null, // the page the agent last read in this turn
    versionsAtTurnStart: 0,
    foreign: new Map(), // seqNumber -> pageId
    deletedComponents: new Set(),
    componentIds: [],
    themeIds: [],
    setIds: [],
    seq: 0,
  }
  const pageIds = () => fake.pages().map((p) => p.id)

  const destructiveOk = (label) => {
    stats.destructiveOk += 1
    // inv_checkpointBeforeDestroy (FR-9.4)
    if (m.turn) expect(fake.versionsRaw.length, `${label}: no checkpoint in the turn`).toBeGreaterThan(m.versionsAtTurnStart)
    else expect(fake.versionsRaw.length, `${label}: no checkpoint`).toBeGreaterThan(0)
  }

  const actions = [
    // --- environment: the user, Penpot, the server
    async () => { const p = pick(pageIds()); fake.setActivePage(p); log.push(`user opens ${p}`) },
    async () => { options.failSaveVersion = r() < 0.5; log.push(`saveVersion fails: ${options.failSaveVersion}`) },
    async () => {
      const t = fake.addForeignThread(fake.activePageId(), 'from someone else')
      m.foreign.set(t.seqNumber, fake.activePageId())
      log.push(`foreign thread ${t.seqNumber}`)
    },
    // --- turns
    async () => {
      await q(T.TURN_BEGIN, { label: `turn ${++m.seq}` })
      m.turn = true
      m.observedPage = fake.activePageId()
      m.versionsAtTurnStart = fake.versionsRaw.length
      log.push('turn begins')
    },
    async () => { await q(T.TURN_END, {}); m.turn = false; m.observedPage = null; log.push('turn ends') },
    // --- pages
    async () => {
      const res = await q(T.GET_CURRENT_PAGE, {})
      if (res.success) m.observedPage = fake.activePageId()
      log.push('read page')
    },
    async () => {
      const usePageId = r() < 0.4 ? pick(pageIds()) : undefined
      const intended = usePageId ?? m.observedPage
      const res = await q(T.DRAW_SHAPE, { shapeType: 'rectangle', params: { name: `r${++m.seq}`, ...(usePageId ? { pageId: usePageId } : {}) } })
      log.push(`create shape pageId=${usePageId} -> ${res.success}`)
      if (!res.success && res.payload?.pageGuard) stats.createRefusedPage += 1
      if (res.success) {
        stats.createOk += 1
        // inv_createdWhereIntended (FR-2.6, S-2)
        const id = res.payload.shape?.id
        expect(fake.record(id)?.pageId, 'shape not on the active page').toBe(fake.activePageId())
        if (m.turn) expect(fake.activePageId(), 'shape not on the page the agent meant').toBe(intended)
      }
    },
    async () => {
      const open = r() < 0.3
      const res = await q(T.CREATE_PAGE, { name: `p${++m.seq}`, open })
      if (res.success && open) m.observedPage = fake.activePageId() // opening counts as a page read
      log.push(`create page open=${open} -> ${res.success}`)
    },
    async () => {
      const id = pick(pageIds())
      const res = await q(T.DELETE_PAGE, { pageId: id })
      log.push(`delete page ${id} -> ${res.success}`)
      if (res.payload?.checkpointFailed) stats.checkpointRefused += 1
      if (res.success) destructiveOk('delete-page')
      if (res.success && res.payload.openedPage) m.observedPage = fake.activePageId()
    },
    // --- token themes
    async () => {
      if (!m.setIds.length) {
        const s = await q(T.CREATE_TOKENS_SET, { name: `set${++m.seq}`, tokens: [{ type: 'color', name: 'c.a', value: '#000000' }] })
        if (s.success) m.setIds.push(s.payload.setId)
      }
      const res = await q(T.CREATE_TOKEN_THEME, { group: pick(['mode', 'brand']), name: `t${++m.seq}`, setIds: m.setIds.slice(0, 1), activate: r() < 0.5 })
      if (res.success) m.themeIds.push(res.payload.themeId ?? res.payload.theme?.id ?? res.payload.id)
      log.push(`create theme -> ${res.success}`)
    },
    async () => {
      if (!m.themeIds.length) return
      const res = await q(T.ACTIVATE_TOKEN_THEME, { themeId: pick(m.themeIds), active: r() < 0.8 })
      log.push(`activate theme -> ${res.success}`)
      if (res.success) stats.themeActivated += 1
    },
    async () => {
      if (!m.themeIds.length) return
      const id = pick(m.themeIds)
      const res = await q(T.DELETE_TOKEN_THEME, { themeId: id })
      log.push(`delete theme -> ${res.success}`)
      if (res.success) { destructiveOk('delete-token-theme'); m.themeIds = m.themeIds.filter((t) => t !== id) }
    },
    // --- comments
    async () => { await q(T.ADD_COMMENT, { content: `mine ${++m.seq}`, position: { x: 1, y: 1 } }); log.push('add comment') },
    async () => {
      const all = fake.threads(fake.activePageId()).map((t) => t.seqNumber)
      if (!all.length) return
      const s = pick(all)
      const res = await q(T.DELETE_COMMENT, { seqNumber: s })
      log.push(`delete comment ${s} -> ${res.success}`)
      if (m.foreign.has(s)) stats.foreignDeleteRefused += res.success ? 0 : 1
      else if (res.success) stats.ownDeleted += 1
    },
    // --- components
    async () => {
      const b = fake.penpot.createBoard()
      b.name = `Comp / C${++m.seq}`
      const res = await q(T.CREATE_COMPONENT, { shapeIds: [b.id], name: `Comp / C${m.seq}` })
      if (res.success) m.componentIds.push(res.payload.componentId)
      log.push(`create component -> ${res.success}`)
    },
    async () => {
      if (!m.componentIds.length) return
      const id = pick(m.componentIds)
      const res = await q(T.DELETE_COMPONENT, { componentId: id })
      log.push(`delete component -> ${res.success}`)
      if (res.success) { destructiveOk('delete-component'); m.deletedComponents.add(id) }
    },
    async () => {
      if (!m.componentIds.length) return
      const id = pick(m.componentIds)
      const res = await q(T.PLACE_COMPONENT, { componentId: id, x: 10, y: 10 })
      log.push(`place component -> ${res.success}`)
      // inv_liveTargets (FR-3.10)
      if (m.deletedComponents.has(id) && fake.components().find((c) => c.id === id)?.deleted) {
        expect(res.success, 'placed a deleted component').toBe(false)
        stats.placeDeletedRefused += 1
      }
    },
    // --- composites
    async () => {
      const colorsBefore = fake.colorsRaw.length
      const setsBefore = fake.tokenSetsRaw.length
      const res = await q(T.CREATE_DESIGN_SYSTEM, {
        name: `DS${++m.seq}`,
        colors: [{ name: 'Primary', color: 'not-a-colour' }],
        tokenSets: [{ name: `ds${m.seq}`, tokens: [{ type: 'color', name: 'a.b', value: '#fff' }] }],
      })
      log.push(`invalid design system -> ${res.success}`)
      // inv_invalidWritesNothing (FR-4.6)
      expect(res.success).toBe(false)
      expect(fake.colorsRaw.length).toBe(colorsBefore)
      expect(fake.tokenSetsRaw.length).toBe(setsBefore)
    },
    async () => {
      const failTheme = r() < 0.5
      const tokens = fake.penpot.library.local.tokens
      const original = tokens.addTheme
      if (failTheme) tokens.addTheme = () => { throw new Error('server refused the theme') }
      const setsBefore = fake.tokenSetsRaw.length
      const colorsBefore = fake.colorsRaw.length
      let res
      try {
        res = await q(T.CREATE_DESIGN_SYSTEM, {
          name: `DS${++m.seq}`,
          colors: [{ name: 'Primary', color: '#2563EB' }],
          tokenSets: [{ name: `ds${m.seq}`, tokens: [{ type: 'color', name: 'a.b', value: '#ffffff' }] }],
          themes: [{ group: 'mode', name: `light${m.seq}`, sets: [`ds${m.seq}`] }],
        })
      } finally {
        if (failTheme) tokens.addTheme = original
      }
      log.push(`design system (theme fails: ${failTheme}) -> ${res.success}`)
      if (!res.success && failTheme) {
        // inv_removableRolledBack and inv_noSilentPartial (FR-4.7)
        expect(fake.tokenSetsRaw.length, 'a removable token set was left behind').toBe(setsBefore)
        const leftColors = fake.colorsRaw.length - colorsBefore
        const reported = (res.payload.couldNotRemove ?? []).filter((c) => /colou?r/i.test(c.kind)).length
        expect(reported, 'a leftover colour was not reported').toBe(leftColors)
        stats.rollbackReported += 1
      }
    },
  ]

  for (let step = 0; step < STEPS; step += 1) {
    try {
      await pick(actions)()
    } catch (err) {
      err.message = `seed ${seed}, step ${step}: ${err.message}\n  trace: ${log.join(' | ')}`
      throw err
    }
    // invariants on every state
    const pages = pageIds()
    expect(pages.length, 'inv_pagesSound: the file has no page').toBeGreaterThan(0)
    expect(pages, 'inv_pagesSound: the user is on a missing page').toContain(fake.activePageId())
    // inv_othersCommentsIntact (FR-10.5): another person's thread stays while its page exists
    for (const [seqNumber, pageId] of m.foreign) {
      if (!pages.includes(pageId)) continue
      const exists = fake.threads(pageId).some((t) => t.seqNumber === seqNumber)
      expect(exists, `inv_othersCommentsIntact: thread ${seqNumber} was deleted\n  trace: ${log.join(' | ')}`).toBe(true)
    }
    for (const group of ['mode', 'brand']) {
      const active = fake.themesRaw.filter((t) => t.group === group && t.active).length
      expect(active, `inv_oneThemePerGroup: ${active} active themes in "${group}"\n  trace: ${log.join(' | ')}`).toBeLessThanOrEqual(1)
    }
  }
}

describe('SRS-10 model-based test (§10.4)', () => {
  it(`holds the model's invariants over ${TRACES} random traces of ${STEPS} steps`, async () => {
    for (let seed = 1; seed <= TRACES; seed += 1) {
      globalThis.penpot = undefined
      resetTurnState()
      await runTrace(seed)
    }
    for (const [name, n] of Object.entries(stats)) expect(n, `witness ${name} never happened`).toBeGreaterThan(0)
  }, 120000)
})
