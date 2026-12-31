// The E2E checks of the project index, against the fake Penpot. The kit does not run plugin.js, so
// the test plays its two messages: a write (gate.js) and the save event.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { makeKit } from './srs23TestKit.js'
import { indexChecks } from '../srs23Index.js'
import { addSrs23Checks, SRS23_GROUPS } from '../srs23Checks.js'
import { setWriteNotifier } from '@/plugin/projectAssets.js'
import { projectSearchOn, setProjectSearchOn } from '@/projectSearch/switch.js'
import { withCreateCheck } from '@/projectSearch/createGuard.js'

// the checks turn the switch on themselves and put it back
beforeEach(() => setProjectSearchOn(false))

const saved = globalThis.penpot
afterEach(() => {
  globalThis.penpot = saved
  setWriteNotifier(null)
})

const fromPlugin = (type, payload = {}) => window.dispatchEvent(new MessageEvent('message', { data: { type, payload } }))

function kitFor({ connected, availableLibraries = [] } = {}) {
  let kit = null
  const hooks = {
    reply: (type, payload) => {
      // the probe's raw edit changes the file: a new number and a save
      if (type === 'E2E_SRS23_SIGNALS' && payload.op === 'touch') {
        kit.rev.n += 1
        kit.saveSoon()
      }
    },
  }
  kit = makeKit({ hooks, fakeOptions: { availableLibraries, ...(connected ? { connected } : {}) } })
  kit.ctx.indexQuietMs = 600
  // the app's tool sends through the panel; here the same wrapper over the kit
  kit.ctx.runTool = withCreateCheck('create-component', (input) => kit.ctx.send(kit.ctx.ClientQueryType.CREATE_COMPONENT, input))
  setWriteNotifier((lists) => fromPlugin('PROJECT_WRITE', { lists }))
  kit.fake.penpot.on('contentsave', () => fromPlugin('CONTENT_SAVE'))
  kit.fake.colorsRaw.push({ id: 'col-1', name: 'SECRETcolour', path: 'SECRETbrand', color: '#ff0000', opacity: 1 })
  return kit
}

const run = async (check, kit) => {
  const out = await check(kit.ctx)
  expect(projectSearchOn()).toBe(false)
  expect(out.detail).not.toContain('SECRET')
  return out
}

describe('SRS-23 AC-2, AC-3: the E2E checks of the index', () => {
  it.each(Object.keys(indexChecks))('SRS-23 AC-3: check %s passes on the fake and reports no names', async (name) => {
    const kit = kitFor()
    const out = await run(indexChecks[name], kit)
    expect(out.ok, out.detail).toBe(true)
    expect(kit.fake.tokenSetsRaw).toHaveLength(0)
    expect(kit.liveShapes()).toEqual([])
  }, 60000)

  it('SRS-23 AC-5: with a connected and an unconnected library no search is complete', async () => {
    const library = { id: 'lib-shared', name: 'SECRETshared' }
    const kit = kitFor({ availableLibraries: [library, { id: 'lib-other', name: 'SECRETother' }] })
    await kit.fake.penpot.library.connectLibrary('lib-shared')
    const out = await run(indexChecks.lists, kit)
    expect(out, out.detail).toMatchObject({ ok: true })
    expect(out.detail).toContain('connected 1 (probe 1), not connected 1 (probe 1); 0 of 10 searches complete')
  }, 60000)

  it('SRS-23 AC-3: the group has its checks', () => {
    const ids = []
    addSrs23Checks((group, id) => { if (group === 'srs23-index') ids.push(id) })
    expect(SRS23_GROUPS).toContain('srs23-index')
    expect(ids).toHaveLength(Object.keys(indexChecks).length)
  })
})
