---
name: quickjs-sandbox
description: Run untrusted agent-written JS in a QuickJS WebAssembly sandbox with quickjs-emscripten (SRS-3 Option A). Use when implementing or debugging the sandbox engine, host functions, promises across the boundary, memory limits, interrupts or handle disposal.
---

# quickjs-emscripten sandbox (SRS-3 Option A)

Reference implementation: `runQuickJs` in `src/spike/SpikePanel.jsx`. Findings S8-S10 in `.gluecharm/docs/srs/srs-3.md`.

## Setup that works in Penpot
- Package `quickjs-emscripten` with the **single-file sync** variant `@jitl/quickjs-singlefile-mjs-release-sync` (WASM embedded, ~1.3 MB, ~30 ms load, instantiation allowed in the plugin iframe).
- **Do not use the asyncify build**: it crashes (`memory access out of bounds`) when a host call is awaited inside JS `await` (S9).
- Lazy-load it (dynamic `import()`), only on first code-mode use (NFR-3). Cache the module promise.
- `const mod = await newQuickJSWASMModule(variant)`; per script: `mod.newRuntime()`, then `runtime.newContext()`.

## Limits
- `runtime.setMemoryLimit(bytes)` (default 64 MB per FR-4.2).
- `runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + timeoutMs))`. For user cancel, use a handler that also checks an abort flag. An infinite loop is interrupted (verified S8).
- Cap host calls, created shapes, log size and result size in the host function wrappers.

## Async host calls (the working pattern)
Host function returns a QuickJS promise and settles it later:
```js
const fn = vm.newFunction('name', (argH) => {
  const d = vm.newPromise();
  hostWork(vm.dump(argH)).then(
    (v) => { const h = toHandle(v); d.resolve(h); h.dispose(); },
    (e) => { const h = vm.newError(String(e?.message ?? e)); d.reject(h); h.dispose(); },
  ).finally(() => { runtime.executePendingJobs(); });
  return d.handle;
});
```
Run the script as an async IIFE, `vm.resolvePromise(handle)`, call `runtime.executePendingJobs()` after each settle, then await.

## Handle hygiene (S10, mandatory)
- Dispose every handle you create: functions after `setProp`, deferred promises, result handles, the promise handle. Any leak makes `runtime.dispose()` abort (`list_empty(&rt->gc_obj_list)`).
- Dispose order: values, then `vm.dispose()`, then `runtime.dispose()`, in a `finally`.
- Never pass host objects in: only JSON values via `vm.dump` / `JSON.stringify` + `evalCode`.

## Checklist before merging engine changes
- Infinite loop test and memory-bomb test both terminate (AC-4).
- `fetch`, `window`, `document`, `localStorage` are `undefined` in the VM.
- Failed init triggers the classic-mode fallback (FR-7.3, AC-9).
