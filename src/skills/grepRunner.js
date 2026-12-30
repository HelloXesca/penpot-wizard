/**
 * Grep runner for the grep tool (SRS-8 FR-6.3). The tool receives a runner as a dependency;
 * tests inject their own.
 *
 * In the plugin, each search runs in a new Web Worker that is terminated after `timeoutMs`.
 * If a Worker cannot be created, the search falls back to literal text on the main thread.
 */
import { grepFiles } from './grep.js';

export const GREP_TIMEOUT_MS = 1000;
export const LITERAL_NOTICE = "Regular expressions aren't available here; searched for the exact text.";
export const TIMEOUT_ERROR = 'The search took too long. Use a simpler pattern or a narrower path.';

/** Runner that searches literal text on the calling thread. Never runs a user regex. */
export const literalRunner = {
  async search(req) {
    const r = grepFiles({ ...req, literal: true });
    return r.ok ? { ...r, notice: LITERAL_NOTICE } : r;
  },
};

/**
 * @param {{ createWorker?: () => Worker, timeoutMs?: number }} [opts]
 */
export function createWorkerRunner({ createWorker = defaultCreateWorker, timeoutMs = GREP_TIMEOUT_MS } = {}) {
  return {
    search(req) {
      let worker;
      try {
        worker = createWorker();
      } catch {
        worker = null;
      }
      if (!worker) return literalRunner.search(req);
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          worker.terminate();
          resolve({ ok: false, error: TIMEOUT_ERROR });
        }, timeoutMs);
        worker.onmessage = (e) => {
          clearTimeout(timer);
          worker.terminate();
          resolve(e.data);
        };
        worker.onerror = (e) => {
          clearTimeout(timer);
          worker.terminate();
          resolve({ ok: false, error: `The search failed: ${e?.message || 'worker error'}` });
        };
        worker.postMessage({ ...req, literal: false });
      });
    },
  };
}

function defaultCreateWorker() {
  if (typeof Worker === 'undefined') return null;
  return new Worker(new URL('./grepWorker.js', import.meta.url), { type: 'module' });
}

let defaultRunner = null;
export function getDefaultGrepRunner() {
  if (!defaultRunner) defaultRunner = createWorkerRunner();
  return defaultRunner;
}
