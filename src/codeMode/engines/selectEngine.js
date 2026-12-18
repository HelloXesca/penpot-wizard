// Engine registry and selection (SRS-3 FR-7.3, AC-9; plan v2 sections 3.3 and 4.4).
//
// Engines implement: { id, prepareMode?: 'instrument' | 'lint', probe(), run(opts) }.
// The plugin engine is registered by default (runScript.js); M2's QuickJS engine
// plugs in with registerEngine(quickjsEngine).
//
// Selection matrix (agentCodeMode.engine):
//   'plugin'  -> plugin if its probe is ok, else EngineUnavailable (no fallback)
//   'quickjs' -> quickjs if registered and its probe is ok, else EngineUnavailable
//   'auto'    -> plugin if ok; else quickjs if registered and ok, with
//                fallback { from: 'plugin', to: 'quickjs', reason }; else
//                EngineUnavailable (status records a fallback to 'classic')
//
// Probes are cached per registry: an ok probe until invalidate(id); a failed
// probe for PROBE_RETRY_MS.

import { PROBE_RETRY_MS } from '../config.js';
import { recordProbe, recordFallback } from '../status.js';

export const ENGINE_ORDER = Object.freeze(['plugin', 'quickjs']);

export function createEngineRegistry({ now = () => Date.now(), retryMs = PROBE_RETRY_MS, onProbe = recordProbe, onFallback = recordFallback } = {}) {
  const engines = new Map();
  const cache = new Map(); // id -> { result, at }
  const inflight = new Map(); // id -> Promise

  function register(engine) {
    if (!engine || typeof engine.id !== 'string' || typeof engine.run !== 'function' || typeof engine.probe !== 'function') {
      throw new TypeError('registerEngine: engine needs id, probe() and run()');
    }
    engines.set(engine.id, engine);
    cache.delete(engine.id);
    return () => {
      if (engines.get(engine.id) === engine) engines.delete(engine.id);
      cache.delete(engine.id);
    };
  }

  function invalidate(id) {
    if (id === undefined) cache.clear();
    else cache.delete(id);
  }

  async function probe(id) {
    const engine = engines.get(id);
    if (!engine) return { ok: false, reason: `${id} engine is not installed` };
    const hit = cache.get(id);
    if (hit && (hit.result.ok || now() - hit.at < retryMs)) return hit.result;
    if (inflight.has(id)) return inflight.get(id);
    const p = (async () => {
      let result;
      try {
        const r = await engine.probe();
        result = r && typeof r === 'object' ? { ...r, ok: r.ok === true } : { ok: false, reason: 'probe returned nothing' };
      } catch (err) {
        result = { ok: false, reason: err instanceof Error ? err.message : String(err) };
      }
      if (!result.ok && !result.reason) result.reason = `${id} engine is not available`;
      cache.set(id, { result, at: now() });
      try {
        onProbe?.(id, result, now());
      } catch {
        // status is best-effort
      }
      return result;
    })();
    inflight.set(id, p);
    try {
      return await p;
    } finally {
      inflight.delete(id);
    }
  }

  /**
   * @returns {Promise<{ ok: true, engine, fallback? } | { ok: false, error: { type: 'EngineUnavailable', message }, reasons }>}
   */
  async function select(preference = 'auto') {
    const pref = preference === 'plugin' || preference === 'quickjs' ? preference : 'auto';
    const candidates = pref === 'auto' ? ENGINE_ORDER : [pref];
    const reasons = {};
    for (const id of candidates) {
      const r = await probe(id);
      if (r.ok) {
        const out = { ok: true, engine: engines.get(id) };
        if (pref === 'auto' && id !== ENGINE_ORDER[0]) {
          out.fallback = { from: ENGINE_ORDER[0], to: id, reason: reasons[ENGINE_ORDER[0]] };
          try {
            onFallback?.(out.fallback, now());
          } catch {
            // best-effort
          }
        }
        return out;
      }
      reasons[id] = r.reason;
    }
    if (pref === 'auto') {
      try {
        onFallback?.({ from: ENGINE_ORDER[0], to: 'classic', reason: reasons[ENGINE_ORDER[0]] }, now());
      } catch {
        // best-effort
      }
    }
    const detail = Object.entries(reasons).map(([id, why]) => `${id}: ${why}`).join('; ');
    return {
      ok: false,
      reasons,
      error: {
        type: 'EngineUnavailable',
        message: `No script engine is available${pref === 'auto' ? '' : ` (engine '${pref}' requested)`}${detail ? ` (${detail})` : ''}.`,
      },
    };
  }

  return { register, invalidate, probe, select, get: (id) => engines.get(id), ids: () => [...engines.keys()] };
}

// Default registry used by runScript when no engines are injected.
export const defaultRegistry = createEngineRegistry();

/** Plug an engine (e.g. M2's quickjs engine) into the default registry. Returns an unregister function. */
export function registerEngine(engine) {
  return defaultRegistry.register(engine);
}

export function selectEngine(preference, registry = defaultRegistry) {
  return registry.select(preference);
}
