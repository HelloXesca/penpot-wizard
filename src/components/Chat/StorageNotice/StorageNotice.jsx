import { useStore } from '@nanostores/react'
import { $storageNotice, dismissStorageNotice, STORAGE_NOTICE } from '@/stores/storageNoticeStore'
import styles from './StorageNotice.module.css'

/** SRS-33 FR-5: says what a full storage removed or could not save. */
function StorageNotice() {
  const { removed, notSaved, notStarted } = useStore($storageNotice)
  if (!removed.length && !notSaved && !notStarted) return null

  return (
    <aside className={styles.note} role="status" aria-labelledby="storage-notice-title" data-testid="storage-notice">
      <h2 id="storage-notice-title" className={styles.title}>{STORAGE_NOTICE.title}</h2>
      {removed.length > 0 && <p className={styles.line}>{STORAGE_NOTICE.removed(removed)}</p>}
      {notSaved && <p className={styles.line}>{STORAGE_NOTICE.notSaved}</p>}
      {notStarted && <p className={styles.line}>{STORAGE_NOTICE.notStarted}</p>}
      <button type="button" className={styles.button} onClick={dismissStorageNotice}>{STORAGE_NOTICE.button}</button>
    </aside>
  )
}

export default StorageNotice
