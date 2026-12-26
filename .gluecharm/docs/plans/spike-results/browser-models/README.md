# Spike: a free AI option with models that run in the browser

Status: in progress (2026-12-26). Research only: no product code changed. This is not an SRS or a spec.

## Question

Can we offer a third, free provider next to OpenAI and OpenRouter, with one small local model for image
understanding and brief/planning, and one for the decision models (SRS-16 judge)?

## Findings so far

### The plugin iframe

- Penpot production (2.20.1-RC2, `js/libs.js`) only ever puts `clipboard-read` / `clipboard-write` in the iframe's
  `allow`. Chrome's Prompt API (Gemini Nano) needs `allow="language-model"` in a cross-origin iframe, so it is
  **blocked** in Penpot today. `iframe-check.js` (Chromium 159): `unavailable` without it, `downloadable` with it.
- WebGPU, Cache Storage and OPFS **work** in the same iframe.
- There is no cross-origin isolation, so no SharedArrayBuffer and no multi-threaded WASM.
- Our CSP `connect-src` (vite.config.js) would need the hosts that serve the model files.

### Our agents are too large for small models

`results/agent-prompt-sizes.txt`: instructions plus tool schemas, at about 4 characters per token (estimate).
From about 5.8k tokens (planner) to 59.6k (modifier), before the user's message. A local mode needs its own
short prompts with no or very few tools; it cannot just be another entry in `createModelInstance`.

### Decisions (J-1 breaker questions)

15 synthetic screens: 3 designs x (clean + 4 planted defects). P(yes) is read from the first token's logits.
Each question has 3 defect screens. Threshold is the product's `yes: 0.8`. Local models ran in Node on 4 CPU cores
(q4), one question per call. Luna ran through `decisionClient.decide`, four questions per call.

| Model | Download (q4) | Defects caught at 0.8 | False alarms on clean screens | Median time |
|---|---|---|---|---|
| gpt-6-luna (Decisions API) | none | 12 / 12 | 0 / 12 | 0.3 s per 4 questions |
| Qwen3.5-2B | ~1.75 GB | 0 / 12 | 0 / 12 | 12 s per question |
| Qwen3.5-0.8B | ~0.72 GB | 0 / 12 | 0 / 12 | 6 s per question |
| LFM2.5-VL-450M | ~0.36 GB | 0 / 12 | 0 / 12 | 1.3 s per question |
| Gemma 4 E2B | ~3.9 GB (2.0 GB web build) | running | running | running |

- Qwen3.5-2B scores the defect screen above the clean ones for overlap, unreadable and clash, but never near 0.8.
  There may be a usable signal after calibration or fine-tuning. 3 screens per question cannot show that.
- The Luna calls also confirm that the request and answer shapes in `decisionClient.js` work on the OpenAI route
  (part of SRS-16 spike S-1). The OpenRouter route was not tested.

### Brief and planning (one plan in English, one brief in Spanish; read by eye)

- Qwen3.5-2B: usable brief as valid JSON in Spanish and a sensible plan, with slips (asked where the studio is after
  being told Girona; added a cart and checkout although the brief said no online payment).
- Qwen3.5-0.8B: both outputs fell into repetition until the token limit.
- LFM2.5-VL-450M: the plan copied the example from the prompt.

## Traps

- **`do_normalize` is missing** in `preprocessor_config.json` of `onnx-community/Qwen3.5-*-ONNX`, and Transformers.js
  4.3.2 then skips normalisation: the model sees washed-out colours (pure red reads as "pink") with no error. Set
  `do_normalize`, `do_rescale`, `do_resize` and `do_convert_rgb` to `true`. All Qwen results here use the fix; the pixel
  values match the Python reference. Run `ctl.mjs` (colour check) on every new model.
- The WASM backend cannot load the Qwen q4 files (`GatherBlockQuantized` not implemented). WebGPU loads them.

## Not tested

- Speed on a real GPU. This machine has none: with software WebGPU the 0.8B model loaded in the iframe (6.5 s from
  local disk) but gave no answer within about 9 minutes.
- Real Penpot, Safari, Firefox, real designs, Catalan, the J-2 / J-3 questions, tool calling.

## Run it again

Put `@huggingface/transformers@4.3.2` in `$SPIKE_DIR/tf` and the model repos in `$SPIKE_DIR/models/<org>/<name>`, and
replace `/ABSOLUTE/PATH/TO/SPIKE_DIR` in the `.mjs` files. Then, from this folder:

    node render.js
    node ctl.mjs <model id> q4
    node judge.mjs <model id> $SPIKE_DIR/models/ results/<name>.json
    node gen.mjs <model id>
    python3 score.py results/*.json

`luna.mjs` calls the paid API; bundle it first with esbuild.
