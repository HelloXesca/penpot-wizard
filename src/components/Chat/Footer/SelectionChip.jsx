import { useStore } from '@nanostores/react'
import {
  WindowIcon,
  RectangleStackIcon,
  Bars3BottomLeftIcon,
  StopIcon,
  PhotoIcon,
  PencilIcon,
  Square2StackIcon,
  CubeIcon,
  CursorArrowRaysIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline'
import { $canvasSelection, $selectionLeftOut, leaveOutSelection } from '@/stores/canvasSelectionStore'
import { selectionLabel, selectionTooltip } from '@/utils/selectionContext'
import styles from './Footer.module.css'

// Heroicons has no circle; drawn with the same 24 px grid and 1.5 stroke.
function EllipseIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true" {...props}>
      <circle cx="12" cy="12" r="8.25" />
    </svg>
  )
}

const ICONS = {
  board: WindowIcon,
  group: RectangleStackIcon,
  text: Bars3BottomLeftIcon,
  rectangle: StopIcon,
  ellipse: EllipseIcon,
  image: PhotoIcon,
  path: PencilIcon,
  svg: PencilIcon,
  boolean: Square2StackIcon,
  'component copy': CubeIcon,
}

/** SRS-12 FR-3: the selection in Penpot, under the message box. */
function SelectionChip() {
  const selection = useStore($canvasSelection)
  const leftOut = useStore($selectionLeftOut)
  const label = selectionLabel(selection)

  // FR-3.1: the row keeps its height when empty, so the message box does not move.
  if (!label) return <div className={styles.selectionRow} data-testid="selection-row" />

  if (leftOut) {
    return (
      <div className={styles.selectionRow} data-testid="selection-row">
        <span className={`${styles.selectionChip} ${styles.selectionChipMuted}`}>Selection not sent</span>
      </div>
    )
  }

  const Icon = ICONS[selection.shapes[0]?.type] ?? CursorArrowRaysIcon
  const tooltip = selectionTooltip(selection)

  return (
    <div className={styles.selectionRow} data-testid="selection-row">
      <span
        className={styles.selectionChip}
        tabIndex={0}
        title={tooltip}
        aria-label={`Selected in Penpot: ${tooltip.replace(/\n/g, ', ')}`}
      >
        <Icon className={styles.selectionIcon} aria-hidden="true" />
        <span className={styles.selectionText}>Selected: {label}</span>
      </span>
      <button
        type="button"
        className={styles.selectionLeaveOut}
        onClick={leaveOutSelection}
        title="Leave out"
        aria-label="Don't send the selection with the next message"
      >
        <XMarkIcon className={styles.selectionIcon} aria-hidden="true" />
      </button>
    </div>
  )
}

export default SelectionChip
