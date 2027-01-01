// SRS-25 AC-3, AC-4, NFR-2: the design system view of the Diagnosis panel.
import { readFileSync } from 'node:fs'
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, onTestFinished, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import FileTreePanel from '../FileTreePanel'
import { REREAD_MS } from '../DesignSystemView'
import { __setFileTreeTransport, resetFileTreeStoreForTests, setFileTreeView, setFileTreeFlagsOnly } from '@/stores/fileTreeStore'
import { closeFileTreePanel } from '@/stores/fileTreePanelStore'
import { resetFileTreeThumbsForTests } from '@/stores/fileTreeThumbsStore'
import { readHome, __setDsHomeTransport, resetDsHomeStoreForTests } from '@/stores/dsHomeStore'
import { dispatchClientQuery } from '@/plugin/dispatch'
import { ClientQueryType as T } from '@/types/types'
import { storedOf } from '@/utils/dsHome'
import { setRelocationBuilt } from '@/utils/relocationSwitch'
import { SWITCHES } from '@/utils/switches'
import { buildFile, names } from '@/utils/__tests__/dsHomeFixtures'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container
let root
let calls
const flush = () => act(async () => { await new Promise((r) => setTimeout(r)) })
const q = (sel) => document.body.querySelector(sel)
const qa = (sel) => [...document.body.querySelectorAll(sel)]
const click = async (el) => { await act(async () => { el.click() }); await flush() }
const key = (el, k) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })) })
const button = (name) => qa('button').find((b) => b.textContent === name)
const view = () => q('section[aria-labelledby]')
const sentences = () => [...view().querySelector('[data-home]').querySelectorAll('p')].map((p) => p.textContent)
const render = async () => {
  await act(async () => root.render(<FileTreePanel isOpen onClose={() => {}} />))
  await flush()
}
const open = async (pages, stored) => {
  const b = buildFile(pages)
  globalThis.penpot = b.f.penpot
  if (stored) b.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home', stored)
  __setDsHomeTransport(async (type, payload) => { calls.push(type); return dispatchClientQuery(type, payload) })
  setFileTreeView('system')
  await render()
  return b
}
const STRUCTURE = [{ name: 'Page 1', boards: [{ name: 'COMPONENTS', units: names('Button', 6) }, { name: 'Forms' }] }]

beforeEach(() => {
  resetFileTreeStoreForTests()
  resetFileTreeThumbsForTests()
  resetDsHomeStoreForTests()
  closeFileTreePanel()
  calls = []
  __setFileTreeTransport(() => new Promise(() => {}))
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  resetFileTreeStoreForTests()
  resetDsHomeStoreForTests()
  delete globalThis.penpot
})

describe('the design system view', () => {
  it('AC-3 (FR-1.3): the view names the home and the reason', async () => {
    setRelocationBuilt(false)
    onTestFinished(() => setRelocationBuilt(SWITCHES.relocation))
    await open([{ name: 'Page 1' }])
    expect(view().querySelector('h3').textContent).toBe('Design system')
    // SRS-25 §9.4: with relocation switched off nothing stands between the title and the home
    expect(view().querySelector('h3').nextElementSibling).toBe(view().querySelector('[data-home]'))
    expect(sentences()).toEqual(['Home: board COMPONENTS on page Design system (default)', 'It does not exist yet.'])
    expect(qa('[role="tree"]')).toEqual([])
    expect(button('Flags only')).toBeUndefined()
    expect(button('Expand all')).toBeUndefined()
  })

  it('AC-3: "This is not the default place." only for a structure', async () => {
    await open(STRUCTURE)
    expect(sentences()).toEqual(["Home: board COMPONENTS on page Page 1 (this file's own structure)", 'This is not the default place.'])
  })

  it('AC-4 (FR-1.3): with T-2 failed "Use the default place" is not offered, also for a file\'s own structure', async () => {
    await open(STRUCTURE)
    expect(button('Use the default place')).toBeUndefined()
    expect(button('Change home')).toBeDefined()
  })

  it('AC-3 (FR-1.3): a structure that is the default place is not called another one', async () => {
    await open([{ name: 'Design system', boards: [{ name: 'COMPONENTS', units: names('Button', 6) }] }])
    expect(sentences()).toEqual(["Home: board COMPONENTS on page Design system (this file's own structure)"])
  })

  it('AC-3: the deleted choice is named', async () => {
    await open([{ name: 'Page 1' }], storedOf({ pageId: 'gone', boardId: null }))
    expect(sentences()[0]).toBe('The place you chose no longer exists. Home: board COMPONENTS on page Design system (default)')
  })

  it('AC-3: a chosen board that became a component says so, with relocation switched on', async () => {
    setRelocationBuilt(true)
    onTestFinished(() => setRelocationBuilt(SWITCHES.relocation))
    const b = await open([{ name: 'Page 1', loose: ['Card'] }])
    b.f.penpot.currentFile.setSharedPluginData('penpot-ai-wizard', 'ds.home', storedOf({ pageId: b.pageIds[0], boardId: b.ids.Card }))
    await act(async () => { await readHome({ force: true }) })
    expect(sentences()[0]).toBe('The place you chose is now a component. Home: board COMPONENTS on page Design system (default)')
  })

  it('AC-4: Change home lists the default place first, then pages and boards', async () => {
    await open(STRUCTURE)
    await click(button('Change home'))
    expect(qa('label').map((l) => l.textContent)).toEqual([
      'Default place: board COMPONENTS on page Design system', 'Page Page 1', 'Board COMPONENTS on page Page 1', 'Board Forms on page Page 1', 'Page Page 2',
    ])
    expect(qa('input[type="radio"]').findIndex((r) => r.checked)).toBe(2)
  })

  it('AC-4: nothing is sent before "Use this place"', async () => {
    await open(STRUCTURE)
    await click(button('Change home'))
    await click(qa('input[type="radio"]')[3])
    expect(calls).not.toContain(T.SAVE_DS_HOME)
    await click(button('Cancel'))
    expect(calls).not.toContain(T.SAVE_DS_HOME)
    await click(button('Change home'))
    await click(qa('input[type="radio"]')[3])
    await click(button('Use this place'))
    expect(calls).toContain(T.SAVE_DS_HOME)
    expect(sentences()).toEqual(['Home: board Forms on page Page 1 (your choice)'])
    expect(qa('[role="region"]')).toEqual([])
  })

  it('NFR-2: the view is the third radio and the arrow keys reach it', async () => {
    __setDsHomeTransport(async () => ({ success: false }))
    await render()
    const radios = () => qa('[role="radiogroup"][aria-label="View"] [role="radio"]')
    expect(radios().map((r) => r.textContent)).toEqual(['Layers', 'By surface', 'Design system'])
    radios()[0].focus()
    await key(radios()[0], 'ArrowLeft')
    await flush()
    expect(radios()[2].getAttribute('aria-checked')).toBe('true')
    expect(sentences()).toEqual(['Could not read the design system.'])
    expect(button('Try again')).toBeDefined()
    // flags only, chosen in another view, does not break this one
    await act(async () => setFileTreeFlagsOnly(true))
    expect(view()).not.toBeNull()
    await act(async () => setFileTreeFlagsOnly(false))
  })

  it('NFR-2: the picker takes the focus, Escape returns it and the panel stays open', async () => {
    await open(STRUCTURE)
    await click(button('Change home'))
    expect(document.activeElement.textContent).toBe('Choose the home')
    await key(document.activeElement, 'Escape')
    expect(qa('[role="region"]')).toEqual([])
    expect(document.activeElement).toBe(button('Change home'))
    expect(q('[role="dialog"]')).not.toBeNull()
  })

  const held = () => {
    let release
    const hold = new Promise((r) => { release = r })
    return { hold, release }
  }
  const changed = async () => {
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'CONTENT_SAVE', payload: {} } }))
    await flush()
  }
  const stored = (b) => b.f.penpot.currentFile.getSharedPluginData('penpot-ai-wizard', 'ds.home') ?? ''

  it('AC-4: Cancel while the file is still read saves nothing', async () => {
    const b = await open(STRUCTURE)
    const { hold, release } = held()
    __setDsHomeTransport(async (type, payload) => {
      calls.push(type)
      if (payload.part === 'home') await hold
      return dispatchClientQuery(type, payload)
    })
    await changed()
    await click(button('Change home'))
    await click(qa('input[type="radio"]')[3])
    await click(button('Use this place'))
    expect(button('Saving…').disabled).toBe(true)
    expect(button('Cancel').disabled).toBe(false)
    await click(button('Cancel'))
    release()
    await flush()
    await flush()
    expect(calls).not.toContain(T.SAVE_DS_HOME)
    expect(stored(b)).toBe('')
  })

  it('AC-4: once the choice is sent, neither Cancel nor Escape closes the list', async () => {
    const b = await open(STRUCTURE)
    const { hold, release } = held()
    __setDsHomeTransport(async (type, payload) => {
      if (type === T.SAVE_DS_HOME) await hold
      return dispatchClientQuery(type, payload)
    })
    await click(button('Change home'))
    await click(qa('input[type="radio"]')[3])
    await click(button('Use this place'))
    expect(button('Saving…').disabled).toBe(true)
    expect(button('Cancel').disabled).toBe(true)
    await key(q('[role="region"]'), 'Escape')
    expect(qa('[role="region"]')).toHaveLength(1)
    release()
    await flush()
    await flush()
    expect(qa('[role="region"]')).toEqual([])
    expect(stored(b)).not.toBe('')
  })

  it('AC-3: the open view reads again after a change', async () => {
    const b = await open([{ name: 'Page 1' }])
    b.f.penpot.currentFile.pages[0].name = 'Design system'
    b.f.shapeOn(b.pageIds[0], 'board', { name: 'COMPONENTS' })
    await changed()
    await act(async () => { await new Promise((r) => setTimeout(r, REREAD_MS + 100)) })
    expect(sentences()).toEqual(['Home: board COMPONENTS on page Design system (default)'])
  })

  it('AC-4: a saved default place is the preselected row, and stays "default"', async () => {
    const b = await open([{ name: 'Design system', boards: [{ name: 'COMPONENTS' }] }], storedOf('default'))
    await click(button('Change home'))
    expect(qa('input[type="radio"]').findIndex((r) => r.checked)).toBe(0)
    await click(button('Use this place'))
    expect(stored(b)).toBe(storedOf('default'))
  })

  it('AC-4 (FR-1.3): every place of a long list can be chosen, and the list scrolls to the current one', async () => {
    const scrolled = vi.fn()
    Element.prototype.scrollIntoView = function () { scrolled(this.parentElement.textContent) }
    try {
      const boards = Array.from({ length: 120 }, (_, i) => ({ name: `S${i}`, units: i === 110 ? names('Button', 6) : [] }))
      await open([{ name: 'Page 1', boards }])
      await click(button('Change home'))
      expect(qa('input[type="radio"]')).toHaveLength(123)
      expect(q('[role="region"]').textContent).not.toContain('not shown')
      expect(scrolled).toHaveBeenCalledWith(expect.stringContaining('S110'))
    } finally {
      delete Element.prototype.scrollIntoView
    }
    const css = readFileSync('src/components/FileTreePanel/DesignSystemView.module.css', 'utf8')
    expect(css).toMatch(/\.choices \{[^}]*max-height:[^}]*overflow-y: auto/)
  })
})
