// SRS-23 FR-5.4, AC-12: on a new install Settings opens over the chat, so the privacy text is not
// counted as shown. Real Chat, real index store.
import { describe, it, expect, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import '@/stores/__tests__/beautyMemoryStorage'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const toPlugin = []
vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: vi.fn(async (type) => { toPlugin.push(type); return { success: true, payload: {} } }) }))
vi.mock('@/stores/conversationActionsStore', () => ({ handleContinueStreaming: vi.fn(), handleCancelStreaming: vi.fn() }))
vi.mock('../ChatMessages/ChatMessages', () => ({ default: () => null }))
vi.mock('../Footer/Footer', () => ({ default: () => <textarea /> }))
vi.mock('../CodeModeNotice/CodeModeNotice', () => ({ default: () => null }))
vi.mock('../StartPage/StartPage', () => ({ default: () => null }))
vi.mock('@/components/SettingsPanel/SettingsPanel', () => ({ default: () => null }))
vi.mock('@/components/ConversationHistoryPanel/ConversationHistoryPanel', () => ({ default: () => null }))
vi.mock('@/components/FileTreePanel/FileTreePanel', () => ({ default: () => null }))

const settings = await import('@/stores/settingsStore')
const { $isSettingsPanelOpen, closeSettingsPanel } = await import('@/stores/settingsPanelStore')
const { $projectPrivacy } = await import('@/stores/projectIndexStore')
const { default: Chat } = await import('../Chat')

const later = () => act(() => new Promise((r) => setTimeout(r, 100)))

describe('SRS-23 AC-12: the privacy text on a new install', () => {
  it('SRS-23 AC-12: is not counted as shown while there is no connection, then is once the chat is seen', async () => {
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    await act(async () => root.render(<Chat />))
    await later()
    expect($isSettingsPanelOpen.get()).toBe(true)
    expect($projectPrivacy.get()).toBe('')
    // closing Settings without a key: still not connected, so still not counted
    await act(async () => closeSettingsPanel())
    await later()
    expect($projectPrivacy.get()).toBe('')
    expect(toPlugin).toEqual([])

    await act(async () => {
      settings.$primaryProvider.set('openai')
      settings.$openaiApiKey.set('k')
      settings.$isValidatedOpenai.set(true)
      settings.$modelCatalog.set({ openai: { text: [{ id: 'gpt-6-luna', name: 'gpt-6-luna', provider: 'openai' }], image: [] } })
    })
    await later()
    expect($projectPrivacy.get()).toBe('shown-1')
    act(() => root.unmount())
    container.remove()
  })
})
