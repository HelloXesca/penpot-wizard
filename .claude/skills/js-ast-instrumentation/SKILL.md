---
name: js-ast-instrumentation
description: Parse, validate and instrument agent-written JavaScript with acorn, acorn-walk and magic-string (SRS-3 Option B pre-scan). Use when changing the deny-list, loop/function budget counters, error line mapping, or anything in src/spike/instrument.js or its successor under src/codeMode/.
---

# AST pre-scan and instrumentation (SRS-3 FR-4.8, FR-4.9)

Prototype: `src/spike/instrument.js`. For Option B this is part of the security boundary, not defence in depth (S12: no timeout or memory cap on the main thread).

## Parse
`acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'script', allowAwaitOutsideFunction: true, allowReturnOutsideFunction: true, locations: true })`. Syntax errors become a structured rejection with `loc` so the model can self-correct (NFR-6).

## Reject (deny-list)
- Identifiers: `eval`, `Function`, `globalThis`, `Compartment`, `lockdown`, `harden`, `fetch`, `XMLHttpRequest`, `WebSocket`, `importScripts`, `Worker`, `setTimeout`, `setInterval`, `queueMicrotask`, `Reflect`, `Proxy`, `WebAssembly`, `self`, `window`, `document`.
- Member names (non-computed AND computed string literals): `constructor`, `__proto__`, `prototype`, `__defineGetter__`, `__defineSetter__`, `__lookupGetter__`.
- `import` / dynamic `import()`, `this` at top level.
- Remember computed access (`obj['con'+'structor']`) cannot be proven safe statically: the deny-list reduces accident, the realm (shadowed params, deleted `fetch`, strict mode) is the real boundary. Say so in docs; never claim the scan is a sandbox.

## Instrument
Insert a budget check call (`__pwChk()`) at the start of every loop body (`for`, `for-in`, `for-of`, `while`, `do-while`) and every function body (recursion). Expression-bodied arrows become `(__pwChk(), expr)`. Braceless loop bodies get wrapped in `{ ... }`.
- **Insertion-only, never insert newlines**, so line/column in the model's code are preserved for FR-1.4. Apply inserts back-to-front by position (or use `magic-string`'s `appendLeft`/`prependRight`) so offsets stay valid.
- The checker throws a structured error when the iteration budget or the wall-clock deadline is exceeded, and when the abort flag is set (user cancel, FR-4.5).
- `await` points also check the deadline.

## Gotchas
- Skip non-evaluated identifier positions (non-computed member `property`, object `key`, method keys) or you will reject `obj.fetch` fields that are harmless and miss nothing.
- Do not let the bundle contain the direct-eval token even in the deny-list: build it from split strings (`'ev' + 'al'`); `npm run check:plugin` fails otherwise (S3).
- Add tests for each rule plus one adversarial case per bypass found (`src/codeMode/__tests__`).
