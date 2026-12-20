// SRS-18: lazy loading, configuration and sanitising for Mermaid diagrams in chat bubbles.

/** Thrown when the mermaid or dompurify chunk fails to load (FR-18.6.1). */
export class MermaidLoadError extends Error {}

let loadPromise = null
let initializedTheme = null
let counter = 0
let purifier = null

/** The full secure configuration; every initialize call passes all of it (FR-18.3.2, FR-18.4). */
export function mermaidConfig(theme) {
  return {
    startOnLoad: false,
    securityLevel: 'strict',
    suppressErrorRendering: true,
    theme: theme === 'dark' ? 'dark' : 'default',
  }
}

/** One cached promise for both libraries; a rejection is not retried (FR-18.6.1). */
export function loadMermaid() {
  if (!loadPromise) {
    loadPromise = Promise.all([import('mermaid'), import('dompurify')]).then(([m, d]) => ({
      mermaid: m.default,
      DOMPurify: d.default,
    }))
  }
  return loadPromise
}

/** A render id that is never reused, so two diagrams never share an element id. */
export function nextMermaidId() {
  counter += 1
  return `mermaid-${counter}`
}

/**
 * An attribute value that could load a remote resource: CSS escapes, @import, image-set, url() other than
 * #fragment, or another CSS function that takes a URL (src(), image(), cross-fade(), element()).
 */
const REMOTE_VALUE = /\\|@import|image-set|url\s*\(\s*['"]?(?!#)|\b(?:src|image|cross-fade|element)\s*\(/i

const SANITIZE_CONFIG = {
  USE_PROFILES: { svg: true, svgFilters: true },
  ADD_ATTR: ['dominant-baseline'],
  FORBID_TAGS: ['script', 'foreignObject', 'image', 'iframe', 'object', 'embed', 'audio', 'video', 'a', 'style'],
  FORBID_ATTR: ['xlink:href', 'href', 'src', 'srcset', 'formaction', 'ping'],
  ALLOW_UNKNOWN_PROTOCOLS: false,
}

function privatePurifier(DOMPurify) {
  if (!purifier) {
    purifier = DOMPurify(window)
    purifier.addHook('uponSanitizeAttribute', (_node, data) => {
      if (typeof data.attrValue === 'string' && REMOTE_VALUE.test(data.attrValue)) {
        data.keepAttr = false
      }
    })
  }
  return purifier
}

/** Second sanitise pass (FR-18.4): SVG only, no scripts, links, event handlers or remote resources. */
export function sanitizeMermaidSvg(DOMPurify, svg) {
  // Resize before sanitising: the sanitiser serialises as HTML (e.g. &nbsp;), which an XML parser rejects,
  // and this keeps the reparse out of the trust path. The sanitiser always has the last word.
  return privatePurifier(DOMPurify).sanitize(fitToNaturalSize(svg), SANITIZE_CONFIG)
}

/**
 * Mermaid 13 writes width="100%" and an inline max-width on the root svg, which shrinks wide diagrams.
 * Use the viewBox size instead, so narrow diagrams show at natural size and wide ones scroll (FR-18.8.2).
 */
export function fitToNaturalSize(svg) {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const root = doc.documentElement
  if (!root || root.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) return svg
  const parts = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number)
  if (parts.length !== 4 || !parts.every(Number.isFinite) || parts[2] <= 0 || parts[3] <= 0) return svg
  root.setAttribute('width', String(parts[2]))
  root.setAttribute('height', String(parts[3]))
  const style = (root.getAttribute('style') || '').replace(/(^|;)\s*max-width\s*:[^;]*/gi, '$1').replace(/^;+/, '').trim()
  if (style) root.setAttribute('style', style)
  else root.removeAttribute('style')
  return new XMLSerializer().serializeToString(root)
}

/** Renders one diagram to a sanitised SVG string. Render errors propagate; load errors become MermaidLoadError. */
export async function renderMermaidSvg({ id, source, theme }) {
  let libs
  try {
    libs = await loadMermaid()
  } catch (cause) {
    throw new MermaidLoadError(cause?.message || 'Could not load mermaid', { cause })
  }
  const { mermaid, DOMPurify } = libs
  if (theme !== initializedTheme) {
    mermaid.initialize(mermaidConfig(theme))
    initializedTheme = theme
  }
  // bindFunctions is never called: click handlers are not supported (FR-18.4).
  const { svg } = await mermaid.render(id, source)
  return sanitizeMermaidSvg(DOMPurify, svg)
}

/** Safety net (FR-18.5): mermaid 13 leaves no temporary nodes, but older render paths did. */
export function removeMermaidTempNodes(id) {
  for (const el of document.querySelectorAll(`[id="d${id}"], [id="i${id}"]`)) el.remove()
  for (const el of document.querySelectorAll(`[id="${id}"]`)) {
    if (!el.closest('[data-mermaid-diagram]')) el.remove()
  }
}

/** The diagram source of a markdown `pre` hast node, or null if it is not a ```mermaid block. */
export function mermaidSourceOf(preNode) {
  const children = (preNode?.children ?? []).filter((c) => c.type === 'element')
  if (children.length !== 1 || children[0].tagName !== 'code') return null
  const className = children[0].properties?.className
  const classes = Array.isArray(className) ? className : typeof className === 'string' ? className.split(/\s+/) : []
  if (!classes.some((c) => /^language-mermaid$/i.test(c))) return null
  const text = (function collect(n) {
    if (n.type === 'text') return n.value
    return (n.children ?? []).map(collect).join('')
  })(children[0])
  return text.replace(/\n$/, '')
}

/** The diagram type word (flowchart, sequenceDiagram, ...), skipping frontmatter, directives and comments. */
export function diagramType(source) {
  let inFrontmatter = false
  let seenContent = false
  for (const raw of source.split('\n')) {
    const line = raw.trim()
    if (!seenContent && line === '---') {
      inFrontmatter = !inFrontmatter
      continue
    }
    if (inFrontmatter) continue
    if (line === '' || line.startsWith('%%')) continue
    seenContent = true
    const m = /^[A-Za-z][\w-]*/.exec(line)
    return m ? m[0] : null
  }
  return null
}
