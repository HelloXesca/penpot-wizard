import styles from './Guardrails.module.css'

/**
 * A small decorative picture for each topic heading in the Rules table. Decoration only: aria-hidden, no text.
 * Two tones from the theme: the green accent (strokes) and the amber accent (one detail per picture).
 */
const G = 'var(--accent-primary)'
const A = 'var(--accent-quaternary, #ffbf00)'
const T = 'color-mix(in srgb, var(--accent-primary) 18%, transparent)'

const ART = {
  // Three blocks with even gaps, the gaps marked in amber.
  spacing: (
    <>
      <rect x="2" y="6" width="8" height="12" rx="2" fill={T} stroke={G} strokeWidth="1.5" />
      <rect x="14" y="6" width="8" height="12" rx="2" fill={T} stroke={G} strokeWidth="1.5" />
      <rect x="26" y="6" width="8" height="12" rx="2" fill={T} stroke={G} strokeWidth="1.5" />
      <path d="M10.5 21h3M22.5 21h3" stroke={A} strokeWidth="1.5" strokeLinecap="round" />
    </>
  ),
  // A frame with a large block and one amber focal point.
  composition: (
    <>
      <rect x="2" y="2" width="32" height="20" rx="3" fill="none" stroke={G} strokeWidth="1.5" />
      <rect x="6" y="6" width="12" height="12" rx="2" fill={T} stroke={G} strokeWidth="1.2" />
      <circle cx="26" cy="9" r="3" fill={A} />
      <path d="M22 16h8" stroke={G} strokeWidth="1.5" strokeLinecap="round" />
    </>
  ),
  // Lines of text, a heading and an amber underline.
  readability: (
    <>
      <path d="M4 6h18" stroke={G} strokeWidth="3" strokeLinecap="round" />
      <path d="M4 12h28M4 16h24M4 20h16" stroke={G} strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
      <path d="M4 9h10" stroke={A} strokeWidth="1.5" strokeLinecap="round" />
    </>
  ),
  // Three swatches that overlap.
  colour: (
    <>
      <circle cx="12" cy="12" r="7" fill={T} stroke={G} strokeWidth="1.5" />
      <circle cx="20" cy="12" r="7" fill="color-mix(in srgb, var(--accent-quaternary, #ffbf00) 45%, transparent)" stroke={A} strokeWidth="1.5" />
      <circle cx="27" cy="12" r="5" fill="none" stroke={G} strokeWidth="1.5" opacity="0.6" />
    </>
  ),
  // The same button three times, each with the same amber dot.
  consistency: (
    <>
      {[3, 9.5, 16].map((y) => (
        <g key={y}>
          <rect x="4" y={y} width="28" height="5" rx="2.5" fill={T} stroke={G} strokeWidth="1.2" />
          <circle cx="8" cy={y + 2.5} r="1.2" fill={A} />
        </g>
      ))}
    </>
  ),
  // A card with an amber sparkle on its corner.
  finish: (
    <>
      <rect x="3" y="5" width="24" height="16" rx="4" fill={T} stroke={G} strokeWidth="1.5" />
      <path d="M8 11h12M8 15h8" stroke={G} strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
      <path d="M30 2l1.2 3.3L34.5 6.5l-3.3 1.2L30 11l-1.2-3.3L25.5 6.5l3.3-1.2z" fill={A} />
    </>
  ),
}

function TopicArt({ topic }) {
  const art = ART[topic]
  if (!art) return null
  return (
    <svg className={styles.topicArt} viewBox="0 0 36 24" width="36" height="24" aria-hidden="true" focusable="false">
      {art}
    </svg>
  )
}

export default TopicArt
