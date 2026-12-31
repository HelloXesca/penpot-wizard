// SRS-25 FR-4.7: "Ask the agent" on a health finding fills the message box; it sends nothing. The panel closes, so
// that the box is seen.
import { NO_CONVERSATION } from '@/assets/healthTexts'
import { $activeConversationFull } from '@/stores/activeConversationStore'
import { requestDraft } from '@/stores/messageDraftStore'
import { $isFileTreePanelOpen, requestCloseFileTreePanel } from '@/stores/fileTreePanelStore'
import { singleFixRequest } from '@/utils/beautySuggestions'

export function askDraft(text) {
  requestDraft(text)
  if ($isFileTreePanelOpen.get()) requestCloseFileTreePanel()
}

/** With no conversation there is no message box yet: the panel stays and `notify` says where the text is. */
export function askHealth(findings, notify) {
  const text = singleFixRequest(findings)
  if ($activeConversationFull.get() || !notify) return askDraft(text)
  requestDraft(text)
  notify(NO_CONVERSATION)
}
