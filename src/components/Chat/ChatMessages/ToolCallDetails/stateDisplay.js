import {
  ArrowPathIcon,
  CheckCircleIcon,
  XCircleIcon,
  EllipsisHorizontalCircleIcon,
} from '@heroicons/react/24/outline'

/**
 * Gets the appropriate icon and color for tool call state
 */
export function getStateDisplay(state) {
  switch (state) {
    case 'started':
      return { Icon: ArrowPathIcon, color: 'var(--foreground-secondary)', label: 'Running', spin: true }
    case 'success':
      return { Icon: CheckCircleIcon, color: '#51cf66', label: 'Done' }
    case 'error':
      return { Icon: XCircleIcon, color: '#ff6b6b', label: 'Failed' }
    default:
      return { Icon: EllipsisHorizontalCircleIcon, color: 'var(--foreground-secondary)', label: 'Pending' }
  }
}
