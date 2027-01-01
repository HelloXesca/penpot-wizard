import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../testing/fakePenpot10'
import { runGated } from '../gate'
import { resetTurnState, beginTurn } from '../turnState'
import { tokenThemeHandlers } from '../tokenThemes'
import { handleReadApprovalTarget } from '../approvalTarget'
import { API10_QUERY_TYPES as Q } from '../queryTypes'
import { toolsTokenThemes } from '@/assets/tools/toolsTokenThemes'

let fake
const call = (type, payload) => runGated(type, payload, tokenThemeHandlers[type].run, tokenThemeHandlers[type].gate)
const setupFake = (opts) => {
  fake = createFakePenpot10(opts)
  globalThis.penpot = fake.penpot
}
beforeEach(() => { setupFake(); resetTurnState() })
afterEach(() => { delete globalThis.penpot })

const sets = () => {
  const cat = fake.penpot.library.local.tokens
  return [cat.addSet({ name: 'light' }).id, cat.addSet({ name: 'dark' }).id]
}

describe('token themes (FR-5.4)', () => {
  it('creates a theme with sets; activating it turns off the other theme of its group', async () => {
    const [light, dark] = sets()
    const a = await call(Q.CREATE_TOKEN_THEME, { group: 'mode', name: 'Light', setIds: [light], activate: true })
    expect(a.success).toBe(true)
    expect(a.payload.theme).toMatchObject({ group: 'mode', name: 'Light', active: true, setIds: [light] })
    const other = await call(Q.CREATE_TOKEN_THEME, { group: 'brand', name: 'Acme', setIds: [], activate: true })
    const b = await call(Q.CREATE_TOKEN_THEME, { group: 'mode', name: 'Dark', setIds: [dark], activate: true })
    expect(b.payload.deactivated).toEqual(['Light'])
    const active = fake.themesRaw.filter((t) => t.active).map((t) => t.name).sort()
    expect(active).toEqual(['Acme', 'Dark'])
    expect(other.success).toBe(true)
    const back = await call(Q.ACTIVATE_TOKEN_THEME, { themeId: a.payload.theme.id })
    expect(back.payload.deactivated).toEqual(['Dark'])
    const off = await call(Q.ACTIVATE_TOKEN_THEME, { themeId: a.payload.theme.id, active: false })
    expect(off.payload.theme.active).toBe(false)
  })

  it('refuses unknown sets and a duplicate name in the group, writing nothing', async () => {
    const [light] = sets()
    await call(Q.CREATE_TOKEN_THEME, { group: 'mode', name: 'Light', setIds: [light] })
    const r = await call(Q.CREATE_TOKEN_THEME, { group: 'mode', name: 'Light', setIds: ['nope'] })
    expect(r.success).toBe(false)
    expect(r.payload.problems).toHaveLength(2)
    expect(fake.themesRaw).toHaveLength(1)
  })

  it('modifies name, group and sets with read-back', async () => {
    const [light, dark] = sets()
    const t = (await call(Q.CREATE_TOKEN_THEME, { group: 'mode', name: 'L', setIds: [light] })).payload.theme
    const r = await call(Q.MODIFY_TOKEN_THEME, { themeId: t.id, name: 'Light', group: 'scheme', addSetIds: [dark], removeSetIds: [light] })
    expect(r.payload.theme).toMatchObject({ name: 'Light', group: 'scheme', setIds: [dark] })
  })

  // SRS-38 FR-3.3: as an unknown id, so no approval card is shown for it
  it("Penpot's hidden theme is refused by every tool that changes a theme, and gets no card", async () => {
    const ID = '00000000-0000-0000-0000-000000000000'
    fake.themesRaw.push({ id: ID, group: '', name: '__PENPOT__HIDDEN__TOKEN__THEME__', active: true, setIds: [] })
    for (const [type, payload] of [
      [Q.MODIFY_TOKEN_THEME, { themeId: ID, name: 'x' }],
      [Q.ACTIVATE_TOKEN_THEME, { themeId: ID, active: false }],
      [Q.DELETE_TOKEN_THEME, { themeId: ID }],
    ]) {
      const r = await call(type, payload)
      expect(r.success, type).toBe(false)
      expect(r.message).toContain(`Theme ${ID} not found`)
    }
    const card = await handleReadApprovalTarget({ toolId: 'delete-token-theme', input: { themeId: ID } })
    expect(card.success).toBe(false)
    expect(card.message).toContain('not found')
    expect(fake.themesRaw).toMatchObject([{ id: ID, name: '__PENPOT__HIDDEN__TOKEN__THEME__', active: true }])
  })

  it('delete-token-theme takes the checkpoint and removes the theme', async () => {
    beginTurn({ label: 'remove theme' })
    const t = (await call(Q.CREATE_TOKEN_THEME, { group: '', name: 'Old', setIds: [] })).payload.theme
    const r = await call(Q.DELETE_TOKEN_THEME, { themeId: t.id })
    expect(r.success).toBe(true)
    expect(fake.themesRaw).toHaveLength(0)
    expect(fake.versionsRaw).toHaveLength(1)
  })

  it('duplicate-tokens-set copies the tokens and renames the copy', async () => {
    const cat = fake.penpot.library.local.tokens
    const s = cat.addSet({ name: 'light' })
    s.addToken({ type: 'color', name: 'bg', value: '#FFFFFF' })
    const r = await call(Q.DUPLICATE_TOKENS_SET, { setId: s.id, name: 'dark' })
    expect(r.payload).toMatchObject({ name: 'dark', tokens: 1 })
    expect((await call(Q.DUPLICATE_TOKENS_SET, { setId: s.id, name: 'dark' })).message).toMatch(/already exists/)
  })

  it('set-tokens-source accepts the file or a connected library only', async () => {
    expect((await call(Q.SET_TOKENS_SOURCE, { libraryId: 'lib-shared' })).message).toMatch(/connect-library/)
    await fake.penpot.library.connectLibrary('lib-shared')
    const r = await call(Q.SET_TOKENS_SOURCE, { libraryId: 'lib-shared' })
    expect(r.success).toBe(true)
    expect(fake.penpot.library.tokensSource.id).toBe('lib-shared')
  })
})

describe('tokens that are not editable (FR-5.6)', () => {
  it('every theme and set write refuses', async () => {
    setupFake({ tokensEditable: false })
    for (const [type, payload] of [
      [Q.CREATE_TOKEN_THEME, { group: '', name: 'x', setIds: [] }],
      [Q.MODIFY_TOKEN_THEME, { themeId: 'x', name: 'y' }],
      [Q.ACTIVATE_TOKEN_THEME, { themeId: 'x' }],
      [Q.DELETE_TOKEN_THEME, { themeId: 'x' }],
      [Q.DUPLICATE_TOKENS_SET, { setId: 'x' }],
    ]) {
      const r = await call(type, payload)
      expect(r.success, type).toBe(false)
      expect(r.message, type).toMatch(/^Tokens in this file come from the library ".*"\. Edit them there\.$/)
    }
  })
})

describe('tool definitions', () => {
  it('have short descriptions and the ids of FR-5', () => {
    expect(toolsTokenThemes.map((t) => t.id)).toEqual(['create-token-theme', 'modify-token-theme', 'activate-token-theme', 'delete-token-theme', 'duplicate-tokens-set', 'set-tokens-source'])
    for (const t of toolsTokenThemes) expect(t.description.length, t.id).toBeLessThan(600)
  })
})
