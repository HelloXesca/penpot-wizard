import { memo, useState } from 'react'
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown'
import remarkGfm from 'remark-gfm'

import { isLocalImageSrc } from '@/utils/imageSources'
import { linkInfo } from '@/utils/linkInfo'
import { mermaidSourceOf } from '@/utils/mermaidLoader'
import { rehypeColourSwatches } from '@/utils/rehypeColourSwatches'
import MermaidDiagram from './MermaidDiagram'
import styles from './SafeMarkdown.module.css'

/**
 * PYA VULN-013: a link in a message may carry conversation data in its address, for example when
 * text in the file steered the agent. The link shows its host, and a link with data in its query
 * string or fragment opens only after a second click on a button that shows the full address.
 */
function GuardedLink({ href, children }) {
  const [confirming, setConfirming] = useState(false)
  const info = linkInfo(href)
  if (!info.web) {
    return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
  }
  const onClick = (e) => {
    if (info.carriesData && !confirming) {
      e.preventDefault()
      setConfirming(true)
    }
  }
  return (
    <>
      <a href={href} target="_blank" rel="noopener noreferrer" title={href} onClick={onClick}>
        {children}
      </a>
      {!info.textShowsHost(children) && <span className={styles.host}> ({info.host})</span>}
      {confirming && (
        <span className={styles.confirm} role="group" aria-label="Open this link?">
          <span className={styles.confirmText}>This link sends data to {info.host}: {href}</span>
          <a className={styles.confirmButton} href={href} target="_blank" rel="noopener noreferrer" onClick={() => setConfirming(false)}>
            Open
          </a>
          <button type="button" className={styles.confirmButton} onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </span>
      )}
    </>
  )
}

/** SRS-8 FR-8.6: only `data:` and `blob:` images load; any other image becomes a link to its URL. */
const components = {
  img: ({ src, alt }) =>
    isLocalImageSrc(src) ? (
      <img src={src} alt={alt ?? ''} />
    ) : (
      <a href={src} target="_blank" rel="noopener noreferrer" title={alt || undefined}>
        {src}
      </a>
    ),
  a: ({ href, children }) => <GuardedLink href={href}>{children}</GuardedLink>,
  // Wide tables scroll sideways inside the bubble instead of stretching the narrow panel.
  table: ({ children }) => (
    <div className={styles.tableWrap}>
      <table className={styles.table}>{children}</table>
    </div>
  ),
}

// SRS-18: a ```mermaid block in a final message is drawn as a diagram; every other block is the default <pre>.
const finalComponents = {
  ...components,
  pre: ({ node, children, ...props }) => {
    const source = mermaidSourceOf(node)
    return source === null ? <pre {...props}>{children}</pre> : <MermaidDiagram source={source} />
  },
}

const remarkPlugins = [remarkGfm]

// SRS-31: swatches next to hex codes, in final messages only (FR-31.4.1).
const finalRehypePlugins = [[rehypeColourSwatches, { className: styles.hexColour, swatchClassName: styles.swatch }]]

// react-markdown drops data: URLs by default; keep them (and blob:) for image sources only.
const urlTransform = (url, key) => (key === 'src' && isLocalImageSrc(url) ? url : defaultUrlTransform(url))

/** Chat Markdown, with GFM (tables, strikethrough, task lists, autolinks). Raw HTML is not rendered (react-markdown's default). */
function SafeMarkdown({ children, streaming = false }) {
  return (
    <ReactMarkdown
      remarkPlugins={remarkPlugins}
      rehypePlugins={streaming ? undefined : finalRehypePlugins}
      components={streaming ? components : finalComponents}
      urlTransform={urlTransform}
    >
      {children}
    </ReactMarkdown>
  )
}

// SRS-34 FR-4.7: the same text is not formatted again.
export default memo(SafeMarkdown)
