// E2E-only (compiled into --mode e2e builds only). In-Penpot test harness panel (L3a, WP-T.3).
// Output is large and high contrast, and mirrored into document.title and <pre id="e2e-results">.
import { useCallback, useEffect, useRef, useState } from 'react'
import { runScript } from '@/codeMode/runScript.js'
import { createCommandChannel } from './commandChannel.js'
import { createNewConversation, sendUserMessage } from '@/stores/conversationActionsStore.js'
import { ToolLoopAgent, stepCountIs } from 'ai'
import { $agentsData, buildAgentRuntime, DEFAULT_MAX_STEPS } from '@/stores/agentsStore.js'
import { createModelInstance } from '@/utils/modelUtils'
import { $streamingMessage } from '@/stores/streamingMessageStore.js'
import { $activeConversationMessages } from '@/stores/activeConversationStore.js'
import { CHECKS, GROUPS, listCorpus, checkIdsForName, checksFor, runChecks, createContext, formatText, titleFor, summarize } from './suite.js'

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
  table: { borderCollapse: 'collapse', width: '100%', fontSize: 11, lineHeight: 1.25 },
  td: { border: '1px solid #444', padding: '1px 3px', verticalAlign: 'top', wordBreak: 'break-word' },
  pre: { fontSize: 11, background: '#fff', color: '#000', border: '1px solid #444', padding: 4, whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 220, overflow: 'auto' },
}

export default function E2EPanel() {
  const [rows, setRows] = useState([])
  const [running, setRunning] = useState('')
  const [hidden, setHidden] = useState(false)
  const [note, setNote] = useState('')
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

  const adhocRun = useCallback(async ({ code: src, engine: eng, onError }) => {
    if (busyRef.current) return null
    busyRef.current = true
    setRunning('adhoc')
    setAdhoc('running...')
    try {
      const result = await runScript({ code: src, onError, agentCodeMode: { engine: eng, limits: { timeoutMs: 20000 } } })
      setAdhoc(JSON.stringify(result, null, 2))
      return result
    } catch (e) {
      const msg = `harness error: ${e instanceof Error ? e.message : e}`
      setAdhoc(msg)
      return { success: false, harnessError: msg }
    } finally {
      busyRef.current = false
      setRunning('')
    }
  }, [])
  // Drives the real chat agent (production path: store -> ToolLoopAgent -> tools / run-script).
  const agentRun = useCallback(async ({ prompt, agentId, executionMode }) => {
    if (busyRef.current) return null
    busyRef.current = true
    setRunning('agent-run')
    const started = Date.now()
    try {
      if (executionMode) {
        // E2E override of the agent's execution mode (tools | hybrid | code) on the production runtime builder.
        const data = $agentsData.get()
        const base = data.find((a) => a.id === agentId)
        const { tools, instructions } = buildAgentRuntime({ ...base, executionMode }, { engineAvailable: true })
        const instance = new ToolLoopAgent({ model: createModelInstance(), instructions, tools, stopWhen: stepCountIs(base.maxSteps ?? DEFAULT_MAX_STEPS) })
        $agentsData.set(data.map((a) => (a.id === agentId ? { ...a, executionMode, instance } : a)))
      }
      const seen = new Map()
      const timer = setInterval(() => {
        const tcs = $streamingMessage.get()?.toolCalls || []
        for (const c of tcs) {
          const k = c.id || c.toolCallId
          if (k && !seen.has(k)) seen.set(k, Date.now() - started)
        }
      }, 300)
      await createNewConversation(agentId)
      const before = $activeConversationMessages.get().length
      await sendUserMessage(prompt)
      clearInterval(timer)
      const msgs = $activeConversationMessages.get().slice(before)
      const assistant = msgs.filter((m) => m.role === 'assistant')
      const calls = assistant.flatMap((m) => m.toolCalls || [])
      const brief = (c) => ({ name: c.toolName || c.name || c.id, status: c.status || c.state, error: c.error ? String(c.error).slice(0, 200) : undefined, tMs: seen.get(c.id || c.toolCallId), input: c.input ?? c.args ?? c.arguments, keys: Object.keys(c) })
      const failed = assistant.find((m) => m.errorType)
      return {
        ok: !failed,
        ...(failed ? { errorType: failed.errorType } : {}),
        wallMs: Date.now() - started,
        assistantMessages: assistant.length,
        toolCalls: calls.length,
        calls: calls.slice(0, 80).map(brief),
        lastText: String(assistant[assistant.length - 1]?.content || '').slice(0, 1500),
      }
    } catch (e) {
      return { ok: false, wallMs: Date.now() - started, error: e instanceof Error ? e.message : String(e) }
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
        snapshot: () => rowsRef.current,
        listCorpus,
        checkIdsForName,
        summarize,
        formatText: (r) => formatText(r, `E2E harness build=${BUILD_ID}`),
      },
    })
    channel.start()
    return () => channel.stop()
  }, [runGroups, cleanup, adhocRun, agentRun])

  const s = summarize(rows)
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
        <button style={{ ...S.btn, ...S.btnRun }} disabled={!!running} onClick={() => runGroups('all', GROUPS)}>Run all</button>
        <button style={S.btn} disabled={!!running} onClick={() => runGroups('corpus', ['corpus'])}>Run corpus</button>
        <button style={S.btn} disabled={!!running} onClick={() => runGroups('security', ['security'])}>Run security</button>
        <button style={S.btn} disabled={!!running} onClick={() => runGroups('functional', ['functional'])}>Run functional</button>
        <button style={S.btn} disabled={!!running} onClick={() => runGroups('perf', ['perf'])}>Run perf</button>
        <button style={S.btn} disabled={!!running} onClick={cleanup}>Clean up created shapes</button>
        <button style={S.btn} onClick={() => { stop.current = true }}>Stop after current</button>
        <button style={S.btn} onClick={() => setHidden(true)}>Hide</button>
      </div>
      {note && <div style={{ fontWeight: 700, margin: '4px 0' }}>{note}</div>}

      <div style={{ fontSize: 16, fontWeight: 800, margin: '6px 0', background: s.FAIL ? COLORS.FAIL.bg : COLORS.PASS.bg, padding: 3 }}>
        PASS {s.PASS} | FAIL {s.FAIL} | WARN {s.WARN} | MANUAL {s.MANUAL} | SKIP {s.SKIP} | rows {s.total}
      </div>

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
