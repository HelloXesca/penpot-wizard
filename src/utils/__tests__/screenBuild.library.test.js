// @vitest-environment node
// SRS-34 AC-30: the calls a Drawer's rules name make linked layers, and touch nothing else.
// @covers SRS-34 FR-8.12
import { describe, it, expect, vi } from 'vitest'
import { drawerQuery } from '../screenBuild'
import { runScript, createMutex } from '@/codeMode/runScript.js'
import { createEngineRegistry } from '@/codeMode/engines/selectEngine.js'
import { createPluginEngine } from '@/codeMode/engines/pluginEngine.js'
import { createScriptRunner } from '@/plugin/script/scriptRunner'
import { configureUndoSession, beginSession, endSession } from '@/plugin/script/undoSession'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { scriptableTools } from '@/assets/tools/scriptableTools'
import { resetTurnState } from '@/plugin/api10/turnState'
import { buildFunctionNames } from '@/codeMode/naming.js'

vi.mock('@/utils/pluginUtils', () => import('@/plugin/inRealmPluginUtils'))

async function script(fake, code) {
  globalThis.penpot = fake.penpot
  resetTurnState()
  configureUndoSession({ getPenpot: () => fake.penpot })
  const runner = createScriptRunner({ tools: scriptableTools, caps: { evaluator: 'function' } })
  const send = async (type, payload) => {
    if (type === 'SCRIPT_CAPS') return { success: true, payload: { evaluator: 'function', fetchRemoved: true, undoBlock: true, waitForSave: true } }
    if (type === 'SCRIPT_RUN') return runner.handleScriptRun(payload)
    if (type === 'SCRIPT_ABORT') return runner.handleScriptAbort(payload)
    return { success: true, payload: type === 'SCRIPT_BEGIN' ? beginSession(payload) : endSession(payload) }
  }
  const registry = createEngineRegistry({ onProbe() {}, onFallback() {} })
  registry.register(createPluginEngine({ send }))
  const apiFnNames = [...buildFunctionNames(scriptableTools.map((t) => t.id)).values()]
  const out = await runScript({
    code,
    agentCodeMode: { engine: 'plugin', limits: { timeoutMs: 3000, layoutWaitMs: 50, saveWaitMs: 50 } },
    deps: { registry, mutex: createMutex(), debug() {}, apiFnNames },
  })
  if (out.error) throw new Error(out.error.message)
  return out.result
}

describe('SRS-34 AC-30: a library is used while drawing', () => {
  const rule = drawerQuery({ screen: { name: 'a' }, board: {}, style: '', others: [] }).rules.find((r) => r.startsWith('When the file has library'))

  it('FR-8.12: the rule names the calls, and nothing is recoloured afterwards', () => {
    for (const name of ['api.createRectangle', 'api.createBoard', 'api.createText', 'libraryColorId', 'fillOpacity', 'typographyId', 'api.placeComponent', 'componentId', 'libraryId']) expect(rule).toContain(name)
    expect(rule).toContain('unless the style asks for other colours, fonts or parts')
    expect(rule).toContain('ui.* takes only hex values')
    expect(rule).toContain('Check that each id you looked up was found')
    expect(drawerQuery({ screen: { name: 'a' }, board: {}, style: '', others: [] }).rules.join(' ')).not.toContain('replaceColor')
  })

  it.each([true, false])('FR-8.12: the rules name ui.* only with drawingHelpers on (%s)', async (on) => {
    vi.resetModules()
    vi.doMock('../switches', async (original) => {
      const actual = await original()
      return { ...actual, SWITCHES: { ...actual.SWITCHES, drawingHelpers: on } }
    })
    const build = await import('../screenBuild')
    const { rules } = build.drawerQuery({ screen: {}, board: {}, style: '', others: [] })
    expect(rules.join(' ').includes('ui.*')).toBe(on)
    vi.doUnmock('../switches')
    vi.resetModules()
  })

  it('FR-8.12: the named calls link what they create, keep a see-through fill and change no other layer', async () => {
    const fake = createFakePenpot10({ uuids: true, readable: true })
    const pp = fake.penpot
    const colour = pp.library.local.createColor()
    colour.color = '#ffffff'
    const style = pp.library.local.createTypography()
    const layer = (parent, opacity) => {
      const r = pp.createRectangle()
      r.fills = [{ fillColor: '#ffffff', fillOpacity: opacity }]
      parent.appendChild(r)
      return r
    }
    const own = pp.createBoard()
    const other = pp.createBoard()
    const kept = [layer(own, 0.12), layer(other, 1), layer(other, 0.12)]
    const source = pp.createRectangle()
    const component = pp.library.local.createComponent([source])
    const before = kept.map((s) => JSON.stringify(s.fills))

    const made = await script(fake, `
      const board = '${own.id}', fills = [{ libraryColorId: '${colour.id}' }];
      const rect = (await api.createRectangle({ parentId: board, width: 10, height: 10, fills })).shape;
      const see = (await api.createRectangle({ parentId: board, width: 10, height: 10, fills: [{ libraryColorId: '${colour.id}', fillOpacity: 0.12 }] })).shape;
      const inner = (await api.createBoard({ parentId: board, width: 20, height: 20, fills })).shape;
      const text = (await api.createText({ parentId: board, characters: 'Balance', typographyId: '${style.id}', fills })).shape;
      await api.placeComponent({ componentId: '${component.id}', parentId: board });
      return [rect.id, see.id, inner.id, text.id];`)

    const [rect, see, inner, text] = made.map((id) => pp.currentPage.getShapeById(id))
    for (const s of [rect, see, inner, text]) expect(s.fills[0].fillColorRefId).toBe(colour.id)
    expect([rect.fills[0].fillOpacity, see.fills[0].fillOpacity]).toEqual([1, 0.12])
    expect(fake.record(text.id).typographyRefId).toBe(style.id) // saved with the text; a plugin cannot read it
    expect(own.children).toHaveLength(6)
    expect(other.children).toHaveLength(2)
    expect(kept.map((s) => JSON.stringify(s.fills))).toEqual(before)
  })

  it('FR-8.12: a colour and a text style of a connected library are linked with its libraryId', async () => {
    const colour = { id: 'shared-white', name: 'Card', color: '#ffffff', opacity: 1 }
    colour.asFill = () => ({ fillColor: '#ffffff', fillOpacity: 1, fillColorRefId: colour.id, fillColorRefFile: 'lib-1' })
    const fake = createFakePenpot10({
      uuids: true,
      readable: true,
      connected: [{ id: 'lib-1', name: 'Shared', colors: [colour], typographies: [{ id: 'body', name: 'Body', fontFamily: 'Inter', fontSize: '14' }] }],
    })
    const own = fake.penpot.createBoard()
    const made = await script(fake, `
      const rect = (await api.createRectangle({ parentId: '${own.id}', width: 10, height: 10, fills: [{ libraryColorId: 'shared-white', libraryId: 'lib-1' }] })).shape;
      const text = (await api.createText({ parentId: '${own.id}', characters: 'Balance', typographyId: 'body', libraryId: 'lib-1' })).shape;
      return [rect.id, text.id];`)
    expect(fake.penpot.currentPage.getShapeById(made[0]).fills[0].fillColorRefId).toBe('shared-white')
    expect(fake.record(made[1]).typographyRefId).toBe('body')
  })
})
