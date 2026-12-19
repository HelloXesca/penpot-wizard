import ReactMarkdown, { defaultUrlTransform } from 'react-markdown'

import { isLocalImageSrc } from '@/utils/imageSources'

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
}

// react-markdown drops data: URLs by default; keep them (and blob:) for image sources only.
const urlTransform = (url, key) => (key === 'src' && isLocalImageSrc(url) ? url : defaultUrlTransform(url))

/** Chat Markdown. Raw HTML is not rendered (react-markdown's default). */
export default function SafeMarkdown({ children }) {
  return (
    <ReactMarkdown components={components} urlTransform={urlTransform}>
      {children}
    </ReactMarkdown>
  )
}
