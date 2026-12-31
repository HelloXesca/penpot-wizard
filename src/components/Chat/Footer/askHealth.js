// SRS-25 FR-4.7: "Ask the agent" on a health finding fills the message box; it sends nothing. The panel closes, so
// that the box is seen.
import { requestDraft } from '@/stores/messageDraftStore'
import { $isFileTreePanelOpen, requestCloseFileTreePanel } from '@/stores/fileTreePanelStore'
import { singleFixRequest } from '@/utils/beautySuggestions'

export function askDraft(text) {
  requestDraft(text)
  if ($isFileTreePanelOpen.get()) requestCloseFileTreePanel()
}

export const askHealth = (findings) => askDraft(singleFixRequest(findings))
