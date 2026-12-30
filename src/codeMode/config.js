// Code-mode limits and per-agent config (SRS-3 FR-4.2, plan v2 sections 4.2 and 4.7).
//
// PUBLIC API
//   DEFAULT_LIMITS                 plan 4.2 defaults (frozen)
//   LIMIT_BOUNDS                   [min, max] each override is clamped to
//   resolveLimits(overrides?)      -> frozen limits: defaults merged with the
//                                  numeric, clamped overrides; unknown keys and
//                                  non-numbers are ignored
//   resolveCodeModeConfig(agentCodeMode?) -> { engine, surface, apiToolIds?, apiGroups?, limits }
//   ENGINE_PREFERENCES, SURFACES, MUTEX_WAIT_MS, SCRIPT_RUN_GRACE_MS, MAX_CREATED_IDS, ...

export const DEFAULT_LIMITS = Object.freeze({
  timeoutMs: 60_000,
  maxSyncSliceMs: 5_000, // longest stretch without yielding (B: tab frozen at most this long)
  yieldEveryMs: 50, // B: y() yields to the event loop past this
  maxIterations: 2_000_000, // B: loop + function-entry counter
  maxOps: 500, // facade calls + intercepted penpot creates
  maxCreatedShapes: 300,
  memoryBytes: 64 * 1024 * 1024, // quickjs engine only
  maxCodeBytes: 64 * 1024,
  maxLogLines: 200,
  maxLogBytes: 8 * 1024,
  maxResultBytes: 16 * 1024,
  maxSleepMs: 5_000,
});

// Hard bounds for per-agent overrides. An agent may lower any limit; raising is
// capped so a misconfigured agent cannot disable a budget (Quint capRespected).
export const LIMIT_BOUNDS = Object.freeze({
  timeoutMs: [1_000, 300_000],
  maxSyncSliceMs: [100, 10_000],
  yieldEveryMs: [5, 1_000],
  maxIterations: [1_000, 20_000_000],
  maxOps: [1, 5_000],
  maxCreatedShapes: [1, 3_000],
  memoryBytes: [8 * 1024 * 1024, 256 * 1024 * 1024],
  maxCodeBytes: [1_024, 256 * 1024],
  maxLogLines: [0, 1_000],
  maxLogBytes: [0, 64 * 1024],
  maxResultBytes: [256, 64 * 1024],
  maxSleepMs: [0, 30_000],
});

export const ENGINE_PREFERENCES = Object.freeze(['auto', 'plugin', 'quickjs']);
export const SURFACES = Object.freeze(['both', 'api', 'penpot']);

/** UI mutex: how long a run-script call waits for the previous one before `Busy`. */
export const MUTEX_WAIT_MS = 5_000;
/**
 * SCRIPT_RUN reply timeout = limits.timeoutMs + this (plan 4.5): layout wait 10 s, api calls still in flight 2 s,
 * layout wait after a script that wrote 3 s (SRS-3 FR-4.12), save wait 30 s, and 5 s margin.
 */
export const SCRIPT_RUN_GRACE_MS = 50_000;
/** SCRIPT_CAPS reply timeout. */
export const PROBE_TIMEOUT_MS = 5_000;
/** How long a failed engine probe is cached before it is retried. */
export const PROBE_RETRY_MS = 30_000;
/** After a user abort, how long to wait for the plugin's reply beyond maxSyncSliceMs. */
export const ABORT_GRACE_MS = 5_000;
/** createdShapeIds in the result are capped at this many (plan 4.3). */
export const MAX_CREATED_IDS = 200;
/** Characters of the JSON text kept in `result.preview` when the result is truncated. */
export const RESULT_PREVIEW_CHARS = 2_048;
/** One log line is cut at this many characters. */
export const MAX_LOG_LINE_CHARS = 1_000;

const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));

export function resolveLimits(overrides) {
  const out = { ...DEFAULT_LIMITS };
  if (overrides && typeof overrides === 'object') {
    for (const key of Object.keys(DEFAULT_LIMITS)) {
      const v = overrides[key];
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      out[key] = Math.round(clamp(v, LIMIT_BOUNDS[key]));
    }
  }
  return Object.freeze(out);
}

const stringList = (v) =>
  Array.isArray(v) ? v.filter((s) => typeof s === 'string' && s.length > 0) : undefined;

export function resolveCodeModeConfig(agentCodeMode) {
  const cm = agentCodeMode && typeof agentCodeMode === 'object' ? agentCodeMode : {};
  const engine = ENGINE_PREFERENCES.includes(cm.engine) ? cm.engine : 'auto';
  const surface = SURFACES.includes(cm.surface) ? cm.surface : 'both';
  const config = { engine, surface, limits: resolveLimits(cm.limits) };
  const apiToolIds = stringList(cm.apiToolIds);
  const apiGroups = stringList(cm.apiGroups);
  if (apiToolIds) config.apiToolIds = apiToolIds;
  if (apiGroups) config.apiGroups = apiGroups;
  return config;
}
