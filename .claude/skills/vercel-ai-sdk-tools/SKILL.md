---
name: vercel-ai-sdk-tools
description: Define tools and agents with the Vercel AI SDK v6 (`ai` package) as used in this repo (ToolLoopAgent). Use when adding the run-script or describe-api tool, changing agent tool wiring in agentsStore.js, or handling tool-call streaming, abort and results.
---

# Vercel AI SDK v6 in this repo

- Agents are `new ToolLoopAgent({...})` in `src/stores/agentsStore.js`; each tool call is one loop step. Tools come from the registry via each agent's `toolIds`.
- Verify current API names against `node_modules/ai` types or the docs before coding; v6 differs from the v3-v4 examples that dominate search results. Do not rely on memory for option names.
- A tool is `tool({ description, inputSchema: z.object({...}), execute })`. Use Zod 4 schemas (`zod ^4.3.6`).
- **`run-script`** (SRS-3 FR-1): `inputSchema = { code: string, description?: string }`; `execute` returns `{ success, result?, logs[], error?, stats }` with truncation. Keep the description short: it is in every prompt. The API index belongs in the agent system prompt, full signatures behind `describe-api` (FR-3).
- Return plain JSON-serialisable results; they re-enter model context, so cap their size (C-9).
- Cancel: pass the existing abort signal into `execute` and forward it to the sandbox abort flag (FR-4.5, AC-8).
- Per-agent mode `executionMode: 'tools' | 'code' | 'hybrid'` (FR-7.1) decides which tools are passed to the agent; classic behaviour must stay unchanged when code mode is off (AC-10).
- UI: results render in `src/components/Chat/ChatMessages/ToolCallDetails/` (`ScriptCallDetails.jsx`, `scriptCallHelpers.js`); show code, logs and result (FR-4.6).
- Test with vitest and a mock model/stubbed `execute`; do not call real providers in tests.
