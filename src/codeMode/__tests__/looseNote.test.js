// SRS-42 AC-2: the words of a script's reply about loose parts. The engine is a stand-in.
// @covers SRS-42 FR-1.2 FR-1.3 FR-1.4 FR-1.5 NFR-1
import { describe, it, expect } from 'vitest'
import { runScript, createMutex } from '../runScript'
import { createEngineRegistry } from '../engines/selectEngine'

async function say(outcome, { board, surface = 'penpot', ok = true } = {}) {
  const registry = createEngineRegistry({ onProbe() {}, onFallback() {} })
  registry.register({ id: 'plugin', prepareMode: 'instrument', probe: async () => ({ ok: true }), run: async () => ({ ok, createdShapeIds: [], logs: [], ...(!ok && { error: { name: 'Error', message: 'x' } }), ...outcome }) })
  const reply = await runScript({ code: 'return 1', board, agentCodeMode: { engine: 'plugin', surface }, deps: { registry, mutex: createMutex(), debug() {} } })
  return reply.loose
}
const screen = (name, extra) => ({ id: `id-${name}`, name, ...extra })
const part = (name, screens = [screen('Home')], more = 0) => ({ id: `id-${name}`, name, screens, more })

describe('SRS-42 AC-2: the words', () => {
  it('SRS-42 FR-1.2: nothing loose, no field', async () => {
    expect(await say({})).toBeUndefined()
    expect(await say({ loose: [] })).toBeUndefined()
  })

  it('SRS-42 FR-1.3: one, two and three screens below', async () => {
    expect(await say({ loose: [part('chart')] })).toBe('"chart" (id-chart) lies on the page over board "Home" (id-Home). Put it into the screen it belongs to, or the board in it where it belongs, with appendChild, unless it is meant to lie on the page.')
    expect(await say({ loose: [part('a', [screen('B'), screen('A')])] })).toContain('over board "B" (id-B) and board "A" (id-A).')
    expect(await say({ loose: [part('a', [screen('C'), screen('B')], 1)] })).toContain('and board "B" (id-B) and 1 more.')
  })

  it('SRS-42 NFR-1: 7 parts with long names: at most 1,200 characters and the right rest; also of a failed script', async () => {
    const long = 'n'.repeat(90)
    const loose = Array.from({ length: 5 }, (_, i) => ({ ...part(`${long}${i}`, [screen(long, { lay: 1 }), screen(`${long}b`)], 2), id: `00000000-0000-0000-0000-00000000000${i}` }))
    const text = await say({ loose, looseMore: 2 }, { ok: false })
    expect(text.length).toBeLessThanOrEqual(1200)
    const listed = (text.match(/lies on the page/g) ?? []).length
    expect(listed).toBeGreaterThan(0)
    expect(text).toContain(`. ${7 - listed} more. Put it`)
    expect(text).toContain(`"${'n'.repeat(39)}…"`)
    expect(text).not.toContain(`"${'n'.repeat(40)}`)
  })

  it('SRS-42 FR-1.4: the way that works in the script, and the flex sentence only with a layout', async () => {
    const api = await say({ loose: [part('a')] }, { surface: 'api' })
    expect(api).toContain('parentId of its modify tool; anything else with clone-shape')
    expect(api).not.toContain('appendChild')
    expect(api).not.toContain('flex')
    expect(await say({ loose: [part('a', [screen('H', { lay: 1 })])] }, { surface: 'api' })).toContain('give parentId and layoutChild.absolute in one modify call')
    expect(await say({ loose: [part('a', [screen('H', { lay: 1 })])] })).toContain('set layoutChild.absolute = true and set its place again')
  })

  it('SRS-42 FR-1.5: a Drawer reads only its own board', async () => {
    const text = await say({ loose: [part('a', [screen('Other')], 3)] }, { board: screen('Mine') })
    expect(text).toContain('"a" (id-a) lies on the page, not in your board "Mine" (id-Mine). Put it into your board')
    expect(text).not.toContain('Other')
  })
})
