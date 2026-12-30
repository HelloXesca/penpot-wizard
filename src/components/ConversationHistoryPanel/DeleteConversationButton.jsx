import { useRef, useState } from 'react'
import { TrashIcon } from '@heroicons/react/24/outline'
import { deleteConversation } from '@/stores/conversationActionsStore'
import { isStreaming, setPendingAction } from '@/stores/streamingMessageStore'
import { focusAfterRemoval } from '@/components/Chat/Footer/focusAfter'
import styles from './DeleteConversationButton.module.css'

/**
 * SRS-29 FR-3.2: the trash button of a conversation row, which asks before it deletes.
 * The row carries data-conversation, and the box around the rows data-list.
 */
function DeleteConversationButton({ conversationId, className, iconClassName }) {
  const [confirming, setConfirming] = useState(false)
  const triggerRef = useRef(null)

  const cancel = () => {
    setConfirming(false)
    triggerRef.current?.focus()
  }

  const confirm = () => {
    if (isStreaming()) {
      cancel()
      setPendingAction({ type: 'delete_conversation', data: { conversationId } })
      return
    }
    const row = triggerRef.current?.closest('[data-conversation]')
    const list = row?.closest('[data-list]')
    const restoreFocus = focusAfterRemoval(row)
    setConfirming(false)
    deleteConversation(conversationId)
    restoreFocus()
    // no other row left: the focus goes to the list
    requestAnimationFrame(() => {
      if (document.activeElement === document.body && list?.isConnected) list.focus()
    })
  }

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        className={className}
        onClick={() => setConfirming(true)}
        title="Delete conversation"
        aria-label="Delete conversation"
      >
        <TrashIcon className={iconClassName} />
      </button>
      {confirming && (
        <div
          className={styles.confirm}
          role="alertdialog"
          aria-label="Delete conversation"
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return
            e.stopPropagation()
            cancel()
          }}
        >
          <p className={styles.question}>Delete this conversation? It cannot be undone.</p>
          <div className={styles.actions}>
            <button type="button" className={styles.danger} onClick={confirm}>Delete</button>
            <button type="button" className={styles.secondary} onClick={cancel} autoFocus>Cancel</button>
          </div>
        </div>
      )}
    </>
  )
}

export default DeleteConversationButton
