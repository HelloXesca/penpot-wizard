import { useEffect, useState } from 'react'
import { useStore } from '@nanostores/react'

import { $penpotTheme } from '@/stores/penpotStore'
import {
  MermaidLoadError,
  diagramType,
  nextMermaidId,
  removeMermaidTempNodes,
  renderMermaidSvg,
} from '@/utils/mermaidLoader'
import styles from './MermaidDiagram.module.css'

const LOAD_ERROR_COPY = "Couldn't load the diagram tool, so the code is shown instead. Reopen the plugin to try again."
const RENDER_ERROR_COPY = "Couldn't draw this diagram because its Mermaid code has an error. The code is shown above. Ask the agent to fix it."

/** SRS-18: draws one ```mermaid block as an SVG; falls back to the code block on any failure. */
export default function MermaidDiagram({ source }) {
  const theme = useStore($penpotTheme)
  const [result, setResult] = useState(null)

  useEffect(() => {
    let cancelled = false
    const id = nextMermaidId()
    renderMermaidSvg({ id, source, theme })
      .then((svg) => {
        if (!cancelled) setResult({ source, status: 'rendered', svg })
      })
      .catch((err) => {
        // eslint-disable-next-line no-console
        console.warn('[MermaidDiagram]', err)
        if (!cancelled) setResult({ source, status: err instanceof MermaidLoadError ? 'loadError' : 'renderError' })
      })
      .finally(() => removeMermaidTempNodes(id))
    return () => {
      cancelled = true
      removeMermaidTempNodes(id)
    }
  }, [source, theme])

  // On a theme change the old SVG stays until the new one arrives.
  const current = result?.source === source ? result : null
  const codeBlock = (
    <pre>
      <code className="language-mermaid">{source + '\n'}</code>
    </pre>
  )

  if (!current) return codeBlock
  if (current.status === 'rendered') {
    const type = diagramType(source)
    return (
      <div className={styles.wrap}>
        <div
          className={styles.diagram}
          role="img"
          aria-label={type ? `Diagram: ${type}` : 'Diagram'}
          data-mermaid-diagram
          dangerouslySetInnerHTML={{ __html: current.svg }}
        />
        <details className={styles.source}>
          <summary>Show source</summary>
          {codeBlock}
        </details>
      </div>
    )
  }
  return (
    <>
      {codeBlock}
      <p className={styles.error} role="note">
        {current.status === 'loadError' ? LOAD_ERROR_COPY : RENDER_ERROR_COPY}
      </p>
    </>
  )
}
