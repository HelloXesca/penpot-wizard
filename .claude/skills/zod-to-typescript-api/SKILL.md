---
name: zod-to-typescript-api
description: Generate the model-facing TypeScript declarations and API index from the tool registry's Zod 4 schemas (SRS-3 FR-2, FR-3, AC-7). Use when building describe-api, the scripts' penpot.* facade, or the .d.ts shown to agents.
---

# Zod 4 registry to TypeScript API (SRS-3 FR-2/FR-3)

The registry is `src/assets/tools/*.js` plus `src/assets/issuedTools.js`; each tool has a Zod `inputSchema`. Never hand-maintain a duplicate API (FR-2.2, AC-7).

## Pipeline
1. **Zod to JSON Schema:** `z.toJSONSchema(schema)` is native in Zod 4 (repo is on `^4.3.6`). Do not install `zod-to-json-schema` (Zod 3 era). Check unrepresentable types (`z.custom`, transforms, functions) and handle them with the `unrepresentable: 'any'` option or an explicit override.
2. **JSON Schema to TS:** either `json-schema-to-typescript` at build time, or a small custom emitter. A custom emitter is often better here: it can write the tool `description` as JSDoc and inline `positionAdvice` / `parentAdvice` (FR-8.2) and keep output compact for tokens.
3. **Emit two artefacts:**
   - a compact **index** (`name(args summary) - one line`) for the prompt;
   - **full signatures** returned by `describe-api({ names | query })` on demand (FR-3.1).
4. Group tools (shapes, layout, tokens, interactions) so each agent gets only its groups (FR-3.2). Exclude `agentsTools` and any opt-out flagged tool (FR-2.2, C-8).

## Facade rules
- Validate args with the tool's own Zod schema before crossing into the host (FR-2.1, FR-4.4).
- Tools return `{ success, message, payload }`; the facade must **throw on `success: false`** by default (C-6) with the tool name and the Zod issue paths (NFR-6).
- Return shape IDs from creation tools (FR-2.3).

## Verify
A test that adds a fake tool to the registry and asserts it appears in the index, the `.d.ts` and the facade without other code changes (AC-7). Snapshot the generated `.d.ts` to catch accidental token bloat.
