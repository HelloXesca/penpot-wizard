// E2E-only (compiled into --mode e2e builds only). In-Penpot test harness panel (L3a, WP-T.3).
// Output is large and high contrast, and mirrored into document.title and <pre id="e2e-results">.
import { useCallback, useEffect, useRef, useState } from 'react'
import { runScript } from '@/codeMode/runScript.js'
import { createCommandChannel } from './commandChannel.js'
import { createNewConversation, sendUserMessage } from '@/stores/conversationActionsStore.js'
import { $agentsData, buildAgentRuntime, createAgentInstance, withSkillTools } from '@/stores/agentsStore.js'
import { $skillOn } from '@/stores/skillsStore.js'
import { setIntelligenceLevel } from '@/stores/settingsStore.js'
import { $usageLedger } from '@/stores/usageStore.js'
import { $beautyLint, $beautyView, checkAgain } from '@/stores/beautyLintStore.js'
import { fixRequest } from '@/utils/beautySuggestions.js'
import { requestCards } from '@/utils/findingGroups.js'
import { sendMessageToPlugin } from '@/utils/pluginUtils.js'
import { SRS34_PROBE } from '@/plugin/e2eSrs34Probe.js'
import { TRIALS_PROBE } from '@/plugin/e2eTrialsProbe.js'
import { isPanelTrial, runPanelTrial } from './panelTrials.js'
import { startMoveLogSink } from './moveDiag.js'
import { searchResultsScript } from './speedPrompts.js'
import { getUiSet, setUiSet } from '@/codeMode/uiHelpers'
import { takeScriptTimings } from './scriptTimings.js'
import { createSpeedStore, lintKeysOf, summarizeRuns } from './speedRecord.js'
import { createAgentRunner, drawFixtureOnEmptySpeedPage } from './agentRun.js'
import { skillFsTools } from '@/assets/tools/skillFsTools.js'
import { $streamingMessage, isUserStopRequested } from '@/stores/streamingMessageStore.js'
import { $activeConversationMessages } from '@/stores/activeConversationStore.js'
import { CHECKS, RUN_ALL_GROUPS, listCorpus, checkIdsForName, checksFor, runChecks, createContext, formatText, titleFor, summarize } from './suite.js'

const BUILD_ID = import.meta.env.VITE_E2E_BUILD_ID || 'unknown-build'

const COLORS = {
  PASS: { bg: '#b8f0c4', fg: '#04230d' },
  FAIL: { bg: '#ff9a9a', fg: '#3a0000' },
  WARN: { bg: '#ffe08a', fg: '#3a2a00' },
  MANUAL: { bg: '#bcd7ff', fg: '#001a3d' },
  SKIP: { bg: '#e2e2e2', fg: '#222' },
  RUN: { bg: '#fff', fg: '#000' },
}

const S = {
  root: { position: 'fixed', inset: 0, zIndex: 99999, overflow: 'auto', background: '#f7f7f2', color: '#111', fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 12, padding: 8, boxSizing: 'border-box' },
  h: { fontSize: 15, fontWeight: 800, margin: '0 0 4px' },
  btn: { fontSize: 13, fontWeight: 700, padding: '6px 9px', margin: '0 4px 4px 0', border: '2px solid #111', background: '#fff', color: '#111', cursor: 'pointer', borderRadius: 4 },
  btnRun: { background: '#ffd84d' },
  say: { background: '#ffd84d', color: '#000', border: '2px solid #000', fontSize: 16, fontWeight: 700, whiteSpace: 'pre-wrap', padding: 6, margin: '4px 0' },
  table: { borderCollapse: 'collapse', width: '100%', fontSize: 11, lineHeight: 1.25 },
  td: { border: '1px solid #444', padding: '1px 3px', verticalAlign: 'top', wordBreak: 'break-word' },
  pre: { fontSize: 11, background: '#fff', color: '#000', border: '1px solid #444', padding: 4, whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 220, overflow: 'auto' },
}

const SRS23_BUTTONS = [
  ['srs23-signals', 'SRS-23 signals (automatic)'],
  ['srs23-reads', 'SRS-23 reads and timings (automatic)'],
  ['srs23-person-local', 'SRS-23 PERSON: edits in this tab'],
  ['srs23-person-remote', 'SRS-23 PERSON: edit from a second tab or account'],
  ['srs23-lib-watch', 'SRS-23 PERSON: library watch (run in the file that uses the library)'],
  ['srs23-lib-writer', 'SRS-23 library writer (run in the library file)'],
]

// SRS-34: the speed runs kept for the summary, and the plugin side of measuring.
const speedStore = createSpeedStore(window.localStorage)

async function probeCall(type) {
  const reply = await sendMessageToPlugin(type, {})
  if (!reply?.success) throw new Error(reply?.message || 'no answer from the plugin')
  return reply.payload
}

/** One step of the trials: in the plugin, or in the panel for the `panel-` steps. */
const trial = ({ timeoutMs = 20000, ...payload }) => isPanelTrial(payload.op) ? runPanelTrial(payload) : sendMessageToPlugin(TRIALS_PROBE, payload, { timeoutMs })
const fileId = async () => (await trial({ op: 'file' }))?.payload?.fileId ?? null

const speedProbe = {
  watch: () => probeCall(SRS34_PROBE.WATCH),
  read: () => probeCall(SRS34_PROBE.READ),
  clear: () => probeCall(SRS34_PROBE.CLEAR),
}

/** A new page check; null when it did not finish, so that an old result is never used. */
async function pageCheck() {
  await checkAgain()
  return $beautyLint.get().status === 'idle' ? $beautyView.get() : null
}

const setupScript = (code) => runScript({ code, agentCodeMode: { engine: 'plugin', limits: { timeoutMs: 20000 } } })

/** The free checks of the measuring (command `speed-spike`). Replies with numbers, names and error types. */
async function speedSpike(step) {
  if (Object.hasOwn(speedProbe, step)) return speedProbe[step]()
  if (step === 'queue') {
    takeScriptTimings()
    await Promise.all([1, 2].map(() => setupScript('await utils.sleep(1000); return 1;')))
    return takeScriptTimings()
  }
  if (step === 'fixture') {
    const drawn = await drawFixtureOnEmptySpeedPage(speedProbe, () => setupScript(searchResultsScript()))
    const view = await pageCheck()
    return {
      drawn: drawn.success,
      errorType: drawn.error?.type ?? null,
      counts: view?.counts ?? null,
      fixTextChars: view ? fixRequest(requestCards(view), 'page').text.length : null,
    }
  }
  throw new Error('step must be watch, read, clear, queue or fixture')
}

export default function E2EPanel() {
  const [rows, setRows] = useState([])
  const [running, setRunning] = useState('')
  const [hidden, setHidden] = useState(false)
  const [note, setNote] = useState('')
  const [lastSpeed, setLastSpeed] = useState(() => speedStore.all().at(-1) ?? null)
  const [code, setCode] = useState("const r = penpot.createRectangle();\nr.name = 'E2E-adhoc';\nreturn { id: r.id };")
  const [engine, setEngine] = useState('plugin')
  const [adhoc, setAdhoc] = useState('')
  const stop = useRef(false)
  const rowsRef = useRef([])
  const busyRef = useRef(false)

  const header = `E2E harness build=${BUILD_ID} ua=${navigator.userAgent.slice(0, 90)}`

  useEffect(() => {
    document.title = titleFor(rows, running ? 'RUN' : 'DONE')
  }, [rows, running])

  const upsert = useCallback((row) => {
    const next = rowsRef.current.filter((r) => r.id !== row.id)
    const idx = rowsRef.current.findIndex((r) => r.id === row.id)
    if (idx >= 0) next.splice(idx, 0, row)
    else next.push(row)
    rowsRef.current = next
    setRows(next)
  }, [])

  const runGroups = useCallback(async (label, groups, { onRow, only } = {}) => {
    if (busyRef.current) return null
    busyRef.current = true
    stop.current = false
    rowsRef.current = []
    setRows([])
    setRunning(label)
    try {
      const list = only ? CHECKS.filter((c) => only.includes(c.id)) : checksFor(groups)
      return await runChecks(list, {
        onRow: (row) => { upsert(row); return onRow?.(row, rowsRef.current) },
        shouldStop: () => stop.current,
        flags: only ? { normalOnly: true } : {},
      })
    } finally {
      busyRef.current = false
      setRunning('')
    }
  }, [upsert])

  const cleanup = useCallback(async () => {
    if (busyRef.current) return null
    busyRef.current = true
    setRunning('cleanup')
    const ctx = createContext()
    try {
      const r = await ctx.cleanup()
      setNote(`cleanup: removed=${r.removed} viaMessages=${r.viaMessages} remaining=${r.left}${r.error ? ' error=' + r.error : ''}`)
      return r
    } catch (e) {
      setNote(`cleanup failed: ${e instanceof Error ? e.message : e}`)
      return { removed: 0, viaMessages: 0, left: null, error: e instanceof Error ? e.message : String(e) }
    } finally {
      ctx.dispose()
      busyRef.current = false
      setRunning('')
    }
  }, [])

  const adhocRun = useCallback(async ({ code: src, engine: eng, onError, ui, dropEmpty }) => {
    if (busyRef.current) return null
    busyRef.current = true
    setRunning('adhoc')
    setAdhoc('running...')
    const setBefore = getUiSet()
    try {
      if (ui) setUiSet(ui) // SRS-34 plan 6.8: free checks of the helpers, no model
      const result = await runScript({ code: src, onError, ui: !!ui, dropEmpty: !!dropEmpty, agentCodeMode: { engine: eng, limits: { timeoutMs: 20000 } } })
      setAdhoc(JSON.stringify(result, null, 2))
      return result
    } catch (e) {
      const msg = `harness error: ${e instanceof Error ? e.message : e}`
      setAdhoc(msg)
      return { success: false, harnessError: msg }
    } finally {
      setUiSet(setBefore)
      busyRef.current = false
      setRunning('')
    }
  }, [])
  // Drives the real chat agent (production path: store -> ToolLoopAgent -> tools / run-script).
  const agentRun = useCallback(async (args) => {
    if (busyRef.current) return null
    busyRef.current = true
    setRunning('agent-run')
    try {
      return await createAgentRunner({
        getAgents: () => $agentsData.get(),
        setAgents: (v) => $agentsData.set(v),
        buildAgentRuntime,
        createAgentInstance,
        withSkillTools,
        fileToolDefs: () => skillFsTools,
        createNewConversation,
        sendUserMessage,
        getStreamingToolCalls: () => $streamingMessage.get()?.toolCalls || [],
        getMessages: () => $activeConversationMessages.get(),
        getSkillOn: () => $skillOn.get(),
        commitSkillOn: (v) => $skillOn.commit(v),
        setLevel: setIntelligenceLevel,
        isUserStopRequested,
        subscribeStreaming: (fn) => $streamingMessage.listen(() => fn()),
        getStreaming: () => $streamingMessage.get(),
        getUsageEntries: () => $usageLedger.get().entries,
        takeScriptTimings,
        probe: speedProbe,
        runSetupScript: setupScript,
        fixRequestText: async () => {
          const view = await pageCheck()
          return view ? fixRequest(requestCards(view), 'page').text : ''
        },
        lintKeys: async () => {
          const view = await pageCheck()
          return view ? lintKeysOf(view) : null
        },
        saveSpeedRun: (record) => {
          speedStore.save(record)
          setLastSpeed(record)
        },
      })(args)
    } finally {
      busyRef.current = false
      setRunning('')
    }
  }, [])
  const runAdhoc = useCallback(() => adhocRun({ code, engine }), [adhocRun, code, engine])

  useEffect(() => {
    const channel = createCommandChannel({
      handlers: {
        runGroups,
        cleanup,
        adhoc: adhocRun,
        agentRun,
        speedSpike,
        trial,
        fileId,
        speedSummary: () => summarizeRuns(speedStore.all()),
        speedClear: () => {
          setLastSpeed(null)
          return speedStore.clear()
        },
        snapshot: () => rowsRef.current,
        listCorpus,
        checkIdsForName,
        summarize,
        formatText: (r) => formatText(r, `E2E harness build=${BUILD_ID}`),
      },
    })
    channel.start()
    // SRS-25 section 7.3: the entries of the log of a move are kept from the start on
    const stopMoveLog = startMoveLogSink()
    return () => {
      stopMoveLog()
      channel.stop()
    }
  }, [runGroups, cleanup, adhocRun, agentRun])

  const s = summarize(rows)
  const live = rows.find((r) => r.status === 'RUN' && r.detail)
  const text = formatText(rows, header)

  if (hidden) {
    return (
      <button style={{ ...S.btn, position: 'fixed', top: 4, right: 4, zIndex: 99999, background: '#ffd84d' }} onClick={() => setHidden(false)}>
        E2E panel
      </button>
    )
  }

  return (
    <div style={S.root} data-testid="e2e-panel">
      <div style={S.h}>E2E harness (L3a) build {BUILD_ID}</div>
      <div style={{ marginBottom: 4 }}>
        {CHECKS.length} checks. Shapes are named E2E-*. {running ? `RUNNING: ${running}` : 'idle'}
      </div>
      <div>
        <button style={{ ...S.btn, ...S.btnRun }} disabled={!!running} onClick={() => runGroups('all', RUN_ALL_GROUPS)}>Run all</button>
        <button style={S.btn} disabled={!!running} onClick={() => runGroups('corpus', ['corpus'])}>Run corpus</button>
        <button style={S.btn} disabled={!!running} onClick={() => runGroups('security', ['security'])}>Run security</button>
        <button style={S.btn} disabled={!!running} onClick={() => runGroups('functional', ['functional'])}>Run functional</button>
        <button style={S.btn} disabled={!!running} onClick={() => runGroups('perf', ['perf'])}>Run perf</button>
        <button style={S.btn} disabled={!!running} onClick={() => runGroups('skills', ['skills'])}>Run skills (S-1, V-1 to V-5)</button>
        <button style={S.btn} disabled={!!running} onClick={() => runGroups('research', ['research'])}>Run research (S-3, 2000 components)</button>
        <button style={S.btn} disabled={!!running} onClick={() => runGroups('research-s1', ['research-s1'])}>Run library read (S-1)</button>
        {SRS23_BUTTONS.map(([group, label]) => (
          <button key={group} style={S.btn} disabled={!!running} onClick={() => runGroups(group, [group])}>{label}</button>
        ))}
        <button style={S.btn} disabled={!!running} onClick={() => runGroups('persist-write', ['persist-write'])}>Write persist probe (S-1, this file)</button>
        <button style={S.btn} disabled={!!running} onClick={cleanup}>Clean up created shapes</button>
        <button style={S.btn} onClick={() => { stop.current = true }}>Stop after current</button>
        <button style={S.btn} onClick={() => setHidden(true)}>Hide</button>
      </div>
      {lastSpeed && <div style={{ margin: '4px 0', wordBreak: 'break-word' }}>last speed record: {JSON.stringify(lastSpeed)}</div>}
      {note && <div style={{ fontWeight: 700, margin: '4px 0' }}>{note}</div>}

      <div style={{ fontSize: 16, fontWeight: 800, margin: '6px 0', background: s.FAIL ? COLORS.FAIL.bg : COLORS.PASS.bg, padding: 3 }}>
        PASS {s.PASS} | FAIL {s.FAIL} | WARN {s.WARN} | MANUAL {s.MANUAL} | SKIP {s.SKIP} | rows {s.total}
      </div>

      {live && (
        <div data-testid="e2e-instructions" style={S.say}>
          <div>DO THIS NOW ({live.id})</div>
          <div>{live.detail}</div>
        </div>
      )}

      <table style={S.table}>
        <thead>
          <tr style={{ background: '#222', color: '#fff' }}>
            {['id', 'AC', 'name', 'result', 'ms', 'detail'].map((h) => <th key={h} style={{ ...S.td, textAlign: 'left' }}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const c = COLORS[r.status] || COLORS.RUN
            return (
              <tr key={r.id}>
                <td style={S.td}>{r.id}</td>
                <td style={S.td}>{r.ac}</td>
                <td style={S.td}>{r.name}</td>
                <td style={{ ...S.td, background: c.bg, color: c.fg, fontWeight: 800 }}>{r.status}</td>
                <td style={S.td}>{r.ms}</td>
                <td style={S.td}>{r.detail}</td>
              </tr>
            )
          })}
        </tbody>
      </table>

      <div style={{ ...S.h, marginTop: 10 }}>Ad-hoc script (real runScript, no model)</div>
      <textarea style={{ width: '100%', height: 110, fontFamily: 'inherit', fontSize: 12, boxSizing: 'border-box', background: '#fff', color: '#000' }} value={code} onChange={(e) => setCode(e.target.value)} />
      <div>
        <select style={S.btn} value={engine} onChange={(e) => setEngine(e.target.value)}>
          <option value="plugin">plugin</option>
          <option value="quickjs">quickjs</option>
        </select>
        <button style={{ ...S.btn, ...S.btnRun }} disabled={!!running} onClick={runAdhoc}>Run</button>
      </div>
      <pre id="e2e-adhoc-result" style={S.pre}>{adhoc}</pre>

      <div style={{ ...S.h, marginTop: 10 }}>Plain-text results (also in document.title)</div>
      <pre id="e2e-results" style={S.pre}>{text}</pre>
    </div>
  )
}
