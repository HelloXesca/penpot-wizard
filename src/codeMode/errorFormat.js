// Model-facing errors for run-script (SRS-3 FR-1.4, NFR-6; plan v2 section 4.3).
//
// Everything the model sees about a failure goes through formatError(): a
// whitelisted object with a type from ERROR_TYPES, a cleaned message, the
// position in the model's own code, a code frame, the failing call and a fixed
// hint. Host stacks, internal error codes (PW_*), file URLs and engine-internal
// fields never pass through.
//
// PUBLIC API
//   ERROR_TYPES                          the 14 run-script error types
//   TYPE_HINTS                           fixed hint per error type
//   RULE_HINTS                           fixed hint per orchestrator-level rule
//   classifyEngineError(err)             engine error { name, ... } -> error type
//   cleanMessage(text)                   strip PW_ codes, stack lines, URLs; cap length
//   buildCodeFrameText(code, line, column, context = 2) -> string | undefined
//   didYouMean(message, { apiFnNames, penpotMembers }) -> string | undefined
//   hintFor({ type, rule, hint, message }, ctx) -> string
//   formatError(input, { code, apiFnNames }) -> RunScriptError

export const ERROR_TYPES = Object.freeze([
  'SyntaxError', 'ScriptRejected', 'ScriptError', 'ApiValidationError', 'ApiCallError',
  'PermissionError', 'LoopBudgetExceeded', 'SyncSliceExceeded', 'Timeout',
  'MemoryLimit', 'LimitExceeded', 'Aborted', 'EngineUnavailable', 'Busy',
]);
const ERROR_TYPE_SET = new Set(ERROR_TYPES);

export const TYPE_HINTS = Object.freeze({
  SyntaxError:
    'Fix the syntax at the marked line. The code is the body of an async function: top-level await and return are allowed, import/export are not.',
  ScriptRejected: 'Rewrite the marked construct; it is not allowed in scripts.',
  ScriptError:
    'Fix the code at the marked line and run again. Shapes created before the error are listed in createdShapeIds: inspect or reuse them instead of recreating them.',
  ApiValidationError:
    'Fix the arguments listed in call.issues (path: message) and call the function again.',
  ApiCallError:
    'The tool rejected the call. Check that every referenced ID exists (use IDs returned by earlier calls) and that values are in range.',
  PermissionError:
    'That member of penpot is not available to scripts. Use the api.* functions or other penpot members.',
  LoopBudgetExceeded:
    'Too many loop iterations or function calls. Check loop exit conditions and recursion, or split the work into several scripts.',
  SyncSliceExceeded:
    'The script ran too long without yielding. Add `await utils.yield()` inside long loops.',
  Timeout:
    'The script exceeded the time limit. Do less work per script; check createdShapeIds and the canvas before retrying.',
  MemoryLimit: 'The script used too much memory. Avoid building huge arrays or strings.',
  LimitExceeded:
    'Too many operations or created shapes in one script. Split the work into several smaller scripts.',
  Aborted:
    'The user cancelled the script. Do not retry unless asked; shapes created before the cancel are listed in createdShapeIds.',
  EngineUnavailable:
    'Script execution is not available right now. Use the classic tools for this step.',
  Busy: 'Another script is still running. Wait for it to finish, then run this script again.',
});

export const RULE_HINTS = Object.freeze({
  'surface-no-penpot':
    'The raw penpot object is not available here. Use the api.* functions instead.',
  'surface-no-api':
    'The api.* functions are not available here. Use the penpot object instead.',
  'code-too-large': 'Split the work into several smaller scripts.',
  'penpot-undid':
    'Read the page before anything else, and use an id from this run only if the page still has it. Do not run the same script again as it is.',
  'penpot-undid-read': 'This script changed nothing.',
});

// Engine error names that are already run-script types, plus aliases.
const NAME_ALIASES = Object.freeze({
  ScriptPermissionError: 'PermissionError',
  InternalError: 'ScriptError',
});

/** Map an engine error ({ name, issues?, call?, code? }) to a run-script error type. */
export function classifyEngineError(err) {
  const name = err && typeof err.name === 'string' ? err.name : '';
  if (name === 'ApiError') {
    const issues = err.issues || (err.call && err.call.issues);
    return Array.isArray(issues) && issues.length > 0 ? 'ApiValidationError' : 'ApiCallError';
  }
  if (ERROR_TYPE_SET.has(name)) return name;
  if (NAME_ALIASES[name]) return NAME_ALIASES[name];
  if (err && err.code === 'PW_PERMISSION_DENIED') return 'PermissionError';
  if (err && err.code === 'PW_LIMIT_EXCEEDED') return 'LimitExceeded';
  return 'ScriptError';
}

const MAX_MESSAGE_CHARS = 1_000;
const STACK_LINE = /^\s*at\s|^\s*[\w$.<>]*@\S+:\d+/;
const URL_RE = /\b(?:https?|blob|file|webpack|chrome-extension|moz-extension):\/\/\S+/g;

/** Clean an error message for the model. Never throws. */
export function cleanMessage(text) {
  let s;
  try {
    s = typeof text === 'string' ? text : text == null ? '' : String(text);
  } catch {
    s = '';
  }
  s = s
    .split(/\r?\n/)
    .filter((l) => !STACK_LINE.test(l))
    .join('\n')
    .replace(/\bPW_[A-Z_]+:\s*/g, '')
    .replace(URL_RE, '<internal>')
    .trim();
  if (s.length > MAX_MESSAGE_CHARS) s = s.slice(0, MAX_MESSAGE_CHARS) + '…';
  return s;
}

/**
 * Text code frame around `line` (1-based) of the model's code, `context` lines each
 * side, with a caret under `column` (1-based). Undefined when the line is unknown.
 *
 *     2 | const a = 1
 *   > 3 | foo(a)
 *       | ^
 *     4 | return a
 */
export function buildCodeFrameText(code, line, column, context = 2) {
  if (typeof code !== 'string' || !Number.isInteger(line) || line < 1) return undefined;
  const lines = code.split(/\r\n|[\n\r\u2028\u2029]/);
  if (line > lines.length) return undefined;
  const from = Math.max(1, line - context);
  const to = Math.min(lines.length, line + context);
  const width = String(to).length;
  const out = [];
  for (let n = from; n <= to; n += 1) {
    const text = lines[n - 1].length > 200 ? lines[n - 1].slice(0, 200) + '…' : lines[n - 1];
    out.push(`${n === line ? '>' : ' '} ${String(n).padStart(width)} | ${text}`);
    if (n === line && Number.isInteger(column) && column >= 1 && column <= text.length + 1) {
      const pad = text.slice(0, column - 1).replace(/[^\t]/g, ' ');
      out.push(`  ${' '.repeat(width)} | ${pad}^`);
    }
  }
  return out.join('\n');
}

// Common members of the raw penpot object, for "did you mean" on penpot.* typos.
export const PENPOT_MEMBERS = Object.freeze([
  'createRectangle', 'createEllipse', 'createPath', 'createBoard', 'createText',
  'createShapeFromSvg', 'createBoolean', 'group', 'ungroup', 'currentPage', 'currentFile',
  'selection', 'library', 'fonts', 'viewport', 'root', 'generateStyle', 'generateMarkup',
]);

function editDistance(a, b) {
  if (a === b) return 0;
  const al = a.length;
  const bl = b.length;
  if (!al) return bl;
  if (!bl) return al;
  let prev = Array.from({ length: bl + 1 }, (_, i) => i);
  for (let i = 1; i <= al; i += 1) {
    const cur = [i];
    for (let j = 1; j <= bl; j += 1) {
      const cost = a[i - 1].toLowerCase() === b[j - 1].toLowerCase() ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[bl];
}

function closest(name, candidates) {
  let best;
  let bestD = Infinity;
  for (const c of candidates) {
    if (typeof c !== 'string' || c === name) continue;
    const d = editDistance(name, c);
    if (d < bestD) {
      best = c;
      bestD = d;
    }
  }
  const allowed = Math.max(2, Math.floor(name.length / 3));
  return bestD <= allowed ? best : undefined;
}

const NOT_A_FUNCTION = /\b(api|penpot)\.([A-Za-z_$][\w$]*) is not a function/;

/** "Did you mean api.createRectangle?" for a TypeError on a misspelled api/penpot member. */
export function didYouMean(message, { apiFnNames = [], penpotMembers = PENPOT_MEMBERS } = {}) {
  if (typeof message !== 'string') return undefined;
  const m = NOT_A_FUNCTION.exec(message);
  if (!m) return undefined;
  const [, obj, name] = m;
  const suggestion = closest(name, obj === 'api' ? apiFnNames : penpotMembers);
  return suggestion ? `Did you mean ${obj}.${suggestion}?` : undefined;
}

// SRS-38 FR-1.2: a refused detach or flatten. api.* refuses these too, so no hint may send the agent there.
const UNMAKING = /was not (detached|flattened):/;
const UNMAKING_HINT = 'Do not try this another way: work on a copy of the component, or ask the user.';

/** The fixed hint for an error (rule hint first, then type hint), plus "did you mean". */
export function hintFor({ type, rule, hint, message } = {}, ctx = {}) {
  const base =
    (rule?.startsWith('penpot-undid') && RULE_HINTS[rule]) ||
    (UNMAKING.test(message) && UNMAKING_HINT) ||
    (rule && RULE_HINTS[rule]) ||
    (rule && typeof hint === 'string' && hint) ||
    TYPE_HINTS[type] ||
    TYPE_HINTS.ScriptError;
  const dym = type === 'ScriptError' ? didYouMean(message, ctx) : undefined;
  return dym ? `${dym} ${base}` : base;
}

const posInt = (v) => (Number.isInteger(v) && v >= 1 ? v : undefined);

function jsonSafe(value, maxChars) {
  try {
    const text = JSON.stringify(value);
    if (text === undefined || text.length > maxChars) return undefined;
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function formatIssues(issues) {
  if (!Array.isArray(issues)) return undefined;
  const out = issues.slice(0, 20).map((i) => {
    const issue = {
      path: Array.isArray(i?.path) ? i.path.map(String).join('.') : String(i?.path ?? ''),
      message: cleanMessage(i?.message),
    };
    if (i && i.expected !== undefined) issue.expected = String(i.expected);
    return issue;
  });
  return out.length ? out : undefined;
}

function formatCall(input) {
  const src = input.call && typeof input.call === 'object' ? input.call : {};
  const fn = typeof src.fn === 'string' ? src.fn : typeof input.fn === 'string' ? input.fn : undefined;
  const issues = formatIssues(src.issues || input.issues);
  if (!fn && !issues) return undefined;
  const call = {};
  if (fn) call.fn = fn;
  if (Number.isInteger(src.index)) call.index = src.index;
  if (src.args !== undefined) {
    const args = jsonSafe(src.args, 1_000);
    if (args !== undefined) call.args = args;
  }
  if (issues) call.issues = issues;
  return call;
}

/**
 * Model-facing error. `input` is an engine error ({ name, message, ... }), a
 * PrepareScriptError ({ type, message, line, column, rule, hint }) or an
 * orchestrator error ({ type, message }). Never throws.
 */
export function formatError(input, { code, apiFnNames } = {}) {
  try {
    const src = input && typeof input === 'object' ? input : { message: input };
    const type = ERROR_TYPE_SET.has(src.type) ? src.type : classifyEngineError(src);
    let message = cleanMessage(src.message) || type;
    // keep the JS error class for generic script errors: "TypeError: x is not a function"
    // (the plugin runner reports it as `originalName` next to name 'ScriptError')
    const jsName = typeof src.originalName === 'string' ? src.originalName : src.name;
    if (type === 'ScriptError' && typeof jsName === 'string' && /^[A-Za-z]*Error$/.test(jsName)
      && jsName !== 'Error' && !message.startsWith(jsName)) {
      message = `${jsName}: ${message}`;
    }
    const out = { type, message };
    const line = posInt(src.line);
    const column = posInt(src.column);
    if (line) out.line = line;
    if (line && column) out.column = column;
    const frame = line ? buildCodeFrameText(code, line, column) : undefined;
    if (frame) out.codeFrame = frame;
    if (typeof src.rule === 'string') out.rule = src.rule;
    const call = formatCall(src);
    if (call) out.call = call;
    out.hint = hintFor({ type, rule: out.rule, hint: src.hint, message }, { apiFnNames });
    return out;
  } catch {
    return { type: 'ScriptError', message: 'The script failed.', hint: TYPE_HINTS.ScriptError };
  }
}
