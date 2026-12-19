import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../testing/fakePenpot10'
import { runGated } from '../gate'
import { resetTurnState } from '../turnState'
import { prototypeHandlers } from '../prototype'
import { API10_QUERY_TYPES as Q } from '../queryTypes'
import { serializeInteractions, curateShapeOutput } from '../../utils'
import { handleAddInteraction } from '../../drawHandlers/interactionHandlers'

let fake
let button
let home
let menu
beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
  home = fake.penpot.createBoard()
  home.name = 'Home'
  menu = fake.penpot.createBoard()
  menu.name = 'Menu'
  button = fake.penpot.createRectangle()
  button.name = 'Button'
  handleAddInteraction({ shapeId: button.id, trigger: 'click', action: { type: 'navigate-to', destinationBoardId: home.id } })
  handleAddInteraction({ shapeId: button.id, trigger: 'mouse-enter', action: { type: 'open-overlay', destinationBoardId: menu.id, position: 'top-left', closeWhenClickOutside: true } })
})
afterEach(() => {
  delete globalThis.penpot
})

const call = (type, payload) => runGated(type, payload, prototypeHandlers[type].run, prototypeHandlers[type].gate)

describe('interactions by index (FR-7.1, FR-7.2)', () => {
  it('get-shape output lists interactions with an index and plain action data', () => {
    const list = serializeInteractions(fake.penpot.currentPage.getShapeById(button.id))
    expect(list).toEqual([
      { index: 0, trigger: 'click', action: { type: 'navigate-to', destinationBoardId: home.id } },
      { index: 1, trigger: 'mouse-enter', action: { type: 'open-overlay', destinationBoardId: menu.id, position: 'top-left', manualPositionLocation: { x: 0, y: 0 }, closeWhenClickOutside: true } },
    ])
    expect(curateShapeOutput(fake.penpot.currentPage.getShapeById(button.id)).interactions).toEqual(list)
  })

  it('remove-interaction removes the one at the index and returns the renumbered list', async () => {
    const r = await call(Q.REMOVE_INTERACTION, { shapeId: button.id, index: 0 })
    expect(r.success).toBe(true)
    expect(r.payload.interactions).toHaveLength(1)
    expect(r.payload.interactions[0]).toMatchObject({ index: 0, trigger: 'mouse-enter' })
  })

  it('refuses an index that does not exist, naming the range', async () => {
    const r = await call(Q.REMOVE_INTERACTION, { shapeId: button.id, index: 5 })
    expect(r.message).toBe('Shape "Button" has 2 interaction(s) (index 0 to 1); there is no index 5.')
  })

  it('modify-interaction changes trigger, delay and action, read back', async () => {
    const r = await call(Q.MODIFY_INTERACTION, { shapeId: button.id, index: 0, trigger: 'after-delay', delay: 500, action: { type: 'toggle-overlay', destinationBoardId: menu.id } })
    expect(r.success).toBe(true)
    expect(r.payload.interaction).toMatchObject({ index: 0, trigger: 'after-delay', delay: 500, action: { type: 'toggle-overlay', destinationBoardId: menu.id } })
  })

  it('modify-interaction needs a delay for after-delay and refuses an unknown board', async () => {
    expect((await call(Q.MODIFY_INTERACTION, { shapeId: button.id, index: 0, trigger: 'after-delay' })).message).toMatch(/needs delay/)
    expect((await call(Q.MODIFY_INTERACTION, { shapeId: button.id, index: 0, action: { type: 'navigate-to', destinationBoardId: 'nope' } })).message).toMatch(/Board with ID nope not found/)
  })

  it('reports a change Penpot ignored (FR-1.8)', async () => {
    // fake gap: make interaction setters no-ops, as a write Penpot ignores
    const orig = Object.getOwnPropertyDescriptor(fake.penpot, 'currentPage')
    const ignoreWrites = (shape) => shape && new Proxy(shape, {
      get: (t, k) => (k === 'interactions' ? t.interactions.map((i) => new Proxy(i, { set: () => true })) : t[k]),
    })
    Object.defineProperty(fake.penpot, 'currentPage', {
      configurable: true,
      get() {
        const page = orig.get.call(fake.penpot)
        return new Proxy(page, { get: (t, k) => (k === 'getShapeById' ? (id) => ignoreWrites(t.getShapeById(id)) : t[k]) })
      },
    })
    const r = await call(Q.MODIFY_INTERACTION, { shapeId: button.id, index: 0, trigger: 'mouse-leave' })
    expect(r.message).toBe('Penpot did not apply the trigger "mouse-leave".')
  })
})

describe('flows by name (FR-7.3)', () => {
  beforeEach(() => {
    fake.penpot.currentPage.createFlow('Onboarding', home)
  })

  it('renames a flow and changes its starting board', async () => {
    const r = await call(Q.MODIFY_FLOW, { flowName: 'Onboarding', name: 'Sign up', startingBoardId: menu.id })
    expect(r.success).toBe(true)
    expect(r.payload).toEqual({ flowName: 'Sign up', startingBoardId: menu.id })
  })

  it('refuses a name used by two flows', async () => {
    fake.penpot.currentPage.createFlow('Onboarding', menu)
    const r = await call(Q.MODIFY_FLOW, { flowName: 'Onboarding', name: 'X' })
    expect(r.message).toMatch(/2 flows on page "Page 1" are named "Onboarding"/)
  })

  it('refuses an unknown flow, listing the flows, and a new name that is taken', async () => {
    expect((await call(Q.MODIFY_FLOW, { flowName: 'Nope', name: 'X' })).message).toMatch(/Flows here: "Onboarding"/)
    fake.penpot.currentPage.createFlow('Checkout', menu)
    expect((await call(Q.MODIFY_FLOW, { flowName: 'Onboarding', name: 'Checkout' })).message).toMatch(/already exists/)
  })
})

describe('open-prototype (FR-7.5)', () => {
  it('opens the viewer without an undo block', async () => {
    const r = await call(Q.OPEN_PROTOTYPE, {})
    expect(r.success).toBe(true)
    expect(fake.calls).toContain('openViewer')
    expect(fake.history.begun).toBe(0)
  })
})
