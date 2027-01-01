import { useState } from 'react'
import {
  ChevronRightIcon,
  ArrowPathIcon,
  XCircleIcon,
  ArrowDownTrayIcon,
  ArrowUpTrayIcon,
  RectangleStackIcon,
  UserIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline'
import { getToolById } from '@/stores/toolsStore'
import { getAgentById } from '@/stores/agentsStore'
import { CATEGORY_ICONS, getToolCategory } from '@/components/LeftSidebar/Tools/toolCategories'
import styles from '../ChatMessages.module.css'
import ScriptCallDetails from './ScriptCallDetails'
import PreviewImage from './PreviewImage'
import ExportFileCards from './ExportFileCards'
import GeneratedCodeBlocks from './GeneratedCodeBlocks'
import { normalizeScriptOutput, scriptIntent } from './scriptCallHelpers'
import BuildScreensProgress from './BuildScreensProgress'
import { getStateDisplay } from './stateDisplay'
import { BUILD_SCREENS_ID, SCREEN_CALL } from '@/utils/screenBuild'

/**
 * Filters output to only include success, payload, and error fields
 */
function filterOutputFields(data) {
  if (data === undefined || data === null) {
    return null
  }
  
  try {
    let parsed = data
    
    // If it's a string, try to parse it
    if (typeof data === 'string') {
      try {
        parsed = JSON.parse(data)
      } catch {
        // Not JSON, return as-is
        return data
      }
    }
    
    // If it's an object, filter to only include success, message, payload, and error
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      const filtered = {}
      if ('success' in parsed) filtered.success = parsed.success
      if ('message' in parsed) filtered.message = parsed.message
      if ('payload' in parsed) filtered.payload = parsed.payload
      if ('error' in parsed) filtered.error = parsed.error
      return filtered
    }
    
    // For arrays or other types, return as-is
    return parsed
  } catch {
    return data
  }
}

/**
 * Formats data (input/output) for display.
 * Always shows as JSON for consistency (success, message format for tool outputs).
 */
function formatData(data) {
  if (data === undefined || data === null) {
    return null
  }

  try {
    // If it's already a string, try to parse and re-stringify for pretty print
    if (typeof data === 'string') {
      try {
        const parsed = JSON.parse(data)
        return JSON.stringify(parsed, null, 2)
      } catch {
        // Not JSON, return as-is
        return data
      }
    }
    
    // For objects/arrays, stringify with pretty print
    return JSON.stringify(data, null, 2)
  } catch {
    // Fallback to string representation
    return String(data)
  }
}

/**
 * Icon for the called tool: its category icon (same as Settings → Tools),
 * a person for a sub-agent call, a wrench otherwise.
 */
const CALL_ICONS = { ...CATEGORY_ICONS, agent: UserIcon, other: WrenchScrewdriverIcon }

function getCallIconKey(toolName) {
  const tool = getToolById(toolName)
  const key = tool ? getToolCategory(tool) : getAgentById(toolName) ? 'agent' : getToolCategory({ id: toolName })
  return CALL_ICONS[key] ? key : 'other'
}

/**
 * ToolCallDetails Component
 * Displays a collapsible tool call with input, output, and nested tool calls
 * 
 * @param {Object} props
 * @param {Object} props.toolCall - The tool call object
 * @param {boolean} props.isNested - Whether this is a nested tool call (affects styling)
 */
function ToolCallDetails({ toolCall, isNested = false, hiddenCalls, defaultOpen = false }) {
  const [isExpanded, setIsExpanded] = useState(defaultOpen)
  
  // Filter output to only show success, payload, and error fields
  const filteredOutput = filterOutputFields(toolCall.output)
  const isOutputFailure =
    typeof filteredOutput === 'object' &&
    filteredOutput !== null &&
    filteredOutput.success === false
  const isScript = toolCall.toolName === 'run-script'
  const scriptOutput = isScript ? normalizeScriptOutput(toolCall.output) : null
  // a screen's row of build-screens says which screen it is, where a script says what it does
  const intent = isScript ? scriptIntent(toolCall.input)
    : toolCall.toolName === SCREEN_CALL && toolCall.input?.screen ? { text: toolCall.input.screen } : null
  const effectiveState =
    toolCall.state === 'success' && (isOutputFailure || (scriptOutput && !scriptOutput.success))
      ? 'error'
      : toolCall.state

  // SRS-34 FR-8.9: a stopped screen has not failed, and its row says "Stopped" once
  const isStoppedScreen = toolCall.toolName === SCREEN_CALL && toolCall.output?.payload?.status === 'stopped'
  const stateDisplay = getStateDisplay(effectiveState)
  const stateLabel = isStoppedScreen ? 'Stopped' : stateDisplay.label
  const StateIcon = stateDisplay.Icon
  const CallIcon = CALL_ICONS[getCallIconKey(toolCall.toolName)]
  const formattedInput = formatData(toolCall.input)
  const outputPayload = filteredOutput?.payload
  const formattedPayload = outputPayload != null ? formatData(outputPayload) : null
  const outputMessage = isStoppedScreen ? undefined : filteredOutput?.message ?? filteredOutput?.error
  const hasOutput = outputPayload != null || outputMessage != null
  // SRS-24 FR-10.1: a nested call that has an AI review card is drawn there, not here
  const nestedCalls = (toolCall.toolCalls ?? []).filter((c) => !hiddenCalls?.has(c))
  const hasNestedToolCalls = nestedCalls.length > 0
  const showPreview = (toolCall.toolName === 'render-preview' || (toolCall.toolName === 'look-at' && filteredOutput?.payload?.imageBytes > 0)) && effectiveState === 'success'
  // SRS-10 FR-8: exported files and generated code stay in the browser and show under the row
  const showFiles = (toolCall.toolName === 'export-shapes' || toolCall.toolName === 'export-file') && effectiveState === 'success'
  const showCode = toolCall.toolName === 'generate-code' && effectiveState === 'success'
  
  const toggleExpanded = () => {
    setIsExpanded(!isExpanded)
  }
  
  return (
    <div className={`${styles.toolCallDetailsContainer} ${isNested ? styles.nestedToolCall : ''}`}>
      <div
        className={styles.toolCallHeader}
        onClick={toggleExpanded}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            toggleExpanded()
          }
        }}
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
      >
        <div className={styles.toolCallHeaderLeft}>
          <ChevronRightIcon
            className={`${styles.toolCallExpandIcon} ${isExpanded ? styles.expanded : ''}`}
            aria-hidden
          />
          <CallIcon className={styles.toolCallKindIcon} aria-hidden />
          {/* a screen's row has room for the screen's name only */}
          {!(intent && toolCall.toolName === SCREEN_CALL) && <span className={styles.toolCallName}>{toolCall.toolName}</span>}
          {intent && (
            <span
              className={`${styles.toolCallIntent} ${intent.source === 'fallback' ? styles.toolCallIntentFallback : ''}`}
              title={intent.text}
            >
              {intent.text}
            </span>
          )}
        </div>
        <span className={styles.toolCallStateIcon} style={{ color: stateDisplay.color }} title={stateLabel}>
          <StateIcon className={`${styles.stateSvg} ${stateDisplay.spin ? styles.spin : ''}`} aria-hidden />
          <span className={styles.srOnly}>{stateLabel}</span>
        </span>
      </div>

      {toolCall.toolName === BUILD_SCREENS_ID && <BuildScreensProgress toolCall={toolCall} />}
      {showPreview && <PreviewImage toolCallId={toolCall.toolCallId} />}
      {showFiles && <ExportFileCards toolCallId={toolCall.toolCallId} />}
      {showCode && <GeneratedCodeBlocks toolCallId={toolCall.toolCallId} />}

      {/* SRS-24 FR-12: a closed body is clipped, not removed, so it is made inert */}
      <div className={`${styles.toolCallBody} ${isExpanded ? styles.expanded : ''}`} inert={!isExpanded}>
        <div className={styles.toolCallBodyContent}>
          {isScript && <ScriptCallDetails toolCall={toolCall} state={effectiveState} />}

          {/* Input Section */}
          {!isScript && formattedInput && (
            <div className={styles.toolCallSection}>
              <div className={styles.toolCallSectionTitle}>
                <ArrowDownTrayIcon className={styles.sectionIcon} aria-hidden />
                Input
              </div>
              <div className={styles.toolCallData}>{formattedInput}</div>
            </div>
          )}
          
          {/* Output Section - title with message when present, content = payload only */}
          {!isScript && effectiveState !== 'started' && hasOutput && (
            <div className={styles.toolCallSection}>
              <div className={`${styles.toolCallSectionTitle} ${isOutputFailure ? styles.toolCallSectionTitleError : ''}`}>
                {isOutputFailure ? (
                  <XCircleIcon className={styles.sectionIcon} aria-hidden />
                ) : (
                  <ArrowUpTrayIcon className={styles.sectionIcon} aria-hidden />
                )}
                Output{outputMessage && <span className={styles.toolCallSectionTitleMessage}>: {outputMessage}</span>}
              </div>
              {formattedPayload && (
                <div className={styles.toolCallData}>{formattedPayload}</div>
              )}
            </div>
          )}
          
          {/* Nested Tool Calls Section */}
          {hasNestedToolCalls && (
            <div className={styles.nestedToolCallsContainer}>
              <div className={styles.nestedToolCallLabel}>
                <RectangleStackIcon className={styles.sectionIcon} aria-hidden />
                Nested Tool Calls ({nestedCalls.length})
              </div>
              {nestedCalls.map((nestedCall, index) => (
                <ToolCallDetails
                  key={nestedCall.toolCallId || index}
                  toolCall={nestedCall}
                  hiddenCalls={hiddenCalls}
                  isNested={true}
                />
              ))}
            </div>
          )}
          
          {/* Empty state when tool is still running */}
          {!isScript && effectiveState === 'started' && !hasNestedToolCalls && (
            <div className={styles.toolCallEmpty}>
              <ArrowPathIcon className={`${styles.sectionIcon} ${styles.spin}`} aria-hidden />
              Tool is running...
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default ToolCallDetails

