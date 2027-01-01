// A rendered Diagnosis panel on a fake file with mains to move, for the tests of SRS-25 part 3.
import '@/stores/__tests__/beautyMemoryStorage'
import { beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import FileTreePanel from '../FileTreePanel'
import { __setFileTreeTransport, resetFileTreeStoreForTests, setFileTreeView } from '@/stores/fileTreeStore'
import { closeFileTreePanel } from '@/stores/fileTreePanelStore'
import { resetFileTreeThumbsForTests } from '@/stores/fileTreeThumbsStore'
import { __setDsHomeTransport, resetDsHomeStoreForTests } from '@/stores/dsHomeStore'
import { __setDsAuditTransport, resetDsAuditStoreForTests } from '@/stores/dsAuditStore'
import { __setDsMoveTransport, resetDsMoveStoreForTests } from '@/stores/dsMoveStore'
import { $streamingMessage } from '@/stores/streamingMessageStore'
import { dispatchClientQuery } from '@/plugin/dispatch'
import { resetMove } from '@/plugin/moveHandlers'
import { resetTurnState } from '@/plugin/api10/turnState'
import { moveFile } from '@/plugin/__tests__/moveFixtures'
import { writeLock } from '@/plugin/moveLockFile'
import { setRelocationBuilt } from '@/utils/relocationSwitch'

// SRS-25 §9.4: built and switched off; on for these tests
setRelocationBuilt(true)

globalThis.IS_REACT_ACT_ENVIRONMENT = true

export const view = { calls: [], hook: async () => {} }
let container
let root

export const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 20)) })
export const q = (sel) => document.body.querySelector(sel)
export const qa = (sel) => [...document.body.querySelectorAll(sel)]
export const button = (name) => qa('button').find((b) => b.textContent === name)
export const click = async (el) => { await act(async () => { el.focus(); el.click() }); await flush() }
export const press = (el, key, extra = {}) => act(async () => { el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra })) })
export const dialog = () => q('[role="dialog"][aria-modal="true"]')
export const said = (role) => qa(`[role="${role}"]`).map((n) => n.textContent).join(' ')

const transport = async (type, payload) => {
  view.calls.push({ type, payload })
  const reply = await dispatchClientQuery(type, payload)
  await view.hook(type, payload, reply)
  return reply
}

export function viewSetup() {
  beforeEach(() => {
    localStorage.clear()
    view.calls = []
    view.hook = async () => {}
    resetFileTreeStoreForTests()
    resetFileTreeThumbsForTests()
    resetDsHomeStoreForTests()
    resetDsAuditStoreForTests()
    resetDsMoveStoreForTests()
    resetMove()
    resetTurnState()
    closeFileTreePanel()
    __setFileTreeTransport(() => new Promise(() => {}))
    __setDsHomeTransport(transport)
    __setDsAuditTransport(transport)
    __setDsMoveTransport(transport)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })
  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    resetDsMoveStoreForTests()
    resetDsHomeStoreForTests()
    $streamingMessage.set(null)
    delete globalThis.penpot
    vi.restoreAllMocks()
  })
}

/** A home board and a screen with the mains `names`. */
export function file(names = ['Button / A', 'Button / B', 'Chip / C']) {
  const s = moveFile()
  s.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home',
    JSON.stringify({ v: 1, home: { pageId: s.p1.id, boardId: s.home } }))
  s.f.penpot.currentFile.pages[0].name = 'Design system'
  const screenId = s.screen('flex')
  s.shape(screenId).name = 'Checkout'
  return { ...s, screenId, units: names.map((n) => s.main(screenId, n)) }
}

/** The state an interrupted move leaves in one step: a copy beside its main, and the lock. */
export function halfDone(s, by = 's-me') {
  const lock = s.lockFor([s.units[0]])
  const copy = s.componentOf(s.units[0]).instance()
  s.shape(s.screenId).appendChild(copy)
  Object.assign(lock.units[0], { copy: copy.id, st: 'moving' })
  writeLock(s.f.penpot, { ...lock, by })
  return copy.id
}

/** The same move with the copy gone and the main in the home. */
export function copyMissing(s) {
  s.shape(halfDone(s)).remove()
  s.shape(s.home).appendChild(s.shape(s.units[0]))
}

export const render = async (node) => {
  setFileTreeView('system')
  await act(async () => root.render(node ?? <FileTreePanel isOpen onClose={() => {}} />))
  await flush()
}
