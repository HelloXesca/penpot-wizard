# M5 / AC-18: to-do list mobile mockup, built by the agent (2026-12-18)

Real Penpot 2.20.1 (design.penpot.app, scratch file "New File 2"), plugin loaded from the e2e build, model **gpt-4.1-mini**, drawer agent through the production chat path (`createNewConversation` + `sendUserMessage` -> `ToolLoopAgent`), prompt in the E2E panel `agent-run` command. Same prompt for both runs (390x844 board, header, add-task row, 6 tasks with 2 completed, progress card, 3-tab bar).

| Run | Mode | Tool calls | Wall time | Outcome |
|---|---|---|---|---|
| 1 | classic (23 tools) | 20 (stopped at the SDK's default 20-step limit, then "input exceeds the context window") | 66.5 s | Broken layout: shapes piled in a corner, 5 `create-ellipse` calls failed validation. `classic-gpt41mini-run1.jpg` |
| 2 | code-only (`run-script` + `describe-api`) | 3 `run-script` (first attempt used string font sizes, model fixed them) | 83.1 s | Complete, tidy mockup: header, input row, 6 tasks (2 muted/checked), progress card, tab bar. `code-gpt41mini-run1.jpg` |

One run per mode, so this is an illustration and not a statistic. Rubric items met by the code-mode result: board 390x844 named "Todo Screen", header with "My Tasks", add row, 6 tasks, 2 completed, progress card "2 of 6 done", 3 tabs.
Not met: the progress card sits mid-page rather than directly under the header, the bottom bar overlaps the lower edge slightly; no video was recorded (screenshots are blank while the plugin window is open).

Finding that came out of this run: with `strict` unset the OpenAI Responses API returned empty/500 responses for the 23-tool drawer agent, so tools are now created with `strict: false` (`toolsStore.js`, `agentsStore.js`).
