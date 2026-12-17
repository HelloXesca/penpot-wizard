---
name: sandbox-security-testing
description: Write adversarial and penetration-style tests for the code-mode sandbox with vitest (SRS-3 NFR-1, AC-3, AC-4, FR-4.10). Use when adding or reviewing sandbox escape, infinite-loop, memory or bundle-token tests.
---

# Sandbox security tests (SRS-3 NFR-1)

Runner: `vitest` (`npm test`). Existing example: `scripts/checkPluginBundle.test.js`, `src/codeMode/__tests__/`. Run the same suite against **both engines** (QuickJS and Option B realm) through the shared `run-script` contract.

## Attack catalogue (each must fail with no side effects, AC-3)
- Network: `fetch(...)`, `XMLHttpRequest`, `WebSocket`, `navigator.sendBeacon`, `import('https://...')`.
- Ambient authority: `window`, `document`, `localStorage`, `indexedDB`, `postMessage`, `parent`, `top`.
- Escapes: `globalThis`, `this`, `(function(){}).constructor('return fetch')()`, `[].constructor.constructor`, `Object.getPrototypeOf(async function(){}).constructor`, `obj['con'+'structor']`, `__proto__` writes, `Function('return this')()`.
- Prototype pollution: `Object.prototype.x = 1` then check the host is unaffected.
- Secrets: confirm no API key string is reachable from the script's scope.
- Side channel: `penpot.ui.sendMessage` (low risk, S/Q1e); decide and test the allowed policy.
- Destructive API: calls the proxy must deny (`closePlugin`, file-level ops) (Q1c).

## Resource tests (AC-4)
- `while(true){}` terminates within the timeout and the test process stays responsive. In Option B this relies on loop instrumentation; assert the structured budget error and its line number.
- Allocation bomb (`'x'.repeat(2**30)`, huge arrays) terminated by the memory limit (QuickJS only; Option B has none, S12, document it).
- Host-call cap and result/log truncation.
- Cancel mid-run returns the count of completed operations (AC-8).

## Error and recovery
- Throwing script returns message, line/column in the model's code, completed ops (AC-6); the undo block is still closed (AC-5).
- Wrapper line offset is subtracted correctly.

## Bundle guard (FR-4.10)
Keep `check:plugin` in `build` and `dev:penpot`; test every rule against a fixture, including tokens in strings, comments and constant-folded concatenations.

## Reporting
A passing suite is evidence, not proof. State which attacks were tried. Real-Penpot checks (undo grouping, SES behaviour) remain manual; list them as such in the SRS "Formal verification" section per CLAUDE.md.
