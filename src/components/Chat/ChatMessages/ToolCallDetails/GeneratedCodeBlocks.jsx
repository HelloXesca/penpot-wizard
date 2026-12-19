import { useState } from 'react'
import { useStore } from '@nanostores/react'
import { ArrowDownTrayIcon, ClipboardDocumentIcon, CodeBracketIcon } from '@heroicons/react/24/outline'
import { $generatedCode, downloadBlob, formatBytes } from '@/stores/exportFilesStore'
import { codeParts, DOWNLOAD_HELP } from './exportCardHelpers'
import styles from './ExportCards.module.css'

async function copyText(text) {
  if (navigator?.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return true
  }
  return false
}

/**
 * The full code from generate-code (SRS-10 FR-8.3, NFR-6), with Copy and Download per part.
 * In memory only; after a reload a short note replaces it.
 */
function GeneratedCodeBlocks({ toolCallId, copy = copyText, download = downloadBlob }) {
  const all = useStore($generatedCode)
  const [status, setStatus] = useState('')
  const [triedDownload, setTriedDownload] = useState(false)
  const code = toolCallId ? all[toolCallId] : null

  if (!code) {
    return (
      <div className={styles.missing}>
        <CodeBracketIcon className={styles.icon} aria-hidden />
        Generated code is not kept after a reload. Ask for the code again.
      </div>
    )
  }

  const onCopy = async (part) => {
    try {
      const done = await copy(part.text)
      setStatus(done ? `${part.label} copied.` : `Copying is not available here. Use Download ${part.label} instead.`)
    } catch {
      setStatus(`Could not copy the ${part.label}. Use Download ${part.label} instead.`)
    }
  }

  const onDownload = (part) => {
    setTriedDownload(true)
    const ok = download(new Blob([part.text], { type: part.mediaType }), part.fileName)
    setStatus(ok ? '' : `The download could not start. ${DOWNLOAD_HELP}`)
  }

  return (
    <div className={styles.codeBlocks}>
      {codeParts(code).map((part) => (
        <section key={part.key} className={styles.codeBlock} aria-label={`Generated ${part.label}`}>
          <header className={styles.codeHeader}>
            <span className={styles.codeTitle}>{part.label}</span>
            <span className={styles.size}>{formatBytes(new Blob([part.text]).size)}</span>
            <button type="button" className={styles.button} onClick={() => onCopy(part)} aria-label={`Copy ${part.label}`}>
              <ClipboardDocumentIcon className={styles.icon} aria-hidden />
              Copy
            </button>
            <button type="button" className={styles.button} onClick={() => onDownload(part)} aria-label={`Download ${part.fileName}`}>
              <ArrowDownTrayIcon className={styles.icon} aria-hidden />
              Download
            </button>
          </header>
          <pre className={styles.code} tabIndex={0}><code>{part.text}</code></pre>
        </section>
      ))}
      <p className={styles.help} role="status" aria-live="polite">
        {status || (triedDownload ? DOWNLOAD_HELP : '')}
      </p>
    </div>
  )
}

export default GeneratedCodeBlocks
