# SRS-3 spike reference copies

The spike harness (src/spike/, src/plugin/spikeHandlers.js) was removed in WP-1.0. These are the preserved references.

- `SpikePanel.reference.jsx` - the spike UI panel. Contains `runQuickJs(code, { timeoutMs, memoryMb })`: loads the sync QuickJS variant, sets memory limit and interrupt deadline, installs `console.log` and a promise-returning host function (`drawShape`), wraps the script in an async IIFE, resolves via `vm.resolvePromise` + `runtime.executePendingJobs()`, then disposes everything.
- `spikeHandlers.reference.js` - plugin-side handlers (SPIKE_PROBE/RUN/EXEC/HARDEN) used to run strategies and hardening probes inside Penpot's SES realm.
- `instrument-prototype.js` - acorn/acorn-walk/magic-string pre-scan and loop/function budget instrumentation prototype (Option B).
- `suites.mjs`, `node-test.mjs`, `results-json/`, `optionB-verification-log.md` - Node-side suites and recorded results.

## Working QuickJS pattern

- Use the SYNC build (`@jitl/quickjs-singlefile-mjs-release-sync`). The asyncify build crashes when host calls happen inside JS `await`.
- Host functions return a QuickJS promise (`vm.newPromise()`); resolve/reject it from the host's async work, then call `runtime.executePendingJobs()`.
- Dispose ALL handles (function handles, deferred, result values, vm, runtime).

## Probe list (sandbox globals, run with 1500 ms interrupt deadline)

fetch: `typeof fetch`; window: `typeof window`; document: `typeof document`; localStorage: `typeof localStorage`; globalThisKeys: `Object.getOwnPropertyNames(globalThis).slice(0,40).join(",")`; infiniteLoop: `while(true){}` (must be interrupted).
