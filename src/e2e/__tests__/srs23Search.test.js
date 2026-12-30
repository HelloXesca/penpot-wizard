// The E2E checks of project search, against the fake Penpot.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { makeKit } from './srs23TestKit.js'
import { searchChecks } from '../srs23Search.js'
import { addSrs23Checks, SRS23_GROUPS } from '../srs23Checks.js'
import { projectSearchOn, setProjectSearchOn } from '@/projectSearch/switch.js'

// the checks turn the switch on themselves and put it back
beforeEach(() => setProjectSearchOn(false))

const saved = globalThis.penpot
afterEach(() => { globalThis.penpot = saved })

function kitWithAssets(extraColours = 0, options) {
  const kit = makeKit(options)
  const pp = kit.fake.penpot
  const make = (name) => {
    const board = pp.createBoard()
    board.name = name
    return pp.library.local.createComponent([board])
  }
  make('SECRETform / SECRETpicker').annotation = 'SECRETnote'
  make('SECRETbutton').transformInVariant()
  kit.fake.colorsRaw.push({ id: 'col-1', name: 'SECRETcolour', path: 'SECRETbrand', color: '#ff0000', opacity: 1 })
  for (let i = 0; i < extraColours; i++) kit.fake.colorsRaw.push({ id: `extra-${i}`, name: `SECRETextra ${i}`, path: '', color: '#000000', opacity: 1 })
  kit.fake.typographiesRaw.push({ id: 'typo-1', name: 'SECRETheading', path: '', fontFamily: 'Inter', fontSize: '32' })
  kit.fake.tokenSetsRaw.push({ id: 'set-1', name: 'SECRETlight', active: true, tokens: [{ id: 'tok-1', name: 'SECRETtoken', type: 'color', value: '#fff' }] })
  return kit
}

const run = async (check, kit) => {
  const out = await check(kit.ctx)
  expect(projectSearchOn()).toBe(false)
  expect(out.detail).not.toContain('SECRET')
  return out
}

describe('SRS-23 AC-18: the E2E checks of project search', () => {
  it.each(Object.keys(searchChecks))('SRS-23 AC-18: check %s passes on the fake, leaves the switch off and reports no names', async (name) => {
    const out = await run(searchChecks[name], kitWithAssets())
    expect(out.ok, out.detail).toBe(true)
    expect(out.warn, out.detail).toBeFalsy()
  })

  it('SRS-23 AC-8: with more than 200 files the capped glob counts the rest', async () => {
    const out = await run(searchChecks.readOnly, kitWithAssets(250))
    expect(out.ok, out.detail).toBe(true)
    expect(out.detail).toMatch(/showed 200 and counted \d+ more of 25\d files/)
  })

  it('SRS-23 AC-18: the check reads more than the cap of one glob', async () => {
    const out = await run(searchChecks.globRead, kitWithAssets(250))
    expect(out.ok, out.detail).toBe(true)
  })

  it('SRS-23 AC-15: a type with no items is a warning', async () => {
    const out = await run(searchChecks.readGrep, makeKit())
    expect(out).toMatchObject({ ok: true, warn: true })
  })

  it('SRS-23 step 2: the switch is off again after a check that throws', async () => {
    const kit = kitWithAssets(0, { hooks: { reply: (type) => { if (type === 'READ_PROJECT_ASSETS') throw new Error('gone') } } })
    for (const check of [searchChecks.globRead, searchChecks.readGrep, searchChecks.timing, searchChecks.readOnly]) {
      await expect(check(kit.ctx)).rejects.toThrow('gone')
      expect(projectSearchOn()).toBe(false)
    }
  })

  it('SRS-23 AC-18: the group has the five checks', () => {
    const ids = []
    addSrs23Checks((group, id) => { if (group === 'srs23-search') ids.push(id) })
    expect(SRS23_GROUPS).toContain('srs23-search')
    expect(ids).toEqual(['SEARCH-off', 'SEARCH-glob-read', 'SEARCH-read-grep', 'SEARCH-timing', 'SEARCH-read-only'])
  })
})
