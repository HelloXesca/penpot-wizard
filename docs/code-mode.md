# Code mode: one script instead of twenty tool calls

[← Back to the README](../README.md#how-it-works)

Most AI agents change a design one tool call at a time: make a board, wait, add a text, wait, add a button, wait. A full screen takes a dozen or more round trips to the model, and each one costs time and tokens. In code mode, the agent writes one short JavaScript program that builds the whole screen, and the plugin runs it in a sandbox.

<img src="../.github/assets/readme/tech-code-mode.svg" alt="Comparison: a classic tool loop needs about 12 to 20 round trips between the model and Penpot per screen. Code mode sends one run-script call, protected by four guardrails: a guarded penpot object, frozen built-ins, creation caps and a QuickJS fallback." width="100%">

## How it works

- Every agent has a `run-script` tool. The script runs inside Penpot's plugin realm, next to your canvas.
- A second tool, `describe-api`, shows the agent the typed API it can call from a script. It is generated from the same Zod schemas as the regular tools, so a script and a tool call accept the same input.
- The **Drawer** works only this way. The other agents mix scripts with single tool calls and pick whichever fits the job.
- Each script shows a one-line summary in the chat, so you can see what it did.
- The first script of a message saves a checkpoint version of your file before it runs. Each script is one undo step, and an agent can ask for a failed script's changes to be rolled back. **Don't press undo in Penpot while the wizard is changing your file:** it would take back your own last change from before, for good. The panel says so after about 3 seconds; it can warn, not stop you. Anything you change by hand meanwhile is undone together with the wizard's changes.
- Only one script runs at a time, and **Stop** cancels a running script.

The result is still plain Penpot: boards, text, shapes and components you can edit by hand. The script only gets them there faster.

## The guardrails around a script

A script is code written by a model, so the plugin treats it as untrusted.

| Guardrail | What it does |
|---|---|
| **Guarded `penpot` object** | The script gets a wrapped copy of the Penpot API. Calls are counted, and anything outside the allowed surface is refused. |
| **Frozen built-ins** | JavaScript's own objects are frozen, so a script cannot change them to break out or to affect the next script. |
| **Limits** | By default a script may create up to 300 shapes, make 500 API calls and run for 60 seconds. Loops are counted, and a script that holds the page for more than 5 seconds without a pause is stopped. |
| **Checked before it runs** | The source is parsed first. A script can use only `penpot`, `api`, `utils`, `console` and standard built-ins: no network, no timers, no prototype tricks. A script that breaks a rule is rejected with a line number and a hint the agent can act on. |
| **QuickJS fallback** | If the realm cannot run a script, it runs in QuickJS, a separate JavaScript engine compiled to WebAssembly, with a 64 MB memory cap. |

Hard-to-undo actions are not available to scripts at all: deleting a page, component, token set, theme or comment, or restoring a version, always goes through a regular tool and waits for you to choose **Allow**.

## Is it faster?

Our first live benchmark found 2x to 8x fewer round trips and up to 97x fewer input tokens. It was a small run (gpt-4o-mini, 3 runs per cell), and code mode did not yet match the classic loop on success rate, so we treat that part as open. You can run the benchmark yourself with `npm run benchmark` and an OpenAI key in `OPENAI_API_KEY`, or offline with `npm run benchmark -- --dry-run`.

How we test the sandbox: [How we test it](testing.md#the-sandbox).

---

Next: [guardrails](guardrails.md) · [how we test it](testing.md) · [the agent team](agents.md) · [where everything runs](architecture.md)
