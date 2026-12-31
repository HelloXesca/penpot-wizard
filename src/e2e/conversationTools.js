// E2E-only. A test lists the saved conversations and deletes its own ones, one per call, with the plugin's own
// delete function. The reply holds ids, times and sizes, no titles and no messages.
import { $conversationsMetadata } from '@/stores/conversationsMetadataStore.js'
import { deleteConversation } from '@/stores/conversationActionsStore.js'

const report = () => {
  let used = 0
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    used += key.length + localStorage.getItem(key).length
  }
  return {
    used,
    conversations: $conversationsMetadata.get().map(({ id, agentId, createdAt }) => ({
      id, agentId, createdAt, chars: localStorage.getItem(`messages_v2_${id}`)?.length ?? 0,
    })),
  }
}

/** { step: 'list' } or { step: 'delete', id }: one exact id. */
export function conversationTools({ step = 'list', id }) {
  if (step === 'list') return report()
  if (step !== 'delete') return { error: `unknown step ${step}` }
  if (typeof id !== 'string' || !$conversationsMetadata.get().some((c) => c.id === id)) return { error: 'no conversation with that id' }
  deleteConversation(id)
  return { deleted: id, ...report() }
}
