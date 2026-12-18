import { useState } from 'react'
import {
  DocumentTextIcon,
  CodeBracketIcon,
  QueueListIcon,
  ClipboardDocumentCheckIcon,
  XCircleIcon,
  StopCircleIcon,
  InformationCircleIcon,
  ArrowPathIcon,
  EyeIcon,
  EyeSlashIcon,
  ChartBarIcon,
} from '@heroicons/react/24/outline'
import styles from '../ChatMessages.module.css'
import {
  normalizeScriptInput,
  normalizeScriptOutput,
  numberLines,
  buildCodeFrame,
  truncateResult,
  truncateLogs,
  formatStats,
  getFallbackNotice,
  isAborted,
} from './scriptCallHelpers'

function CodeLines({ lines }) {
  return (
    <div className={`${styles.toolCallData} ${styles.scriptCode}`}>
      {lines.map((l) => (
        <div key={l.n} className={`${styles.scriptCodeLine} ${l.failing ? styles.scriptCodeLineFailing : ''}`}>
          <span className={styles.scriptLineNo}>{l.n}</span>
          <span className={styles.scriptLineText}>{l.text || ' '}</span>
        </div>
      ))}
    </div>
  )
}

export function EngineFallbackNotice({ message }) {
  if (!message) return null
  return (
    <div className={styles.scriptNotice} role="status">
      <InformationCircleIcon className={styles.noticeIcon} aria-hidden />
      <span>{message}</span>
    </div>
  )
}

/**
 * Body of a `run-script` tool call (rendered inside ToolCallDetails' collapsible body).
 */
function ScriptCallDetails({ toolCall, state }) {
  const [showCode, setShowCode] = useState(true)
  const input = normalizeScriptInput(toolCall?.input)
  const out = normalizeScriptOutput(toolCall?.output)
  const running = state === 'started' && !out
  const error = out?.error
  const hasLine = Number.isInteger(error?.line)
  const frame = hasLine ? buildCodeFrame(input.code, error.line, error.column) : []
  const codeLines = numberLines(input.code, hasLine ? error.line : undefined)
  const result = out && out.result !== undefined ? truncateResult(out.result) : null
  const { lines: logLines, omitted } = truncateLogs(out?.logs)
  const stats = formatStats(out)
  const fallback = getFallbackNotice(out)
  const aborted = isAborted(out)

  return (
    <>
      {input.description && (
        <div className={styles.toolCallSection}>
          <div className={styles.toolCallSectionTitle}>
            <DocumentTextIcon className={styles.sectionIcon} aria-hidden />
            Description
          </div>
          <div className={styles.scriptDescription}>{input.description}</div>
        </div>
      )}

      {input.code && (
        <div className={styles.toolCallSection}>
          <div className={styles.toolCallSectionTitle}>
            <CodeBracketIcon className={styles.sectionIcon} aria-hidden />
            Code ({codeLines.length} {codeLines.length === 1 ? 'line' : 'lines'}){' '}
            <button
              type="button"
              className={styles.scriptToggle}
              onClick={() => setShowCode((v) => !v)}
              aria-expanded={showCode}
            >
              {showCode ? (
                <EyeSlashIcon className={styles.toggleIcon} aria-hidden />
              ) : (
                <EyeIcon className={styles.toggleIcon} aria-hidden />
              )}
              {showCode ? 'hide' : 'show'}
            </button>
          </div>
          {showCode && <CodeLines lines={codeLines} />}
        </div>
      )}

      <EngineFallbackNotice message={fallback} />

      {logLines.length > 0 && (
        <div className={styles.toolCallSection}>
          <div className={styles.toolCallSectionTitle}>
            <QueueListIcon className={styles.sectionIcon} aria-hidden />
            Logs
          </div>
          <div className={styles.toolCallData}>
            {logLines.join('\n')}
            {omitted > 0 && `\n… ${omitted} more log lines not shown`}
          </div>
        </div>
      )}

      {result && result.text !== '' && (
        <div className={styles.toolCallSection}>
          <div className={styles.toolCallSectionTitle}>
            <ClipboardDocumentCheckIcon className={styles.sectionIcon} aria-hidden />
            Result
          </div>
          <div className={styles.toolCallData}>{result.text}</div>
          {result.truncated && <div className={styles.scriptNote}>{result.note}</div>}
        </div>
      )}

      {error && (
        <div className={styles.toolCallSection}>
          <div className={`${styles.toolCallSectionTitle} ${aborted ? '' : styles.toolCallSectionTitleError}`}>
            {aborted ? (
              <StopCircleIcon className={styles.sectionIcon} aria-hidden />
            ) : (
              <XCircleIcon className={styles.sectionIcon} aria-hidden />
            )}
            {aborted ? 'Aborted' : error.type || 'Error'}
            {error.rule && <span className={styles.toolCallSectionTitleMessage}> · rule: {error.rule}</span>}
            {hasLine && (
              <span className={styles.toolCallSectionTitleMessage}>
                {' '}· line {error.line}{Number.isInteger(error.column) ? `:${error.column}` : ''}
              </span>
            )}
          </div>
          {error.message && <div className={styles.scriptErrorMessage}>{error.message}</div>}
          {frame.length > 0 ? (
            <div className={`${styles.toolCallData} ${styles.scriptCode}`}>
              {frame.map((l) => (
                <div key={l.n}>
                  <div className={`${styles.scriptCodeLine} ${l.failing ? styles.scriptCodeLineFailing : ''}`}>
                    <span className={styles.scriptLineNo}>{l.n}</span>
                    <span className={styles.scriptLineText}>{l.text || ' '}</span>
                  </div>
                  {l.failing && l.column && (
                    <div className={styles.scriptCodeLine}>
                      <span className={styles.scriptLineNo} />
                      <span className={styles.scriptLineText}>{' '.repeat(l.column - 1)}^</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            typeof error.codeFrame === 'string' && error.codeFrame && (
              <div className={styles.toolCallData}>{error.codeFrame}</div>
            )
          )}
          {error.hint && <div className={styles.scriptNote}>Hint: {error.hint}</div>}
          {Array.isArray(out?.undo?.rollbackFailures) && out.undo.rollbackFailures.length > 0 && (
            <div className={styles.scriptNote}>Rollback failed for {out.undo.rollbackFailures.length} shape(s).</div>
          )}
        </div>
      )}

      {stats && (
        <div className={styles.scriptStats}>
          <ChartBarIcon className={styles.sectionIcon} aria-hidden />
          {stats}
        </div>
      )}

      {running && (
        <div className={styles.toolCallEmpty}>
          <ArrowPathIcon className={`${styles.sectionIcon} ${styles.spin}`} aria-hidden />
          Script is running...
        </div>
      )}
    </>
  )
}

export default ScriptCallDetails
