// @covers SRS-19 AC-2 (FR-2.3, D-4); invariant inv_exclusive of specs/quint/srs19_file_hierarchy.qnt.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach } from 'vitest'
import {
  $isSettingsPanelOpen, openSettingsPanel, closeSettingsPanel, requestCloseSettingsPanel, toggleSettingsPanel,
} from '../settingsPanelStore'
import {
  $isConversationHistoryPanelOpen, openConversationHistoryPanel, closeConversationHistoryPanel,
  requestCloseConversationHistoryPanel, toggleConversationHistoryPanel,
} from '../conversationHistoryPanelStore'
import {
  $isFileTreePanelOpen, $isFileTreePanelClosing, openFileTreePanel, closeFileTreePanel,
  requestCloseFileTreePanel, toggleFileTreePanel,
} from '../fileTreePanelStore'

const panels = {
  settings: { open: openSettingsPanel, close: closeSettingsPanel, requestClose: requestCloseSettingsPanel, toggle: toggleSettingsPanel, $open: $isSettingsPanelOpen },
  history: { open: openConversationHistoryPanel, close: closeConversationHistoryPanel, requestClose: requestCloseConversationHistoryPanel, toggle: toggleConversationHistoryPanel, $open: $isConversationHistoryPanelOpen },
  fileTree: { open: openFileTreePanel, close: closeFileTreePanel, requestClose: requestCloseFileTreePanel, toggle: toggleFileTreePanel, $open: $isFileTreePanelOpen },
}
const names = Object.keys(panels)
const openOnes = () => names.filter((n) => panels[n].$open.get())

beforeEach(() => names.forEach((n) => panels[n].close()))

describe('SRS-19 AC-2: only one header panel is open', () => {
  it('SRS-19 AC-2 opening any of the three panels closes the other two (all ordered pairs)', () => {
    for (const a of names) {
      for (const b of names) {
        if (a === b) continue
        panels[a].open()
        expect(openOnes()).toEqual([a])
        panels[b].open()
        expect(openOnes()).toEqual([b])
        panels[b].close()
      }
    }
  })

  it('SRS-19 AC-2 toggleSettingsPanel (SettingsToggleButton) closes the tree and history', () => {
    openFileTreePanel()
    toggleSettingsPanel()
    expect(openOnes()).toEqual(['settings'])
    openConversationHistoryPanel()
    expect(openOnes()).toEqual(['history'])
    toggleSettingsPanel()
    expect(openOnes()).toEqual(['settings'])
  })

  it('SRS-19 AC-2 a panel that is closing is closed when another opens', () => {
    openFileTreePanel()
    requestCloseFileTreePanel()
    expect($isFileTreePanelClosing.get()).toBe(true)
    openSettingsPanel()
    expect($isFileTreePanelOpen.get()).toBe(false)
    expect($isFileTreePanelClosing.get()).toBe(false)
  })

  it('SRS-19 AC-2 fileTreePanelStore has the same API: open, requestClose, close, toggle', () => {
    openFileTreePanel()
    expect($isFileTreePanelOpen.get()).toBe(true)
    requestCloseFileTreePanel()
    expect($isFileTreePanelClosing.get()).toBe(true)
    expect($isFileTreePanelOpen.get()).toBe(true)
    closeFileTreePanel()
    expect($isFileTreePanelOpen.get()).toBe(false)
    expect($isFileTreePanelClosing.get()).toBe(false)
    toggleFileTreePanel()
    expect($isFileTreePanelOpen.get()).toBe(true)
    toggleFileTreePanel()
    expect($isFileTreePanelClosing.get()).toBe(true)
  })

  it('SRS-19 AC-2 a random walk of open, close and toggle keeps inv_exclusive', () => {
    let seed = 16
    const rnd = (n) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return Math.floor((seed / 4294967296) * n)
    }
    for (let i = 0; i < 500; i += 1) {
      const p = panels[names[rnd(3)]]
      const action = ['open', 'close', 'toggle', 'requestClose'][rnd(4)]
      p[action]()
      expect(openOnes().length).toBeLessThanOrEqual(1)
    }
  })
})
