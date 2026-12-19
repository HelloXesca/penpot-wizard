// SRS-12 AC-2: the selection store (FR-2), "Leave out" (FR-3.5) and what a message carries (FR-4.1).
import { describe, it, expect, beforeEach, vi } from 'vitest'

const reply = { current: null }
vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: vi.fn(async () => reply.current) }))

const store = await import('@/stores/canvasSelectionStore')
const { sendMessageToPlugin } = await import('@/utils/pluginUtils')

const msg = (seq, ids, extra = {}) => ({
  seq, pageId: 'p1', pageName: 'Home', total: ids.length,
  shapes: ids.map((id) => ({ id, name: `N${id}`, type: 'rectangle' })), ...extra,
})

beforeEach(() => {
  store.resetCanvasSelection()
  reply.current = null
  sendMessageToPlugin.mockClear()
})

describe('SRS-12 AC-2: canvas selection store', () => {
  it('FR-2.1, FR-2.3: starts empty with seq -1', () => {
    expect(store.$canvasSelection.get()).toEqual({ seq: -1, pageId: null, pageName: '', total: 0, shapes: [] })
    expect(store.selectionForMessage()).toBeNull()
  })

  it('FR-2.2: ignores a message whose seq is not newer', () => {
    expect(store.applySelectionMessage(msg(2, ['a']))).toBe(true)
    expect(store.applySelectionMessage(msg(1, ['old']))).toBe(false)
    expect(store.applySelectionMessage(msg(2, ['same-seq']))).toBe(false)
    expect(store.$canvasSelection.get().shapes[0].id).toBe('a')
    expect(store.applySelectionMessage(msg(3, ['b']))).toBe(true)
    expect(store.$canvasSelection.get().shapes[0].id).toBe('b')
  })

  it('ignores malformed messages and cleans up shapes', () => {
    expect(store.applySelectionMessage(null)).toBe(false)
    expect(store.applySelectionMessage({ seq: 'x' })).toBe(false)
    store.applySelectionMessage({ seq: 1, shapes: [{ id: 'a', name: 5 }, { name: 'no id' }, null], total: 0 })
    expect(store.$canvasSelection.get()).toMatchObject({ total: 1, shapes: [{ id: 'a', name: '5', type: 'shape' }] })
  })

  it('FR-1.2, FR-2.3: the snapshot is applied; a late snapshot does not replace a newer event', async () => {
    reply.current = { success: true, payload: msg(0, ['a']) }
    await store.requestSelectionSnapshot()
    expect(store.$canvasSelection.get().shapes[0].id).toBe('a')
    store.applySelectionMessage(msg(4, ['b']))
    reply.current = { success: true, payload: msg(3, ['a']) }
    await store.requestSelectionSnapshot()
    expect(store.$canvasSelection.get().shapes[0].id).toBe('b')
  })

  it('FR-4.1: a message carries what the store shows, as a copy', () => {
    store.applySelectionMessage(msg(1, ['a', 'b']))
    const sel = store.selectionForMessage()
    expect(sel).toEqual({ pageId: 'p1', pageName: 'Home', total: 2, shapes: [
      { id: 'a', name: 'Na', type: 'rectangle' }, { id: 'b', name: 'Nb', type: 'rectangle' }] })
    sel.shapes[0].name = 'changed'
    expect(store.$canvasSelection.get().shapes[0].name).toBe('Na')
  })

  it('FR-3.5: "Leave out" applies to one message, and a new selection brings the chip back', () => {
    store.leaveOutSelection()
    expect(store.$selectionLeftOut.get()).toBe(false) // nothing to leave out
    store.applySelectionMessage(msg(1, ['a']))
    store.leaveOutSelection()
    expect(store.selectionForMessage()).toBeNull()
    store.selectionSent()
    expect(store.selectionForMessage()).not.toBeNull()

    store.leaveOutSelection()
    store.applySelectionMessage(msg(2, ['a'])) // same objects: still left out
    expect(store.$selectionLeftOut.get()).toBe(true)
    store.applySelectionMessage(msg(3, ['b']))
    expect(store.$selectionLeftOut.get()).toBe(false)
  })
})
