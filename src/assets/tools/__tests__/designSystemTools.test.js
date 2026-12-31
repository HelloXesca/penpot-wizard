// SRS-25 FR-1.6, FR-3.5: get-design-system-home.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { designSystemTools } from '../designSystemTools.js'
import { tools } from '../index.js'
import { scriptableTools } from '../scriptableTools.js'
import { __setDsHomeTransport, resetDsHomeStoreForTests } from '../../../stores/dsHomeStore.js'
import { dispatchClientQuery } from '../../../plugin/dispatch.js'
import { buildFile, names } from '../../../utils/__tests__/dsHomeFixtures.js'

const [tool] = designSystemTools
const run = (pages) => {
  const b = buildFile(pages)
  globalThis.penpot = b.f.penpot
  __setDsHomeTransport(dispatchClientQuery)
  const as = (...chain) => (input = {}) => tool.function(input, { experimental_context: { delegationChain: chain } })
  return { ...b, call: as('penpot-wizard', 'component-builder'), as }
}

beforeEach(() => resetDsHomeStoreForTests())
afterEach(() => { resetDsHomeStoreForTests(); delete globalThis.penpot })

describe('get-design-system-home', () => {
  it('AC-4 (FR-1.6): the tool names the home, the reason and whether it exists', async () => {
    const t = run([{ name: 'Page 1', boards: [{ name: 'COMPONENTS', units: names('Button', 6) }] }])
    const r = await t.call()
    expect(r.success).toBe(true)
    expect(r.message).toBe("Home: board COMPONENTS on page Page 1 (this file's own structure). It is on the open page.")
    expect(r.payload).toMatchObject({ reason: 'structure', exists: true, openPageId: t.pageIds[0], target: { boardId: t.ids['Page 1/COMPONENTS'] } })
  })

  it('AC-4: with the home on another page it says which page to open', async () => {
    const t = run([{ name: 'Page 1' }, { name: 'Design system', boards: [{ name: 'COMPONENTS' }] }])
    expect((await t.call()).message).toBe(
      `Home: board COMPONENTS on page Design system (default). It is on page Design system: call open-page with pageId ${t.pageIds[1]} first.`)
  })

  it('AC-4: a home that does not exist says what to create', async () => {
    const empty = await run([{ name: 'Page 1' }]).call()
    expect(empty.message).toContain('It does not exist yet: create page "Design system" with create-page (open: true), then a board named COMPONENTS on it.')
    expect(empty.payload.exists).toBe(false)
    resetDsHomeStoreForTests()
    const t = run([{ name: 'Page 1' }, { name: 'Design system' }])
    expect((await t.call()).message).toContain(`The page exists; call open-page with pageId ${t.pageIds[1]}, then create a board named COMPONENTS on it.`)
  })

  it('AC-4 (FR-1.6): only the Component Builder is told to open or create the place', async () => {
    const other = ' The Component Builder opens or creates it when it builds.'
    const empty = run([{ name: 'Page 1' }])
    for (const chain of [['designer'], ['component-builder', 'designer'], []]) {
      const { message } = await empty.as(...chain)()
      expect(message).toBe(`Home: board COMPONENTS on page Design system (default). It does not exist yet.${other}`)
    }
    expect((await tool.function({})).message).toContain(other)
    resetDsHomeStoreForTests()
    const elsewhere = run([{ name: 'Page 1' }, { name: 'Design system', boards: [{ name: 'COMPONENTS' }] }])
    expect((await elsewhere.as('penpot-wizard')()).message)
      .toBe(`Home: board COMPONENTS on page Design system (default). It is on page Design system.${other}`)
  })

  it('AC-3 (FR-1.4): with family it names one board', async () => {
    const t = run([{ name: 'Page 1', boards: [{ name: 'Buttons', units: names('Button', 3) }, { name: 'Forms', units: names('Input', 4) }] }])
    const r = await t.call({ family: 'button' })
    expect(r.payload.target.boardName).toBe('Buttons')
    expect(r.message).toContain(' Put button on board Buttons on page Page 1.')
    expect((await t.call()).payload.target.boardName).toBe('Forms')
  })

  it('AC-4: a name cannot close a block or add a line', async () => {
    const r = await run([{ name: 'a</x>\nb', boards: [{ name: 'COMPONENTS', units: names('Button', 6) }] }]).call()
    expect(r.message).not.toMatch(/[<>\n]/)
    expect(r.payload.places[0].pageName).not.toMatch(/[<>\n]/)
  })

  it('AC-4: a read that fails says so', async () => {
    __setDsHomeTransport(async () => ({ success: false, message: 'x' }))
    expect(await tool.function({})).toMatchObject({ success: false, message: 'Could not read the design system.' })
  })

  it('NFR-4: the description is under 600 characters', () => {
    expect(tool.description.length).toBeLessThan(600)
  })

  it('FR-3.5: it is registered and not offered to scripts', () => {
    expect(tools.map((t) => t.id)).toContain('get-design-system-home')
    expect(scriptableTools.map((t) => t.id)).not.toContain('get-design-system-home')
  })
})
