import { useState } from 'react'
import { useStore } from '@nanostores/react'
import { ArrowDownTrayIcon, DocumentIcon } from '@heroicons/react/24/outline'
import { $exportFiles, downloadBlob, formatBytes } from '@/stores/exportFilesStore'
import { DOWNLOAD_HELP } from './exportCardHelpers'
import styles from './ExportCards.module.css'

/**
 * One card per exported file (SRS-10 FR-8.1, NFR-6). The bytes are in memory only; after a
 * reload a short note replaces the cards.
 */
function ExportFileCards({ toolCallId, download = downloadBlob }) {
  const all = useStore($exportFiles)
  const [tried, setTried] = useState(false)
  const [failed, setFailed] = useState(false)
  const entry = toolCallId ? all[toolCallId] : null

  if (!entry) {
    return (
      <div className={styles.missing}>
        <DocumentIcon className={styles.icon} aria-hidden />
        Exported files are not kept after a reload. Ask for the export again.
      </div>
    )
  }

  const onDownload = (file) => {
    setTried(true)
    if (!download(file.blob, file.name)) setFailed(true)
  }

  return (
    <div className={styles.cards}>
      <ul className={styles.list} aria-label="Exported files">
        {entry.files.map((file) => (
          <li key={file.name} className={styles.card}>
            <DocumentIcon className={styles.icon} aria-hidden />
            <span className={styles.fileName} title={file.name}>{file.name}</span>
            <span className={styles.size}>{formatBytes(file.size)}</span>
            <button
              type="button"
              className={styles.button}
              onClick={() => onDownload(file)}
              aria-label={`Download ${file.name}`}
            >
              <ArrowDownTrayIcon className={styles.icon} aria-hidden />
              Download
            </button>
          </li>
        ))}
      </ul>
      {tried && (
        <p className={failed ? styles.helpError : styles.help} role={failed ? 'alert' : undefined}>
          {failed ? `The download could not start. ${DOWNLOAD_HELP}` : DOWNLOAD_HELP}
        </p>
      )}
    </div>
  )
}

export default ExportFileCards
