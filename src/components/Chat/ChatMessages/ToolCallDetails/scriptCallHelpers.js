// Pure helpers for rendering `run-script` tool calls (contract: SRS-3 plan v2, section 4.3).

export const MAX_RESULT_CHARS = 4000
export const MAX_LOG_LINES = 200

function tryParse(value) {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
}

/** Parse streamed/partial tool input. Never throws. */
export function normalizeScriptInput(input) {
  const parsed = tryParse(input)
  const obj = parsed && typeof parsed === 'object' ? parsed : {}
  return {
    code: typeof obj.code === 'string' ? obj.code : '',
    description: typeof obj.description === 'string' ? obj.description : '',
    onError: obj.onError === 'rollback' || obj.onError === 'keep' ? obj.onError : undefined,
  }
}

const looksLikeOutcome = (o) =>
  o && typeof o === 'object' && ('stats' in o || 'engine' in o || 'logs' in o || 'createdShapeIds' in o || 'undo' in o)

/**
 * Locate the run-script outcome in a tool output. Accepts the raw outcome, a JSON string,
 * or the generic `{ success, message, payload }` wrapper. Returns null while running / unusable.
 */
export function normalizeScriptOutput(output) {
  let o = tryParse(output)
  if (!o || typeof o !== 'object') return null
  if (!looksLikeOutcome(o) && looksLikeOutcome(tryParse(o.payload))) o = tryParse(o.payload)
  if (!looksLikeOutcome(o) && !o.error && typeof o.success !== 'boolean') return null
  let error = o.error
  if (typeof error === 'string') error = { type: 'ScriptError', message: error }
  if (error && typeof error !== 'object') error = { type: 'ScriptError', message: String(error) }
  return {
    success: o.success === true,
    engine: typeof o.engine === 'string' ? o.engine : undefined,
    result: o.result,
    logs: Array.isArray(o.logs) ? o.logs.map((l) => (typeof l === 'string' ? l : safeStringify(l))) : [],
    error: error || undefined,
    createdShapeIds: Array.isArray(o.createdShapeIds) ? o.createdShapeIds : [],
    stats: o.stats && typeof o.stats === 'object' ? o.stats : {},
    undo: o.undo && typeof o.undo === 'object' ? o.undo : undefined,
    saved: o.saved,
    fallback: o.fallback && typeof o.fallback === 'object' ? o.fallback : undefined,
  }
}

function safeStringify(v, space) {
  try {
    const s = JSON.stringify(v, null, space)
    return s === undefined ? String(v) : s
  } catch {
    return String(v)
  }
}

/** Lines with 1-based numbers, plus which one (if any) is the failing line. */
export function numberLines(code, failingLine) {
  const lines = String(code ?? '').split('\n')
  return lines.map((text, i) => ({ n: i + 1, text, failing: failingLine === i + 1 }))
}

/**
 * Code frame around the failing line (context lines each side). Returns [] when line info is missing or out of range.
 */
export function buildCodeFrame(code, line, column, context = 2) {
  if (!Number.isInteger(line) || line < 1) return []
  const lines = String(code ?? '').split('\n')
  if (line > lines.length) return []
  const from = Math.max(1, line - context)
  const to = Math.min(lines.length, line + context)
  const out = []
  for (let n = from; n <= to; n++) {
    out.push({
      n,
      text: lines[n - 1],
      failing: n === line,
      column: n === line && Number.isInteger(column) && column > 0 ? column : undefined,
    })
  }
  return out
}

/** Pretty JSON of the result, truncated with a note. Handles `{ truncated: true, bytes, preview }`. */
export function truncateResult(result, max = MAX_RESULT_CHARS) {
  if (result === undefined) return { text: '', truncated: false, note: '' }
  if (result && typeof result === 'object' && result.truncated === true) {
    const preview = typeof result.preview === 'string' ? result.preview : safeStringify(result.preview, 2)
    return {
      text: preview ?? '',
      truncated: true,
      note: `Result truncated by the engine${Number.isFinite(result.bytes) ? ` (${result.bytes} bytes)` : ''}`,
    }
  }
  const full = typeof result === 'string' ? result : safeStringify(result, 2)
  if (full.length <= max) return { text: full, truncated: false, note: '' }
  return {
    text: full.slice(0, max),
    truncated: true,
    note: `Truncated: showing ${max} of ${full.length} characters`,
  }
}

export function truncateLogs(logs, max = MAX_LOG_LINES) {
  const list = Array.isArray(logs) ? logs : []
  if (list.length <= max) return { lines: list, omitted: 0 }
  return { lines: list.slice(0, max), omitted: list.length - max }
}

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`
}

/** "plugin engine · 51 ops · 50 shapes · 587 ms · one undo step · saved" */
export function formatStats(out) {
  if (!out) return ''
  const parts = []
  if (out.engine) parts.push(`${out.engine} engine`)
  const s = out.stats || {}
  if (Number.isFinite(s.ops)) parts.push(plural(s.ops, 'op', 'ops'))
  const shapes = Number.isFinite(s.createdCount) ? s.createdCount : out.createdShapeIds?.length
  if (Number.isFinite(shapes) && shapes > 0) parts.push(plural(shapes, 'shape', 'shapes'))
  if (Number.isFinite(s.durationMs)) parts.push(`${Math.round(s.durationMs)} ms`)
  if (out.undo) {
    if (out.undo.rolledBack) parts.push('rolled back')
    else if (out.undo.grouped) parts.push('one undo step')
  }
  if (out.saved === true) parts.push('saved')
  else if (out.saved === 'timeout') parts.push('save timed out')
  else if (out.saved === false) parts.push('not saved')
  return parts.join(' · ')
}

/**
 * Engine fallback notice, or null. Uses `fallback: { from, to, reason }` if the orchestrator provides it,
 * otherwise infers a plugin -> quickjs fallback from `fallbackFrom`.
 */
export function getFallbackNotice(out) {
  if (!out) return null
  const f = out.fallback
  if (f && (f.from || f.to)) {
    const reason = f.reason ? ` (${f.reason})` : ''
    return `Engine fell back from ${f.from || 'unknown'} to ${f.to || out.engine || 'unknown'}${reason}.`
  }
  return null
}

export function isAborted(out) {
  return out?.error?.type === 'Aborted'
}
