---
name: penpot-plugin-api
description: Penpot plugin runtime facts and the Plugin API (@penpot/plugin-types 1.7). Use when writing or changing code in src/plugin/, plugin.js handlers, agent-written scripts that call the raw `penpot` object, or anything that runs inside Penpot's plugin realm.
---

# Penpot plugin API and runtime (SRS-3 spike findings)

Source of truth for the runtime facts is `.gluecharm/docs/srs/srs-3.md` §5.1 (S1-S14), verified on Penpot 2.20.1-RC1. Types: `node_modules/@penpot/plugin-types/index.d.ts` (read it before using an API; do not guess signatures).

## Two realms
- **Plugin realm** (`src/plugin/plugin.js`, built by `vite.config.plugin.js`): has the raw `penpot` object. Runs in an SES compartment.
- **UI iframe** (React app): holds provider API keys in its own origin. Talks to the plugin only via `sendMessageToPlugin` (`src/utils/pluginUtils.js`, 20 s per call, `PLUGIN_TIMEOUT_MS`).

## Hard rules for plugin-realm code
1. The plugin bundle MUST NOT contain a literal direct-eval token, in code, strings, comments or constant-folded output. SES rejects the whole plugin and it fails to start with no UI. `npm run check:plugin` (`scripts/checkPluginBundle.js`) guards this; it also flags `import(`, HTML comment tokens, and warns on `fetch`, `XMLHttpRequest`, `WebSocket`, `performance.`.
2. Dynamic code: `new Function('penpot','console', 'return (async () => {' + code + '})()')`. The `AsyncFunction` constructor is blocked; never use it.
3. `performance` is undefined: use `Date.now()`. `fetch` and `setTimeout` exist; `fetch` can be deleted (`delete globalThis.fetch`) and stays gone.
4. Error line numbers shift by the wrapper offset; subtract it when reporting to the model.
5. A failed dynamic `import()` is cached for the life of the iframe: reopen the plugin after fixing.

## Useful API
- Shapes: `penpot.createBoard/createRectangle/createEllipse/createText/...`, `shape.resize(w,h)`, `shape.x/y`, `fills`, `board.appendChild(child)`.
- Undo grouping: `penpot.history.undoBlockBegin()` / `undoBlockFinish()`. Runs without error (S11); one-Ctrl+Z behaviour still needs manual confirmation. Always close in `finally`.
- Run settings Penpot's own MCP uses (S14): `penpot.flags.throwValidationErrors = true`, `penpot.flags.naturalChildOrdering = true`, `await penpot.waitForLayoutUpdate()` before and `await penpot.waitForSave()` after.

## Dev loop
- The installed "Penpot Wizard" may load from the hosted deployment. For local builds install a second plugin from `http://localhost:5174/manifest.json`.
- `vite build -c vite.config.plugin.js` empties `dist/`: build the UI afterwards. `npm run build` already orders this.
- The spike harness (`?spike=1`, `src/spike/`, `src/plugin/spikeHandlers.js`) is throwaway; do not ship it.
