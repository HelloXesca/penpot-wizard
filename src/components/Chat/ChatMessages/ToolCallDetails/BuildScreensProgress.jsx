/** SRS-34 FR-8.9: the screens of a build-screens call, each with its state, shown with the row closed. */
import styles from './BuildScreensProgress.module.css'
import chatStyles from '../ChatMessages.module.css'
import { getStateDisplay } from './stateDisplay'
import { scriptIntent } from './scriptCallHelpers'
import { SCREEN_CALL } from '@/utils/screenBuild'

const WORDS = { waiting: 'Waiting', drawing: 'Drawing', done: 'Done', failed: 'Failed', stopped: 'Stopped' }
const ICON_STATE = { waiting: 'pending', drawing: 'started', done: 'success', failed: 'error', stopped: 'error' }
const BY_STATE = { started: 'drawing', success: 'done', error: 'failed' }

const statusOf = (call) => call.output?.payload?.status ?? BY_STATE[call.state] ?? 'waiting'

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

const layoutText = ({ errors, warnings }) => (errors + warnings === 0
  ? 'Layout check: no errors'
  : `Layout check: ${count(errors, 'error')}, ${count(warnings, 'warning')}`)

/** While drawing, the newest step of its Drawer; afterwards the layout check or the reason. */
function detailOf(call, status) {
  if (status === 'drawing') {
    const step = call.toolCalls?.at(-1)
    if (!step) return ''
    return step.toolName === 'run-script' ? scriptIntent(step.input).text : step.toolName
  }
  const { reason, layout } = call.output?.payload ?? {}
  if (reason ?? call.output?.error) return reason ?? call.output.error
  if (layout) return layoutText(layout)
  return status === 'done' && layout === null ? 'No layout check' : ''
}

function BuildScreensProgress({ toolCall }) {
  const calls = (toolCall.toolCalls ?? []).filter((c) => c.toolName === SCREEN_CALL)
  if (!calls.length) return null
  const done = calls.filter((c) => statusOf(c) === 'done').length
  return (
    <div className={styles.screens}>
      <div className={styles.title}>
        <span>Screens</span>
        <span aria-live="polite" aria-atomic="true">{`${done} of ${calls.length} done`}</span>
      </div>
      <ul className={styles.list} aria-label="Screens">
        {calls.map((call) => {
          const status = statusOf(call)
          const { Icon, color, spin } = getStateDisplay(ICON_STATE[status])
          const detail = detailOf(call, status)
          const name = call.input?.screen ?? ''
          return (
            <li key={call.toolCallId} className={styles.screen}>
              <div className={styles.line}>
                <Icon className={`${styles.icon} ${spin ? chatStyles.spin : ''}`} style={{ color }} aria-hidden />
                <span className={styles.name} title={name}>{name}</span>
                <span className={styles.state}>{WORDS[status]}</span>
              </div>
              {detail && <div className={styles.detail} title={detail}>{detail}</div>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export default BuildScreensProgress
