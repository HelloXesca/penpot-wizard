---
name: river-client-training
description: Write or review training scripts with the river-client Python package for LoRA and full-weight SFT or RL/GRPO on River-hosted models. Use for model/session setup, training data and losses, train_step or forward_backward loops, sampling and prompt logprobs, MoE routing replay, multimodal inputs and image handles, distillation, metrics, capacity, checkpointing and fault recovery. Also covers dedicated checkpoint deployments behind an OpenAI-compatible URL, fusing and re-quantizing LoRA checkpoints into standalone full-weight FP8/NVFP4/MXFP4 checkpoints (river_client.ptq, GPTQ and RTN), and exporting LoRA checkpoints to Hugging Face PEFT adapters.
---

# Train with river_client (the current API)

`river_client` is the Python client for River's training API: create a LoRA or
full-weight model on remote GPU workers inside a session, push training data
through `train_step`, sample from the live weights, checkpoint. This skill is the
short path to writing a correct script with the **current** API (`train_step`
era, package ≥ 0.5).

## Setup and connection

```bash
pip install river-client        # PyPI, Python 3.12+
```

```python
import os

import river_client as river

client = river.Client(api_key=os.environ["RIVER_API_KEY"], endpoint="api.river.ai")
```

For large training payloads, opt in with `river.Client(..., compression="gzip")`
when the server supports gzip. This compresses gRPC requests, including parallel
upload chunks and async sampling calls. Compressed responses are decoded
automatically. The default `compression=None` keeps requests uncompressed;
HTTP/REST calls are unaffected. A server without compression enabled returns
`UNIMPLEMENTED` with a message naming the unsupported encoding. The client does
not retry uncompressed; use `compression=None` for endpoints without gzip support.

Everything happens inside a session (the GPU allocation) and a model:

```python
with client.session() as session:
    model = session.create_model(
        base_model="Qwen/Qwen3.6-35B-A3B-FP8",
        lora=river.LoraConfig(rank=16, train_unembed=True),  # see note below
    )
    ...
# GPUs freed automatically on exit.
```

Any keyword arguments to `client.session(...)` become **session tags** —
arbitrary string key→value metadata stamped on the session:

```python
with client.session(experiment="grpo-math", run="lr4e-5-r16") as session:
    ...
```

Tags don't change behavior; they exist so runs can be found later: the River
Console can filter training runs by tag, and tags travel with the run for
correlating against an external experiment tracker (a common convention is
`client.session(wandb_project=..., wandb_name=...)`). Tag long-running
experiments — an untagged session is hard to tell apart from every other one
once you have dozens. Key/value counts and lengths are bounded server-side,
so keep them short labels, not payloads.

`LoraConfig` knobs: `rank` (max 32), `train_attn` / `train_mlp` (both default
on), `train_unembed` (default off), `seed` (reproducible adapter init), `alpha`
(updates are scaled by `alpha / rank`; default `2 * rank`).

`train_unembed=True` adds a LoRA adapter to the output head (`lm_head`), so
policy updates can change logits through the head as well as the trunk. Enable
it only for models that support head LoRA. **GLM-5.3 Flash currently requires
`train_unembed=False`**; keep the default for that model, including RL. Recreate
the same LoRA configuration when restoring a checkpoint.

## Multi-turn RL: use river_client.rl

For a complete script with a per-trajectory tool environment, renderer selection,
training, checkpoint resume and evaluation, read [the multi-turn example](references/multi-turn-rl.md).
It also covers screenshot observations, synchronous overlap and bounded KV reuse.

For a new multi-turn RL loop, compose `rl.RolloutEngine` and `rl.AsyncTrainer`.
The wrapper owns exact sampled ids, causal prediction masks, segment continuation,
group completion and per-span staleness. Use `Env.reset`, `Env.reward`, async
`@tool` functions, and optional `Env.on_turn` returning only new environment
messages. Pass an environment factory for one sandbox per trajectory. Supply a
renderer selected by `get_renderer(model_name, tokenizer=...)` for the model's
exact append-only framing, tools and image format. Multiple stop strings are
supported. Keep elapsed-time limits out of reward/truncation policies. Use
`Env.on_error` to choose which tool failures become observations
and to handle turn and grading failures. See
[environment errors](references/multi-turn-rl.md#environment-errors) for
`ErrorOperation`, raise/drop/recover decisions, tool-call context, and
watchdogs. Keep unresolved provider outages unscored: raise or drop rather than
fabricating task observations or rewards. There are no automatic operation
retries or rollout restarts.
`max_images=None` leaves image count to task context budgets and server validation.

```python
from river_client import rl

trainer = rl.AsyncTrainer(
    engine=rl.RolloutEngine(model, env=TaskEnv, renderer=renderer),
    optimizer=rl.Adam(lr=6e-5),
    completion=rl.GroupCompletion(mode="wait"),
    loss=rl.CISPO(normalize="token"), groups_per_step=48, group_size=16,
    advantage=rl.GroupCentered(), admission=rl.Admission(max_staleness=2),
)
async for step in trainer.run(dataset, steps=500):
    log(step.metrics)
```

Set `normalize` on the loss: token averages retained generated positions; sequence
averages each trajectory then trajectories; batch divides the summed token loss
by trajectory count. `Admission(max_staleness=0)` restricts admission to the current batch.
Group-centered, trajectory-pinned sampling with wait semantics automatically
overlaps ready groups' forward/backward work with unfinished rollouts; async
policy staleness is not required. `forward_backward_batch` controls aggregation.
Zero-gradient batches advance `Step.n` but do not advance `Step.model_step`.
For DAPO-style replacement of constant-reward groups, set
`admission=rl.Admission(dynamic_sampling=rl.DynamicSampling())`; the trainer
fills each batch with retained groups.
See [dynamic sampling](references/multi-turn-rl.md#dynamic-sampling) for
supported policies, oversampling, replacement limits, and recovery.
For custom algorithms, consume `engine.rollout(rows, group_size=...,
completion=...)` and use `traj.to_data(advantage)` directly.

### Configure the objective

Keep objective settings on the loss object. `rl.CISPO(eps_max=6,
normalize="token")` uses clipped importance weights. `rl.PolicyGradient(
normalize="token")` uses unit weights; it does not imply on-policy sampling.
`rl.PPO(clip_low=0.2, clip_high=0.2, normalize="token")`,
`rl.DecoupledPPO(max_importance_weight=5, normalize="token")`, and
`rl.ImportanceSampling(normalize="token")` configure the other existing losses.
Do not also pass `normalize` or loss-specific keywords to `AsyncTrainer` when
using a configured loss.

Both `rl.CISPO` and `rl.PolicyGradient` support score centering through
`score_centering`:

```python
loss = rl.CISPO(
    normalize="token",
    score_centering=rl.ScoreCentering(top_k=32),
)
```

Use `top_p=1` and `top_k=-1` (or `0`) for score centering.

For writing and preparing custom objectives, read
[the custom-loss guide](references/custom-loss.md).
Use `rl.CustomLoss` to bind a custom graph to rollout inputs:

```python
loss = rl.CustomLoss(
    loss=river.CustomLoss(objective_fn, inputs=input_schema),
    input_adapter=adapter,
    requirements=rl.LossRequirements(top_logprobs=32, policy_age=True),
)
```

Set `requirements` on `rl.CustomLoss`. In `input_adapter`, read the requested
arrays from `datum["sampling_metadata"]`: `top_logprobs` supplies
`sampler_topk_ids` and `sampler_topk_logprobs`; `policy_age=True` supplies
`policy_age_steps`. Return the columns declared by `inputs`, and use
`datum["loss_data"]["mask"]` to select eligible token positions. The trainer
calls `input_adapter` whenever it builds a datum, which can be more than once
for the same trajectory, so make it a pure function of the datum.

Do not decode and re-render sampled spans. Messages are only a tool/reward view.
Use `traj.rewrite(messages, chunks=...)` for deliberate compaction; it creates a
new conditioning run and training datum. The wrapper rejects reconstructed ids
or padded logprobs via `Sample.token_data_is_exact`. Image expansion is checked
against echoed prompt positions. `Sample.model_step` remains a client-observed
step; it does not certify the server's weight version.

Deadline carry-over requires `Batchwise` advantages. Truncation policies distinguish
zero reward, dropping while retaining a baseline contribution, and excluding both.
`decoupled_ppo` preserves the behavior correction as well as proximal logprobs;
use `stale_policy="keep"` explicitly if old spans should remain trainable.

`Checkpointing(run_dir=...)` needs durable POSIX storage for metadata. It saves
River training weights separately and journals intervening optimizer inputs for
replay. Resume requires unchanged rows, batching, horizon and configuration;
include custom environment/reward changes in `run_config`. `init_checkpoint`
is weights-only and conflicts with an existing run snapshot. Unknown environment
recovery regenerates unfinished members and reports their count. `Evaluator`
requires a `CheckpointSampler` on separate capacity; `WandbSink` logs measured
step through its own axis. Full-weight checkpoints use the same
`CheckpointSampler` interface as LoRA: the server allocates a private sampler
on demand and deletes it when idle. See
[full-weight checkpoint evaluation](references/multi-turn-rl.md#full-weight-checkpoint-evaluation)
for capabilities, recovery and export costs.
Evaluation rollout engines may use `temperature=0`
for greedy decoding; the training engine requires a positive temperature.
Evaluation failures preserve completed updates in the checkpoint journal before
stopping the trainer. These paths do not provision a sandbox fleet.

The wrapper waits for successful backward before submitting Adam. The primitive
`train_step` below remains useful when its pipelined failure semantics are desired.

## train_step — the default way to take a step

`train_step` is the current, preferred call for a complete training step. It
submits forward+backward **and** the optimizer step back-to-back, so the server
pipelines them without a client round trip in between:

```python
fb_result, optim_result = model.train_step(
    data,                      # list[dict] — see data format below
    lr=1e-4,
    loss_fn="cross_entropy",   # or importance_sampling / ppo / cispo / echo_cispo / dro
    grad_clip_norm=1.0,        # optional; also beta1/beta2/eps/weight_decay
)
print(fb_result.metrics["loss_mean"], optim_result.metrics.get("grad_norm"))
```

Semantics you must know (they differ from calling the two ops separately):

- **Both ops are submitted before waiting.** If forward-backward fails, the
  already-queued optimizer step still runs server-side and `model.step` has
  already advanced. `train_step` raises the forward-backward error; use
  `submit_train_step` when you need to inspect both outcomes.
- **A train step always clears gradients first.** It rejects `zero_out` /
  `return_logprobs` kwargs. For micro-batch gradient accumulation, drop down to
  the primitive ops:

  ```python
  p1 = model.submit_forward_backward(micro1, loss_fn="cross_entropy", zero_out=True)
  p2 = model.submit_forward_backward(micro2, loss_fn="cross_entropy", zero_out=False)
  p1.result(); p2.result()
  model.optim_step(lr=1e-4, grad_clip_norm=1.0)
  ```

- **`model.step` advances at submit time**, not on success — a failed or
  timed-out optimizer step leaves it advanced.
- Extra keyword floats (e.g. `eps_max=6.0`, `clip_low=0.2`) pass through as
  loss-function config.

Non-blocking variant for pipelined loops (returns two `PendingOp`s; resolve
with `.result()` whenever you need them):

```python
pending_fb, pending_opt = model.submit_train_step(data, lr=4e-5, loss_fn="cispo", eps_max=6.0)
# ... prepare the next batch / kick off next rollouts here ...
fb_result = pending_fb.result()
optim_result = pending_opt.result()
```

## Training data format

Data is plain dicts. Every loss-aligned field has length `T = len(input_ids)`
and is indexed by **prediction position** — index `i` describes the prediction
made *from* position `i`:

| field | meaning at index `i` |
|---|---|
| `input_ids[i]` | the i-th token |
| `target_tokens[i]` | token to predict from position `i` |
| `weights[i]` | weight of that prediction (`cross_entropy`) |
| `old_logprobs[i]` | sampling logprob of that prediction (RL) |
| `advantages[i]` | advantage of that prediction (RL) |
| `attention_mask[i]` | 1 if `input_ids[i]` is real, 0 if padding |

Two universal rules:

1. **`target_tokens` is optional.** Omitted → server fills next-token targets
   (`input_ids` shifted left by one, trailing slot zero-filled, no wraparound).
   Only pass it explicitly for non-standard targets (e.g. distillation).
2. **The last position is always ignored.** The server force-zeros
   `weights[T-1]` / `advantages[T-1]`; there is no next-token target there.

For chat SFT data, don't hand-roll the template — use the package renderers,
which tokenize, apply the chat template, and mask non-trainable positions
(headers weight 0, trained assistant content weight 1):

```python
from river_client.renderers import get_renderer, TrainOnWhat

renderer = get_renderer("Qwen/Qwen3.6-35B-A3B-FP8")   # family from the model name
example = renderer.build_training_example(messages, train_on=TrainOnWhat.LAST_ASSISTANT)
datum = example.to_dict()                              # ready for train_step
```

`get_renderer` detects the family from the model name — Qwen3.5/3.6/3.8, Kimi
K2.5/K2.6, Kimi K3, GLM-5.2, GLM-5.3, GLM-5.3 Flash, DeepSeek V4, Nemotron 3.5
Lightning, Ripple-65B, Muse Spark Open, and Amazon Ergo (`Amazon-FMR/Ergo`) —
and raises on anything else.
Thinking defaults on; disabling it with `thinking=False` depends on the model
template. GLM-5.3 Flash always opens a thinking block, and Muse Spark has no
thinking switch. `reasoning_effort` is supported by Qwen3.8
(`xhigh`/`medium`/`low`), GLM-5.2 (`max`/`high`), GLM-5.3, GLM-5.3 Flash
and Kimi K3 (`max`/`high`/`low`), and Muse Spark
(`low`/`medium`/`high`/`xhigh`); passing it to another family raises rather
than silently doing nothing. Effort controls prompting, not the generated-token budget.
For full GLM-5.3, `thinking=False` uses an empty reasoning-block prefill; use
the renderer rather than passing the toggle directly to its checkpoint template.
See [model-specific rendering](references/multi-turn-rl.md#sampling-policy-and-overlap)
for the distinction between full GLM-5.3 and Flash.

Kimi K3 is the family whose wire format changes how you handle samples. It
renders XTML elements rather than K2's format, so supply a K3 tokenizer
matching your endpoint. Decode with `skip_special_tokens=False` before
`renderer.parse_response(...)` — text that has already dropped the XTML markers
cannot be parsed — and judge completion from the sample's stop reason, since
`stop_found` only reports an EOS token still present in the decoded text and
serving can remove it. K3 covers text, structured reasoning, typed tool calls
and SFT examples with inference-aligned masks; image content raises
`ValueError`.

Amazon Ergo (`Amazon-FMR/Ergo` and its aliases) selects `ErgoRenderer` via
`get_renderer("Amazon-FMR/Ergo", tokenizer=...)` and resolves tokenizer aliases
to `Amazon-FMR/Ergo`. LoRA training supports ranks up to 32 across attention,
dense/shared MLP, all 256 routed experts, and `lm_head` (with sequences up to
262,144 tokens, MoE routing replay, and `train_unembed=True` / `132 MiB`
head-gradient accumulation qualified for both built-in and custom losses;
sessions may pass `train_unembed=False` or `train_unembed=True`). Hugging Face
PEFT LoRA adapters for `ErgoForCausalLM` (including split `q_proj`/`k_proj`/`v_proj`
when the merged `wqkv` rank stays `<= 32`)
can be imported via `river_client.hf_import` / `import_checkpoint`. Ergo frames
turns with control tokens
(`Label<ctrl0>BODY<ctrl100>`), opens `<ctrl1>` reasoning by default
(`thinking=True`; `thinking=False` prefills `<ctrl1><ctrl2>` to begin in the
visible answer, and `strip_thinking_from_history` defaults to `False`), encodes
JSON tool calls inside `<ctrl3>{"name":...,"arguments":{...}}<ctrl4>` with
`CodeExecutor` tool-result turns, and stops on `<ctrl100>` or `<eos>`. Decode
sampled token IDs with `skip_special_tokens=False` before calling
`renderer.parse_response(...)` so Ergo control markers are preserved. When
message text quotes special control tokens, `build_sample_prompt` and
`build_continuation_prompt` populate `SamplePrompt.prompt_token_ids` so
`sp.to_kwargs()` sends token IDs directly without turning quoted text into
control tokens. `reasoning_effort` is not supported and raises `ValueError`.
Amazon Ergo is text-only: passing image content raises `ValueError`.

`to_dict()` has two defaults worth knowing. `normalize_weights=True` rescales
each example's weights to sum to 1.0 — per-example token-mean, so batch loss
scales with the number of examples but **not** with sequence length; pass
`normalize_weights=False` if you want the raw SUM regime described under Loss
functions. `shift_weights_for_pre_shift_loss=True` converts the renderer's
completion-position weights to River's prediction-position wire contract —
leave it on, or every completion token's signal lands one position late.

## Images (multimodal)

Use a vision-capable model supported by your endpoint; not every model supports
images. Images can be raw PNG or JPEG bytes, with the format inferred from the
bytes, or reusable uploaded handles (see below). Use the renderer or `model_input`
to pair each image with its placeholder: both validate the counts and raise
`ValueError` on a mismatch. With raw `prompt_token_ids=` + `images=`, you must
ensure that pairing yourself.

Build messages with `image_part` mixed into the content list. Passing
`height`/`width` explicitly keeps the client Pillow-free (otherwise PIL is
imported lazily to read them):

```python
from river_client.renderers import get_renderer, image_part

renderer = get_renderer(BASE_MODEL)
messages = [
    {"role": "user", "content": [
        image_part(png_bytes, format="png", height=224, width=224),
        {"type": "text", "text": "What color is the circle? One word."},
    ]},
    {"role": "assistant", "content": "red"},
]

# Training: the chunked wire form is emitted automatically; image placeholder
# slots are already in place with weight 0.
datum = renderer.build_training_example(messages).to_dict()
fb, opt = model.train_step([datum], lr=1e-4, loss_fn="cross_entropy")

# Sampling: drop the assistant target turn; to_kwargs() emits {"prompt", "images"}.
sp = renderer.build_sample_prompt(messages[:-1])
groups = model.sample(**sp.to_kwargs(), num_samples=4, max_tokens=32,
                      stop=renderer.get_stop_strings())
```

Notes:

- GLM and Ergo renderers also set `SamplePrompt.prompt_token_ids` when message
  text quotes the model's control markup, for example a tool result that
  contains `<tool_call>` or Ergo `<ctrl*>` tokens: encoding the prompt string
  verbatim would turn that text into control tokens. `to_kwargs()` then emits
  `prompt_token_ids` instead of `prompt`. When you tokenize prompts yourself,
  use `sp.prompt_token_ids` if it is set.
- `SamplePrompt.to_kwargs()` emits `prompt` (singular). To batch several
  multimodal prompts in one `sample` call, pass `prompts=[...]` plus
  per-prompt image lists as `images=[[image_a], [image_b]]`. A flat image
  list broadcasts the same images to every prompt. Lists can mix bytes and
  `ImageHandle` objects; their order is preserved.
- `model.sample(model_input=...)` also accepts a renderer-generated training
  chunk list for exact prompt-token control in RL-style multimodal loops.

### Upload once and reuse a handle

`session.upload_image` returns an `ImageHandle` with image dimensions, so
`image_part(handle)` needs no additional height or width. Handles work with
`model.sample`, `session.sample` (from a checkpoint), `client.sample`, and
chunked `model.forward` / `model.forward_backward` input. Use `image_part(handle)`
in messages or `images=[handle]` in sampling. For training, put `image_part(handle)`
in the messages passed to `renderer.build_training_example(...).to_dict()`, as
in the training example above. The renderer supplies the required positive
`expected_tokens` count and aligned training weights. If replacing inline bytes
in an existing training image chunk with a handle for the same image, change
only its `data` field; preserve `expected_tokens` and the other fields. A bare
`{"type": "image", "data": handle}` is not a valid training chunk.

```python
import os
from pathlib import Path
from uuid import uuid4

import river_client as river
from river_client.renderers import get_renderer, image_part

base_model = "Qwen/Qwen3.5-9B"  # Requires a vision-capable model on your endpoint.
client = river.Client(api_key=os.environ["RIVER_API_KEY"])
renderer = get_renderer(base_model)
original_bytes = Path("screenshot.png").read_bytes()
upload_key = str(uuid4())  # Keep this and the bytes if recovery is needed.

try:
    with client.session() as session:
        image = session.upload_image(original_bytes, idempotency_key=upload_key)
        prompt = renderer.build_sample_prompt([
            {"role": "user", "content": [
                image_part(image),
                {"type": "text", "text": "Describe this screenshot."},
            ]},
        ])
        samples = client.sample(
            prompts=prompt.prompt, images=prompt.images,
            base_model=base_model, max_tokens=128,
        )
        # Reuse image in later messages or training data while the session is open.
finally:
    client.close()
```

### Async uploads, concurrency, and retries

```python
image = await session.upload_image_async(
    screenshot_bytes, idempotency_key=upload_key,  # UUID string
)
# Release early once no future request needs the image:
await session.release_image_async(image)
# Alternatively, clean up an upload whose response was lost:
await session.release_image_async(idempotency_key=upload_key)
```

`session.upload_image` and `session.release_image` are the synchronous equivalents.
Each upload call accepts one image. For multiple images, await uploads concurrently
(e.g. with `asyncio.gather`); there is no batch-upload RPC. Async uploads and
releases share a per-client limit of **4 concurrent operations** by default;
configure it with `river.Client(image_upload_concurrency=...)`. Use the same event
loop for all async image operations on a client. `await client.aclose()` waits
for started uploads without blocking the event loop.

A UUID idempotency key identifies immutable content within its uploading session.
The same key and bytes return the same handle; different bytes under that key
fail. If omitted, the SDK generates a key and retains it across transport retries.
Persist an explicit key to recover after cancellation or a lost response.
Cancelling a coroutine stops waiting but does not cancel an upload that has
already started; it continues to count against concurrency until completion.
Retry with the original key and bytes to recover its handle.

Release is idempotent. Release by key also prevents a delayed upload with that
key from recreating the image. An explicitly released key cannot be reused;
new content requires a new key.

### Image lifetime and recovery

Handles belong to the authenticated user, deployment, and uploading session.
Keep that session active while using them; closing it releases its images, and
handles cannot be used after session loss or by another user.

To keep an image after its session ends, upload it with `session_scoped=False`:

```python
image = session.upload_image(image_bytes, session_scoped=False)
```

Any session of the same user can then submit the handle until it is released or
expires as described below. It counts against the image quota until then, so
release it once no request needs it; `release_image` works from any session.
Restoring an expired unscoped image with its original key requires its uploading
session to be active; otherwise upload the bytes again under a new key.

Images expire after **six hours without an accepted request referencing them**.
Submitting sampling, forward, or forward/backward work refreshes all referenced
images for another six hours, provided all references are valid. Session
heartbeats alone do not refresh them. There is no client TTL control or renewal
RPC. An accepted request remains valid even if its images expire or are released
while it is queued or executing; later requests must still use valid handles.

An expired reference rejects the entire submission before it is queued. The SDK
raises `river.RiverConnectionError` with `status_code="FAILED_PRECONDITION"`,
`error_code="IMAGE_EXPIRED"`, and `image_id` identifying an expired image. Other
images in that rejected request are not refreshed. In the same active session,
re-upload identical bytes using the original idempotency key to restore the
**same handle ID**, then resubmit. Explicit release is permanent and cannot be
reversed this way.

For the single-image prompt above, while its session is still active:

```python
try:
    samples = client.sample(
        prompts=prompt.prompt, images=prompt.images, base_model=base_model,
    )
except river.RiverConnectionError as error:
    if error.error_code != "IMAGE_EXPIRED" or error.image_id != image.id:
        raise
    session.upload_image(original_bytes, idempotency_key=upload_key)
    samples = client.sample(
        prompts=prompt.prompt, images=prompt.images, base_model=base_model,
    )
```

For multiple images, keep a mapping from handle IDs to original bytes and upload
keys, and restore each expired reference before retrying. Reusing or restoring
an image handle does not guarantee a KV-cache hit.

To resume in a **new session**, keep original bytes in your own durable storage,
re-upload them, and replace the old handles in saved messages or training data.
Handle metadata alone cannot recover the bytes. Use the checkpoint image store described below to persist these bytes.

### Storage limits and compatibility

Default upload quotas are **64 GiB and 100,000 images per authenticated user**,
shared across all sessions and API keys, with no separate session quota.
Pending uploads and images awaiting cleanup can still count toward usage;
releasing an image may not free capacity immediately. Once cleanup finishes,
expired or released images no longer consume quota. Historical upload keys do
not accumulate a lifetime quota charge. Restoring an expired image needs available
capacity, just like a new upload.

Quota rejection raises `river.RiverConnectionError` with
`status_code="RESOURCE_EXHAUSTED"` and `error_code="IMAGE_QUOTA_EXCEEDED"`.
Release unused images and retry when capacity is available. Releases and session
closure still work at quota. Upload concurrency does not increase storage quotas;
normal per-image, request, training datum, image-count, and context limits still
apply to handles.

Older endpoints return `UNIMPLEMENTED` for image uploads. The client does not
silently fall back to inline images. Inline bytes remain supported independently
of handles. The RL wrapper checks `session_image_handles_v1` during preflight.

### RL checkpoints and resume


Uploads keep a temporary local copy until `Client.close()`. Persist image bytes
in the checkpoint store for recovery after process exit.
When `rl.AsyncTrainer` saves a checkpoint, it copies every referenced image into
`<run_dir>/images/<sha256>` before atomically committing `trainer.json`. This
includes dataset references, pending trajectories, environment snapshots, and
optimizer replay data. Repeated content is stored once. Images no longer referenced
by the latest committed state are pruned after that commit succeeds.

Keep the entire checkpoint directory on durable local/shared storage. Backing up
only `trainer.json` is insufficient.

Checkpoints use storage version 8: every array, message and span is written
once, into files of its rollout group, and a save writes only what is new plus
an index of references to it, so a save's cost follows what changed, not the
size of the run's state. A group's files are deleted once it has trained and
nothing refers to them, so disk use follows the rollouts in flight.

Checkpoints written by river-client 0.20.0 to 0.23.0 (storage versions 4 and 5)
resume and migrate to storage version 8 on the next save, which older clients
cannot resume. The trainer refuses until you opt in: back up the run directory,
then set `RIVER_RL_MIGRATE_CHECKPOINT=1`. The migration keeps the older state in
`<run_dir>/checkpoint-v<version>-backup/` for a rollback, and reads it whole
into memory once. Checkpoints from river-client 0.19.0 and older are refused;
migrate them with river-client 0.23.0 first.

When resuming with a new session, the trainer
verifies the bytes, re-uploads them with deterministic per-session keys, and
rewrites every saved handle before replaying updates or recovering rollouts.
Fingerprints identify image content and dimensions, so new handle IDs do not
change the training recipe. Missing or corrupt image bytes fail recovery explicitly.

Custom checkpoint users can use `river.ImageStore(directory)` to store bytes with
`put(data)`, and `await session.restore_images(decoded_state, image_store=store)`
to re-upload and remap handles in dict/list state. Store both the serialized state
and all referenced bytes before ending the original session. Handle metadata alone
cannot recover the image. The standard RL trainer manages this automatically.

### RL image limits and sampling batches

There is no extra 16-image limit in the RL wrapper: `Budget.max_images=None` by
default. Model and API limits still apply. An `Env.reset` or `Env.on_turn`
implementation can await `session.upload_image_async` while other trajectories
continue sampling.

`Schedule.max_batch` and `Schedule.max_batch_bytes` (256 MiB by default) limit
sampling submission batches. The byte estimate includes image sizes even when
using handles, so a small handle does not bypass the target. A single prompt
above the byte target is submitted alone and remains subject to API limits.
These settings affect transport batching, not group membership, advantages, or
rollout admission, and can change on resume. The sampling metric
`peak_batch_bytes_estimate` reports the largest submitted estimate.

Multimodal RL requires `prompt_token_echo_v1` to align sampled tokens with training
data. Ensure your endpoint advertises it before starting an image rollout.

## Example 1 — minimal SFT loop

```python
import os
import river_client as river
from river_client.renderers import get_renderer, TrainOnWhat

BASE_MODEL = "Qwen/Qwen3.6-35B-A3B-FP8"

client = river.Client(api_key=os.environ["RIVER_API_KEY"], endpoint="api.river.ai")
renderer = get_renderer(BASE_MODEL)

with client.session() as session:
    model = session.create_model(base_model=BASE_MODEL, lora=river.LoraConfig(rank=16))

    for step, batch in enumerate(batches):   # batch: list of message lists
        data = [
            renderer.build_training_example(
                messages, train_on=TrainOnWhat.LAST_ASSISTANT
            ).to_dict()
            for messages in batch
        ]
        fb, opt = model.train_step(data, lr=1e-4, loss_fn="cross_entropy",
                                   grad_clip_norm=1.0)
        print(f"step {model.step}  loss_mean={fb.metrics['loss_mean']:.4f}  "
              f"grad_norm={opt.metrics.get('grad_norm')}")

        if step % 50 == 0 and step > 0:
            ckpt = model.save_weights(f"step_{step:06d}")   # includes optimizer state
```

## Example 2 — GRPO-style RL loop

Sample from the live training weights (`model.sample` routes through the
inference pool — no separate inference session), score, build pre-shifted RL
datums, `train_step` with `importance_sampling`:

```python
import os
import river_client as river
from river_client.renderers import get_renderer

BASE_MODEL = "Qwen/Qwen3.6-35B-A3B-FP8"
GROUP_SIZE = 16

client = river.Client(api_key=os.environ["RIVER_API_KEY"], endpoint="api.river.ai")
tokenizer = river.load_tokenizer(base_model=BASE_MODEL)
renderer = get_renderer(BASE_MODEL, tokenizer=tokenizer)

with client.session() as session:
    model = session.create_model(
        base_model=BASE_MODEL,
        lora=river.LoraConfig(rank=16, train_unembed=True),
    )

    for batch_idx, rows in enumerate(batches):   # rows: [{"question", "answer"}, ...]
        # 1. Render + tokenize prompts client-side, sample with prompt_token_ids
        #    so the datum's prompt tokens exactly match what the sampler ran.
        prompt_token_lists = [
            tokenizer.encode(
                renderer.build_prompt_str(
                    [{"role": "user", "content": row["question"]}]),
                # The rendered template already carries its special tokens —
                # the default add_special_tokens=True would prepend a
                # duplicate BOS on tokenizers that define one, malforming
                # the prompt and shifting ob_len by one.
                add_special_tokens=False,
            )
            for row in rows
        ]
        sample_groups = model.sample(
            prompt_token_ids=prompt_token_lists,
            num_samples=GROUP_SIZE,
            max_tokens=512,
            stop=renderer.get_stop_strings(),
        )   # list[list[Sample]] — Sample has .tokens/.text/.logprobs/.stop_reason

        # 2. Score and build training data
        train_data = []
        for prompt_tokens, samples, row in zip(prompt_token_lists, sample_groups, rows):
            rewards = [score(s.text, row["answer"]) for s in samples]
            mean_r = sum(rewards) / len(rewards)
            if all(r == mean_r for r in rewards):
                continue   # zero advantage everywhere → zero gradient, skip

            for sample, reward in zip(samples, rewards):
                advantage = reward - mean_r
                ob_len = len(prompt_tokens)
                full_ids = prompt_tokens + sample.tokens
                # Pre-shifted: the last prompt position predicts the first
                # response token, so response signal starts at ob_len-1;
                # the trailing 0.0 is the always-masked no-next-token slot.
                # Requires ob_len >= 1 (always true for a rendered chat
                # template) — at ob_len == 0 the padding clamps to [] and
                # these arrays end up one longer than input_ids.
                train_data.append({
                    "input_ids": full_ids,
                    "attention_mask": [1] * len(full_ids),
                    "old_logprobs": [0.0] * (ob_len - 1) + sample.logprobs + [0.0],
                    "advantages": ([0.0] * (ob_len - 1)
                                   + [advantage] * len(sample.tokens) + [0.0]),
                })

        # 3. One pipelined step
        if train_data:
            fb, opt = model.train_step(train_data, lr=4e-5,
                                       loss_fn="importance_sampling")
            print(f"step {model.step}  kl={fb.metrics['kl']:.4f}  "
                  f"mean_ratio={fb.metrics['mean_ratio']:.3f}")

        if batch_idx % 20 == 0 and batch_idx > 0:
            model.save_weights(f"step_{batch_idx:06d}")
```

## Example 3 — pipelined steps with submit_train_step

Overlap training with data preparation (or the next rollout phase) and inspect
both outcomes independently:

```python
pending = None
for batch in batches:
    data = build_data(batch)          # overlaps with the in-flight step
    if pending is not None:
        pending_fb, pending_opt = pending
        try:
            fb = pending_fb.result()
            print(f"step {model.step}  loss_mean={fb.metrics['loss_mean']:.4f}")
        except river.RiverError as e:
            # The optimizer step was already submitted and may still have
            # applied — resume from the last checkpoint rather than guessing.
            print(f"forward_backward failed: {e}")
        try:
            pending_opt.result()
        except river.RiverError as e:
            print(f"optim_step failed: {e}")
    pending = model.submit_train_step(data, lr=1e-4, loss_fn="cross_entropy")

if pending is not None:
    pending_fb, pending_opt = pending
    pending_fb.result()
    pending_opt.result()
```

## Example 4 — two models: distill a big teacher into a small student

Only the *student* needs a training model. The teacher is just sampled:
`session.sample(..., base_model=TEACHER)` (or stateless `client.sample`) hits
the inference pool directly — no second `create_model`, no extra training
allocation. One hard requirement: for token-level distillation the teacher
and student must **share a tokenizer/vocab** (typically a larger and smaller
checkpoint of the same model family) — token ids from a foreign vocab train
garbage without any error.

Teacher-generates flavor: sample from the teacher with `logprobs=K` and train
the student on the teacher's **top-K distribution** via the 2-D
`cross_entropy` targets from the loss table:

```python
import math
import os

import river_client as river
from river_client.renderers import get_renderer

TEACHER = "<big-checkpoint>"    # generation only — no training session
STUDENT = "<small-checkpoint>"  # must share the teacher's tokenizer/vocab
K = 8

client = river.Client(api_key=os.environ["RIVER_API_KEY"], endpoint="api.river.ai")
tokenizer = river.load_tokenizer(base_model=STUDENT)
renderer = get_renderer(STUDENT, tokenizer=tokenizer)

with client.session(experiment="distill-teacher-student") as session:
    student = session.create_model(base_model=STUDENT, lora=river.LoraConfig(rank=16))

    for step, questions in enumerate(batches):
        prompt_token_lists = [
            tokenizer.encode(
                renderer.build_prompt_str([{"role": "user", "content": q}]),
                add_special_tokens=False)
            for q in questions
        ]

        # 1. Teacher generates, carrying its top-K distribution per position.
        teacher_groups = session.sample(
            prompt_token_ids=prompt_token_lists,
            base_model=TEACHER,
            max_tokens=512,
            logprobs=K,
            stop=renderer.get_stop_strings(),
        )

        # 2. Soft-target datums: [T, K] target_tokens/weights. Row p-1+j
        #    holds the teacher's top-K for response token j (prediction-
        #    position indexing, as everywhere else). Requires p >= 1
        #    (always true for a rendered chat template): at p == 0 the
        #    p-1+j index wraps to the last row and silently shifts every
        #    teacher target one position early.
        data = []
        for prompt_tokens, group in zip(prompt_token_lists, teacher_groups):
            t = group[0]
            full_ids = prompt_tokens + t.tokens
            T, p = len(full_ids), len(prompt_tokens)
            target_tokens = [[0] * K for _ in range(T)]
            weights = [[0.0] * K for _ in range(T)]
            top = t.top_logprobs
            assert top is not None
            n_scored = len(top)
            for j, (ids, logprobs) in enumerate(zip(top.token_ids, top.logprobs, strict=True)):
                present = ids >= 0  # exclude padded candidates
                assert present.any(), "teacher returned an empty generated row"
                probs = [math.exp(float(lp)) for lp in logprobs[present]]
                z = sum(probs) * n_scored     # renormalize over K, mean-style
                for k, (token_id, prob) in enumerate(zip(ids[present], probs, strict=True)):
                    target_tokens[p - 1 + j][k] = int(token_id)
                    weights[p - 1 + j][k] = prob / z
            data.append({
                "input_ids": full_ids,
                "attention_mask": [1] * T,
                "target_tokens": target_tokens,   # [T, K] int
                "weights": weights,               # [T, K] float
            })

        fb, opt = student.train_step(data, lr=1e-4, loss_fn="cross_entropy")
        print(f"step {student.step}  loss_mean={fb.metrics['loss_mean']:.4f}")
```

For plain hard-target KD, drop `logprobs=K` and build Example-1-style flat
data from the teacher's `t.tokens` (weight the response predictions,
positions `p-1 … T-2`).

**On-policy distillation** — the stronger variant when the student must be
good on *its own* trajectories: sample from the **student**
(`student.sample(...)`, as in Example 2), score those exact tokens under the
teacher with the prompt-logprob trick, and use the per-token gap as the
advantage in an `importance_sampling` step:

```python
full_ids = prompt_tokens + sample.tokens
scored = session.sample(
    prompt_token_ids=[full_ids],
    base_model=TEACHER,
    max_tokens=1,                  # must generate ≥ 1 token; we only want
    return_prompt_logprobs=True,   # the prompt-position scores
)
teacher_lp = scored[0][0].prompt_logprobs[len(prompt_tokens):len(full_ids)]
advantages = [KL_COEF * (t_lp - s_lp)          # push where teacher > student
              for s_lp, t_lp in zip(sample.logprobs, teacher_lp, strict=True)]

# Example-2 layout, but the advantage slot takes this per-token VECTOR —
# concatenate it in place of Example 2's broadcast scalar:
ob_len = len(prompt_tokens)
datum = {
    "input_ids": full_ids,
    "attention_mask": [1] * len(full_ids),
    "old_logprobs": [0.0] * (ob_len - 1) + sample.logprobs + [0.0],
    "advantages": [0.0] * (ob_len - 1) + advantages + [0.0],
}
# Collect datums across samples, then train with loss_fn="importance_sampling".
```

This is per-token reverse-KL minimization against the teacher — no reward
function needed — and it composes with everything above (batch the scoring
calls, run the loop with `train_step`, wrap it in the auto-recovery
skeleton).

## Logprobs — what comes back and what it's for

Every `Sample` always carries `.logprobs` — the sampling policy's per-token
log probabilities, aligned with `.tokens`. Two opt-ins add more:

```python
groups = model.sample(
    prompts,
    return_prompt_logprobs=True,   # also score every prompt position
    logprobs=5,                    # top-K alternatives at each position
)
s = groups[0][0]
s.logprobs             # sampled-token logprobs (aligned with s.tokens)
s.prompt_logprobs      # per-token logprobs over the prompt
s.prompt_token_ids     # the server's exact prompt tokenization, echoed back
s.top_logprobs         # TopLogprobs or None: read-only token_ids/logprobs [T, K] arrays
s.prompt_top_logprobs  # same, for prompt positions; -1/-inf padding is not a candidate
s.model_step           # training step the weights had when this was sampled
```

On the training side, `ForwardResult.logprobs` holds per-datum arrays of
per-token logprobs under the *trainer's* current weights (for top-K
cross-entropy: the weight-normalized expected logprob per position). And
`model.forward(data, loss_fn=...)` runs a forward-only pass — loss and
logprobs with no gradient update — when you want pure scoring.

What each is for:

- **`Sample.logprobs` → RL `old_logprobs`.** The denominator of the
  importance-sampling ratio. Use the sampler's values verbatim — recomputing
  them client-side or with a different tokenization silently corrupts the
  ratio.
- **Sampler↔trainer KL diagnostics.** Compare `Sample.logprobs` against
  `ForwardResult.logprobs` for the same response tokens (a low-variance
  estimator like k3 works well). Nonzero divergence at the *first* step of a
  batch means your datums are misaligned (tokenization skew, wrong offsets);
  growing divergence across a pipelined loop measures how off-policy your
  samples have drifted.
- **`prompt_logprobs` → scoring fixed text.** Likelihood/perplexity of a
  candidate answer under the current policy: rerank or best-of-n without a
  reward model, filter training data by model likelihood, or A/B a checkpoint
  against base weights on held-out text (`session.sample(...,
  checkpoint=...)` returns the same fields).
- **`prompt_token_ids` → exact alignment.** When you sampled with `prompts`
  strings, the server's tokenization may differ from your client-side one;
  build RL datums from the echoed ids, not from re-encoding the text.
- **`top_logprobs` → distillation targets.** The teacher's top-K ids and
  probabilities per position feed directly into the 2-D top-K
  `cross_entropy` (`target_tokens`/`weights` of shape `[T, K]`) for
  soft-target distillation.
- **`model_step` → off-policy bookkeeping.** In pipelined RL, records how
  many optimizer steps behind the sampler was when it generated the batch.

Cost: both opt-ins are off by default for a reason. `logprobs=K` roughly
halves sampler throughput; `return_prompt_logprobs=True` materializes
full-vocab logits across the whole prompt during prefill, which is expensive
on long prompts. Request them only when the loop actually consumes them.

## Expert routing (MoE sampler↔trainer fidelity)

The served model families are Mixture-of-Experts: a router picks top-k
experts per token per layer. Sampling and training run on different stacks
(inference engine vs trainer — different kernels, batch shapes, numerics), so
near-tie router decisions can *flip* between them. When that happens in RL,
the trainer computes gradients through a different expert mixture than the
one that actually generated the sample — an MoE-specific source of
sampler↔trainer divergence on top of tokenization and precision. The client
gives you one tool to measure it and one to eliminate it:

```python
# 1. Capture routing while sampling.
sample_groups = model.sample(
    prompt_token_ids=prompt_token_lists,
    num_samples=GROUP_SIZE,
    max_tokens=512,
    return_expert_routing=True,
)

# 2. Splat the routing handle into every datum.
train_data = []
for prompt_tokens, samples in zip(prompt_token_lists, sample_groups):
    for sample in samples:
        train_data.append({
            "input_ids": prompt_tokens + sample.tokens,
            # ... old_logprobs / advantages exactly as in Example 2 ...
            **sample.routing_datum_keys(required=True),
        })

# 3. Replay and/or measure during the training step.
fb, opt = model.train_step(
    train_data, lr=4e-5, loss_fn="importance_sampling",
    force_routing_replay=True,        # gradients flow through the sampled experts
    compute_expert_flip_metric=True,  # measure routing disagreement
)
print(fb.metrics["expert_flip/per_token_expert_rate"])   # ∈ [0, 1]
```

- **`compute_expert_flip_metric=True`** (diagnostic, independent of replay)
  compares the sampled routing against the trainer's own routing per token
  and MoE layer, and emits `expert_flip/per_token_expert_rate` — the fraction
  of individual top-k expert slots that differ.
- **`force_routing_replay=True`** (the fix) makes the trainer replay the
  sampled expert *selection* while recomputing the routing weights at those
  experts with its live gate — the gradient flows through the same experts
  that produced the sample.
- Both require the routing keys on **every** datum in the batch —
  `sample.routing_datum_keys(required=True)` raises a clear error when a
  sample carries no capture (non-MoE model, or capture unavailable).
- The capture is an opaque server-minted `handle` on
  `Sample.expert_routing`; round-trip it via `routing_datum_keys()` and don't
  parse the `topk_ids` bytes (inspection only).
- The capture covers the prompt the sampler ran. Token-form prompts without
  images (`prompt_token_ids=` / text-only `model_input=`) ran exactly the
  submitted ids, which `Sample.prompt_token_ids` reports. With text or image
  prompts, pass `return_prompt_token_ids=True` to get the sampler's
  tokenization (the model must support `prompt_token_echo_v1`); routing
  capture alone does not echo it. Either way you avoid the
  `return_prompt_logprobs` prefill cost.

### Routing chunks for multi-turn conversations

A capture covers the whole sequence of the request that wrote it, prompt
included. In a multi-turn conversation every turn stores the earlier turns
again, and the datum replays its last capture, in which the earlier turns'
generated tokens were read back as prompt. Where the model lists the
`routing_chunks_v1` feature, `routing_start` makes a request store only the
rows from a position on, so each turn stores the rows that no earlier turn
stored and the datum replays the routing that sampled each token:

```python
start, samples = 0, []
for prompt_ids in turn_prompts:          # each turn's whole prompt
    sample = model.sample(
        prompt_token_ids=prompt_ids,
        max_tokens=512,
        return_expert_routing=True,
        routing_start=start,
    )[0][0]
    samples.append(sample)
    if sample.expert_routing.end is not None:
        start = sample.expert_routing.end

datum = {
    "input_ids": prompt_ids + sample.tokens,   # the whole conversation
    # ... old_logprobs / advantages ...
    **river_client.routing_chunk_datum_keys(samples),
}
```

- `routing_start=None` (the default) captures the whole sequence, as above.
  An integer stores the rows from that position of the prompt-plus-output
  sequence on. `"generated"` stores only the rows that produced the generated
  tokens. The batch calls also take a list with one value per prompt.
- `Sample.expert_routing.chunk_start` and `.num_tokens` report the range the
  server stored, and `.end` is the position after it. Always pass a reply's
  `.end` as the next `routing_start`. Positions count the sampler's own
  sequence, with images expanded, so do not count tokens yourself.
- `routing_chunk_datum_keys(samples)` returns the `expert_routing_handle` for
  the conversation's samples in order. The server admits a datum only when its
  chunks cover it exactly, from position 0 to its length minus one, and
  rejects a gap or an overlap with `FAILED_PRECONDITION`. A datum may list at
  most 8192 chunks; the helper raises for a longer conversation.
- `routing_start` requires `return_expert_routing=True` and the model feature
  `routing_chunks_v1` (`model.get_server_capabilities().model_features`). The
  call raises `RiverError` before sending when the model does not list it.
- A server may skip a capture for some turns. `expert_routing.end` is then
  `None`: keep the previous `start`, and the next chunk covers that turn too.
- A reply whose `chunk_start` is `None` is a capture of the whole sequence:
  the server stopped storing chunks for the model, or an older sampler
  answered. `.end` and `routing_chunk_datum_keys` handle it like a chunk that
  starts at 0.
- With `allow_routing_fallback=True` on `forward_backward`, a datum whose
  chunk the server has already deleted trains with trainer-computed routing.

`rl.RolloutEngine` does all of this for its trajectories; see
[multi-turn RL](references/multi-turn-rl.md#routing-replay).

## Loss functions and learning rates

All losses are **SUM-reduced over tokens** — loss magnitude scales with batch
size and sequence length, so use lower LRs than with mean-reduced losses:

| loss_fn | use for | config kwargs | starting LR |
|---|---|---|---|
| `cross_entropy` | SFT; also top-K soft targets via 2-D `target_tokens`/`weights` `[T, K]` | — | `1e-4` |
| `importance_sampling` | on-policy single-epoch RL (GRPO-style), unclipped | — | `4e-5` |
| `ppo` | multi-epoch on the same batch, two-sided clip | `clip_low`, `clip_high` | `1e-5`–`4e-5` |
| `cispo` | stale/off-policy samples, upper-only stop-gradient clip | `eps_max` (default 6.0) | `1e-5`–`4e-5` |
| `echo_cispo` | CISPO plus next-token prediction on environment/tool observations | `eps_max`, `echo_coef` (default 0.05) | `1e-5`–`4e-5` |
| `dro` | policy gradient plus a quadratic behavior-policy anchor | `beta` (default 0.05) | `1e-5`–`4e-5` |

`echo_cispo` takes the usual CISPO fields plus a non-negative, per-token
`echo_weights` array in each datum. `advantages` selects assistant action
positions for the clipped policy objective; `echo_weights` selects observation
positions for ordinary cross-entropy. Observation tokens do not receive an
importance ratio or policy advantage. Keep the masks disjoint; the
`echo_policy_overlap_count` metric reports accidentally double-supervised
positions. Arrays are prediction-position aligned:
`echo_weights[i]` weights `target_tokens[i]` (or `input_ids[i + 1]` when River
creates the default causal targets). For ECHO-style per-trajectory
normalization, set each selected observation position to
`1 / observation_token_count`. Pass `echo_weights` only to
`forward_backward`/`train_step`; `optim_step` needs no additional argument.
When `logprob_temperature != 1`, CISPO uses the tempered rollout policy while
ECHO still trains the raw model distribution, so the implementation evaluates
both cross-entropies per chunk.

For rollouts sampled with top-k/top-p, sample with
`return_sampling_log_mass=True`, pass `logprob_top_k` / `logprob_top_p` to
`importance_sampling`, `ppo`, `cispo`, `echo_cispo`, or `dro`, and give each
datum `sampling_log_masses` aligned with `old_logprobs` (the RL trainer does
all of this from the engine). The loss then trains the filtered policy the
sampler drew from, with exact filtered-policy importance ratios; returned
logprobs stay unfiltered.

RL metrics come back on `ForwardResult.metrics`: raw sums plus derived
`mean_ratio`, `kl`, `entropy` (and `clip_frac` / `truncation_frac` for
ppo/cispo/echo_cispo; `filter_mass` with a sampling filter). `cross_entropy` returns `loss`, `loss_sum`, `loss_mean`,
`num_tokens`, `weight_sum`. `echo_cispo` additionally returns `echo_loss`,
`echo_penalty`, `echo_loss_sum`, `echo_penalty_sum`, `echo_weight_sum`,
`num_echo_tokens`, and `echo_policy_overlap_count`. The two derived metrics
(`echo_loss` and `echo_penalty`) are omitted when `echo_weight_sum` is zero.

## Checkpointing

```python
ckpt = model.save_weights("my_ckpt")                    # training mode: weights + optimizer
model.load_weights(ckpt.path, load_optimizer=True)      # or pass checkpoint= to create_model
sampler_ckpt = model.save_weights("for_infer", mode="inference")   # PEFT, no optimizer
```

`session.create_model(..., checkpoint=ckpt)` restores step and optimizer state
automatically when given a `Checkpoint` object.

When using `river_client.rl` checkpointing, journal recovery reuses the recorded
sequences, behavior logprobs, advantages and optimizer parameters. With
`routing_replay=True`, recovered journal updates and saved trajectories reuse
their sampler routing captures while the server still holds them; a missing or
expired capture falls back to trainer-computed routing with a warning, so such
updates may differ from the originals. A resumed trajectory's next sampling turn
provides a fresh full-prefix capture, or, where the engine stores routing in
chunks, the chunk that follows its saved ones.

### Temporary checkpoints

For short-lived sampling or recovery checkpoints, skip the cloud upload:

```python
checkpoint = model.save_weights("sampling", mode="inference", durable=False)
```

A `durable=False` checkpoint stays only on River's shared training storage,
24 hours by default; pass `ttl=datetime.timedelta(...)` for another lifetime
within the server's retention cap (1 year at most, also the durable default).
It cannot be restored after it expires or if that storage copy is lost. The SDK
requires the endpoint's `temporary_checkpoints_v1` capability. Changing an
existing checkpoint's durability requires a new name or `immutable=True`. Give
a temporary checkpoint a TTL that outlives every consumer, including the SDK's
waits for saves and sampling (up to 24 hours), plus margin.

`river_client.rl.AsyncTrainer` uses temporary checkpoints for LoRA per-step
sampling snapshots and for rolling recovery saves in both LoRA and full-weight
training (`Checkpointing.weights_every`). Each
recovery save expires `Checkpointing.recovery_ttl_seconds` after creation,
seven days by default; set it within the server's retention cap and resume
before the base expires. Recovery also needs the complete local run directory.
The trainer never deletes checkpoints itself. Completed runs save a final
checkpoint with `durable=True`. LoRA final checkpoints, explicit milestones,
and ordinary LoRA evaluation jobs use cloud storage. Full-weight evaluation
uses temporary immutable exports, normally retained for 24 hours. Full-weight training saves
stay on shared storage, where `durable` selects only the default TTL.
A custom model object
passed to the trainer must accept `durable` and `ttl` on `save_weights`.

On resume, unfinished rollouts pinned to a temporary snapshot restart from their
environment's initial state, even after a short pause: recovery republishes only
the current policy, and older pins may have expired. Completed rollout data is
kept, and each restarted rollout samples one fresh policy for its whole
trajectory.

## Full-weight training

Full-weight training updates model weights directly. For MoE models, this
includes expert weights; router training is optional. Use the actual base-model
name and select the training mode with `full_weight=True`. The endpoint chooses
its trainer and sampler internally. Examples include `Qwen/Qwen3.6-35B-A3B`,
`Qwen/Qwen3.8-27B`, `zai-org/GLM-5.3-Flash`, and `zai-org/GLM-5.3` (744B).
Availability depends on the endpoint and your access. A distinct source
checkpoint, such as `zai-org/GLM-5.3-Flash-BF16`, keeps its own model name.

Query capabilities for your model: `canonical_base_model_v1` indicates support
for selecting full-weight training by its base-model name. Existing deployment
aliases remain accepted for older scripts; do not use them in new scripts.
When resuming an existing RL run, keep the original `create_model(base_model=...)`
argument. Its checkpoint identity stays stable even when `model.base_model`
starts reporting the canonical name after an upgrade.

The same client API applies across supported models. Pass `full_weight=True`
instead of `lora` (exactly one is required):

```python
BASE_MODEL = "Qwen/Qwen3.6-35B-A3B"
model = session.create_model(
    base_model=BASE_MODEL,
    full_weight=True,
    timeout=3600,
)
model.forward_backward(data, loss_fn="cross_entropy")
model.optim_step(lr=1e-5, beta1=0.9, beta2=0.95, weight_decay=0.01, grad_clip_norm=1.0)
checkpoint = model.save_weights("step1", mode="training", immutable=True, timeout=3600)
model.load_weights(checkpoint, load_optimizer=True, timeout=3600)
```

Loss functions and gradient normalization match LoRA; `optim_step` sets AdamW
hyperparameters on each update. For MoE models, routers stay frozen unless you
pass `train_router=True` (full-weight only); the routing correction bias stays
fixed either way. Recreate the model with the same `train_router` setting when
restoring a training checkpoint. LoRA and full-weight checkpoints cannot be
loaded into each other's models.

Checkpoints hold FP32 master weights, Adam moments, optimizer parameters, and
the step, and cannot be downloaded. Training saves require `immutable=True`;
repeated names create separate checkpoint URIs with independent retention, so
keep the returned URI. Training saves never upload to cloud storage; `durable`
selects only the default TTL. Checkpoints do not include your dataset cursor,
sampler state, or learning-rate schedule; persist those in your driver.
The server also saves automatic checkpoints periodically;
`model.latest_auto_checkpoint()` returns the newest, which loads like a saved
checkpoint.

Sampling requires the model to advertise `full_weight_rl_v1`:
its run owns a sampler. The SDK resolves the source tokenizer from the server;
build the renderer with `get_renderer(BASE_MODEL, tokenizer=model.tokenizer)`
to honor any tokenizer override configured for the model.
`rl.AsyncTrainer` refreshes the sampler with
`save_weights(mode="publish")`, which stores nothing. When `Checkpointing` is
configured, it also saves immutable training checkpoints every `weights_every`
optimizer updates and a final checkpoint on completion. Automatic checkpoints
can provide a newer recovery base between these saves. Resuming the same run
uses the server's committed policy; a new run loads the newest recorded training
checkpoint with its optimizer state, or the previous run's automatic checkpoint
if that run committed a newer one after the trainer last saved its state (as
when the driver dies during a step). The trainer never replays full-weight
updates. If same-run recovery cannot establish that the resumed policy follows
the saved one, it writes a recovery checkpoint before replacing the saved state.
After loading a temporary checkpoint, it records the new run's automatic
copy of the same policy when available, so later resumes can outlive the source's
expiry. Durable explicit checkpoints take precedence at the same step.
If updates are lost on the server, the trainer
raises `rl.PolicyRewoundError`; rerun it with the same `Checkpointing`
directory. `rl.Evaluator` uses `CheckpointSampler` for full weights and requires
`full_weight_checkpoint_sampling_v1` on the server.
`save_weights(mode="inference")`
on an RL run writes a full Hugging Face export (`immutable=True`), one at a
time and rate-limited; use `"publish"` for per-step sampling.

For a live full-weight model, `rl.RolloutEngine` defaults to segment sampling
with zero KV staleness and refill allowed. Explicit trajectory pinning is
rejected because published weights can change during generation. To reuse KV
from earlier requests across policy changes, pass a positive `KVCache.max_staleness`
with `on_limit="refill", allow_reprefill=True`. This bounds KV age at prefill
admission; token policies may advance during the request. See
[sampling policy and overlap](references/multi-turn-rl.md#sampling-policy-and-overlap).

## Dedicated streaming inference — serving a checkpoint

**Gated feature — disabled by default.** Contact River to enable dedicated
deployments for the team and the checkpoint's base model before writing code
against these APIs. Use a team API key with that access; personal API keys
cannot create deployments. Installing or upgrading `river-client` does not
enable access. Creation and capacity increases (including resuming from zero)
require an active team/model grant. Existing deployments can still be scaled
down or deleted after that grant is revoked.

Create capacity with the River client, then use the standard OpenAI client
(install `openai` alongside `river-client`).

```python
from openai import OpenAI

deployment = client.create_deployment(
    checkpoint=checkpoint,
    prefill_replicas=2,
    decode_replicas=2,
    wait=True,
)
# Alternatively: client.create_deployment(checkpoint, unified_replicas=2, wait=True)
# Optional, where the server offers naming: name="reviewer" gives an id such as dep-reviewer-a1b2c3
# (1-8 characters: a lowercase letter, then lowercase letters, digits or
# single hyphens). The name is permanent and visible in URLs, logs and metrics.

inference = OpenAI(api_key="your-river-key", base_url=deployment.base_url, max_retries=8)
# Existing inference code and its model argument can stay unchanged.
with inference.chat.completions.create(
    model="your-existing-model",
    messages=[{"role": "user", "content": "Hello"}],
    stream=True,
) as stream:
    for chunk in stream:
        if chunk.choices:
            print(chunk.choices[0].delta.content or "", end="", flush=True)

with inference.responses.create(
    model="your-existing-model", input="Hello", store=False, stream=True,
) as stream:
    for event in stream:
        if event.type == "response.output_text.delta":
            print(event.delta, end="", flush=True)
        elif event.type in ("response.completed", "response.incomplete", "response.failed"):
            final_response = event.response

active_deployments = client.list_deployments()
usage = client.get_deployment_usage(deployment.id)

client.scale_on_target(deployment.id, decode_replicas=3)
client.delete_deployment(deployment.id, wait=True)
```

The returned URL selects the checkpoint; it cannot be overridden by the
request's model. Provisioning and scaling are asynchronous. The backend chooses
the hardware and preloads one adapter per engine. Scale both PD roles to zero
to stop capacity, and scale both back up to resume on the same URL.

The OpenAI SDK retries connection failures and retryable HTTP errors before a
stream starts. It does not resume an interrupted stream. The application must
handle a failed or incomplete stream and decide whether to start a new request.
Responses are stateless: pass conversation history in each request. Stored
responses, `previous_response_id`, and background mode are unsupported.
Inspect the terminal Responses event's status: exhausting the output budget
returns `response.incomplete` with `incomplete_details.reason="max_output_tokens"`.
The budget includes reasoning tokens. The OpenAI Python 2.6.1 streaming helper's
`get_final_response()` requires `response.completed`; the typed event iterator
above also exposes incomplete and failed responses without a custom client.

`list_deployments()` returns the caller's non-deleted deployments, including
provisioning and scaled-to-zero deployments, with desired, allocated and ready
replica counts. Use `include_deleted=True` to include deletion tombstones.

Scaling every role to zero drains the GPU workers and then stops the deployment's
SMG and frontend pods. The endpoint identity, URL, and checkpoint are retained;
scaling back up recreates the proxies automatically. Deleting the deployment
removes its resources after draining.

`get_deployment_usage` returns capacity events and requested GPU-hours per role.
Requested time starts when create/scale is accepted and stops at scale-to-zero
or delete acceptance, including provisioning and outage time; observed
allocation/readiness is recorded separately.
Inference requests do not generate dedicated token-billing records.

## Fuse and quantize a LoRA checkpoint (river_client.ptq)

Fold a trained LoRA checkpoint back into its quantized base weights (`FP8` /
`NVFP4` / `MXFP4`) to produce a standalone full-weight inference checkpoint.
Fused checkpoints run at full native serving speed on
`client.create_deployment(checkpoint=job.output_uri, ...)` (no LoRA adapter
overhead) and download directly as standard Hugging Face shards — unlike PEFT
`merge_and_unload()`, which dequantizes and inflates the model to BF16.

```python
from river_client import ptq

# Pass in-memory token sequences (list[list[int]], 2D np.ndarray, or
# train_step datum dicts) — serialized directly to protobuf over gRPC.
calibration_tokens = [
    tokenizer.encode(text, add_special_tokens=False) for text in calibration_texts
]

job = ptq.run_ptq_job(
    client,
    checkpoint,                   # "river://<run_id>/weights/<name>" or Checkpoint
    mode="gptq",                  # recommended default; or "rtn" (calibration-free)
    calibration=calibration_tokens,
    name="fused-v1",
)
print(job.output_uri)             # river://<run_id>-ptq/weights/fused-v1

# Serve at native full-weight speed:
deployment = client.create_deployment(checkpoint=job.output_uri, unified_replicas=2, wait=True)
```

- **`mode="gptq"` (recommended default)** runs data-aware re-quantization using
  1M–4M representative calibration tokens (each sequence 2 to 262,144 tokens, up
  to 4,000,000 tokens total). `calibration` accepts `list[list[int]]`, a 2D
  `np.ndarray`, or `train_step`-style datum dicts (`train_data` or
  `renderer.build_training_example(...).to_dict()`). Payloads larger than 16 MiB
  are uploaded automatically in parallel chunks.
- **`mode="rtn"`** runs calibration-free Round-To-Nearest fusion (omit
  `calibration`).
- **Output URI:** `job.output_uri` has the form
  `river://<run_id>-ptq/weights/<name>` (defaults to `ptq-<short_id>` when
  `name` is omitted).
- **Non-blocking & lifecycle helpers:** submit with `ptq.create_ptq_job(...)`,
  poll with `ptq.get_ptq_job(...)` or `ptq.wait_for_ptq_job(...)` (or
  `job.wait(client)`), inspect history with `ptq.list_ptq_jobs(...)` /
  `ptq.iter_ptq_jobs(...)`, and abort queued or running jobs with
  `ptq.cancel_ptq_job(...)`.

See [the LoRA fusion reference](references/lora-fusion.md) for supported models,
idempotency keys, `durable`/`ttl_seconds` retention, `api.river.ai` quotas,
deployment, and downloading raw HF shards.

## Export a LoRA checkpoint to Hugging Face

`river_client.hf_export` exports an **unfused** PEFT LoRA adapter (`adapter_config.json`
+ `adapter_model.safetensors`). If you want a standalone full-weight quantized
checkpoint (`FP8` / `NVFP4` / `MXFP4`) instead, use
[`river_client.ptq`](#fuse-and-quantize-a-lora-checkpoint-river_clientptq) above.

The converter needs `river-client` 0.13.0 or later with the `hf-export` extra.
In Console, open an inference checkpoint, choose **Download HF export script**,
and run it with your API key:

```bash
pip install -U "river-client[hf-export]>=0.13.0" requests
RIVER_API_KEY=... python download.py
```

The script downloads to a temporary directory and writes an HF/PEFT LoRA adapter
under the checkpoint ID; load it with PEFT and the corresponding base model.
Conversion reads only the base model's safetensors headers from Hugging Face,
not its weights. Set `HF_TOKEN` for gated base models.

For a checkpoint already on disk:

```bash
python -m river_client.hf_export ./river-checkpoint ./hf-adapter
# Override the adapter config's base_model_name_or_path, or pin a revision:
python -m river_client.hf_export ./river-checkpoint ./hf-adapter \
  --base-model "<base-model-id>" --revision "<base-model-commit>"
```

```python
from river_client.hf_export import export_hf_adapter

output = export_hf_adapter("./river-checkpoint", "./hf-adapter")
# Optional keyword arguments: base_model="...", revision="...".
```

The source must contain `adapter_config.json` and either
`adapter_model.safetensors` or its sharded index and referenced files; the
output holds `adapter_config.json` and a single `adapter_model.safetensors`.
`--base-model /path/to/local/base` reads a local base model's headers instead.
The converter checks every target name and tensor shape against the base model,
restores text-model prefixes, splits supported fused projections, preserves
rank/alpha scaling, and merges shards. It runs on CPU with memory proportional
to adapter size, never modifies the source, never overwrites an existing output
directory, and fails on unsupported layouts before publishing any output. It
exports LoRA adapters only — not merged base weights or optimizer state.

Conversion preserves adapter values and dtype, but loaders may not. With
Transformers 5.8.1 and PEFT 0.18.1, attaching BF16 adapters to native FP8
layers cast the adapters to FP8 and changed their values. Use a loader that
keeps BF16 adapters beside the FP8 base; loading the base with
`FineGrainedFP8Config(dequantize=True)` before attaching the adapter worked in
that test, at the cost of more memory.

For unsupported layouts, including NVFP4 expert adapters, choose **Download raw
script** in Console and run `RIVER_API_KEY=... python download-raw.py` (needs
`requests`). It saves the original files under `<checkpoint-id>-raw` without
conversion; they are not guaranteed to load in HF/PEFT.

## Import a LoRA adapter from Hugging Face

Continue training a LoRA adapter trained elsewhere with Hugging Face PEFT.
Needs the `hf-export` extra (`pip install -U "river-client[hf-export]"`) and a
base model whose capabilities list `lora_import_v1`:

```python
caps = client.get_server_capabilities(model_name=BASE_MODEL)
assert "lora_import_v1" in caps.model_features.get(BASE_MODEL, ())

with client.session() as session:
    model = session.create_model_from_adapter(BASE_MODEL, "./my-peft-adapter")
    print(model.import_report)  # covered / newly trained / dropped modules
    # ... train as usual: forward_backward, optim_step, save_weights ...
```

`create_model_from_adapter` creates a LoRA model with the adapter's rank and
alpha, imports the adapter, and loads it. To import into a model you already
created, call `model.import_adapter("./my-peft-adapter", "name")` and then
`model.load_weights(checkpoint, load_optimizer=False)`; the model's
`LoraConfig` must match the adapter's rank and alpha.

**Input.** A directory with exactly `adapter_config.json` and one
`adapter_model.safetensors`, as written by
`peft_model.save_pretrained(path, safe_serialization=True)` without sharding.
Anything else is refused before upload. Standard LoRA only: DoRA, bias
training, `modules_to_save`, embedding LoRA, and initializations that also
change the base weights (PiSSA, LoftQ and similar) are not supported. Set
`HF_TOKEN` if the adapter's base model is gated. To check a conversion
offline, run `python -m river_client.hf_import ./my-peft-adapter ./out`.

**Rank.** The import preserves the adapter's update. On Qwen3.5/3.6/3.8,
an adapter with separate gated-delta-net `in_proj_qkv` and `in_proj_z` LoRAs
may need twice its rank; pass `allow_rank_expansion=False` to fail instead.
The final rank must fit the model's LoRA rank limit.

**Modules River does not train.** Routers, gating projections such as
`shared_expert_gate`, indexers and vision towers are not trained, and neither
are shared experts on GLM models. An
adapter trained with `target_modules="all-linear"` usually includes some of
these, and its import fails with the list. Either train the adapter on
River's trainable modules, or pass `drop_untrainable_modules=True` to drop
them; `model.import_report.dropped_modules` lists what was dropped. Trainable
modules the adapter does not cover start from zero.

**Limits.**

- Weights only: training starts at step 0 with a fresh optimizer.
- The imported checkpoint cannot be sampled or deployed directly. Sample from
  the model after loading it, or save it with `save_weights(mode="inference")`
  and use that checkpoint.
- On a quantized base (FP8, NVFP4), outputs can differ slightly from the
  setup the adapter was trained on.

## Metrics in River Console

Opt in with `AsyncTrainer(metrics=rl.Metrics(steps=True, interval=60))`:
`steps` publishes completed steps and `interval` sets seconds between progress
snapshots. Avoid duplicating existing reporting. The older `log_step_metrics=`
and `metrics_interval=` arguments are deprecated and emit `FutureWarning`.
`RIVER_METRICS_DISABLED=1` disables both automatic streams; logging failures
disable only the affected stream. Manual `model.log()` is unchanged.

Step charts use model step; progress charts use timestamp. Caller definitions
replace automatic defaults; include `step_metric` even when only changing visibility.

Step records include `model_step`, its `optimizer_step` alias, and `batch_step`
(continues on checkpoint resume; resets for a fresh invocation). Batches without
updates share model step. Custom axes require coordinates in each observation.

`model.log()` reports scalar metrics to the model's training run in River
Console with the client's API key; there is nothing to initialize or finish.
The session tags `run` and `project` name the run and group runs into a Console
project.

```python
with client.session(project="my-training", run="lr-1e-5") as session:
    model = session.create_model(...)
    model.define_metric("optimizer_step", hidden=True)
    model.define_metric("train/*", step_metric="optimizer_step")
    model.define_metric("eval/*", step_metric="eval_step")

    for step in range(num_steps):
        fwd, _ = model.train_step(batches[step], lr=1e-5)
        model.log({"optimizer_step": step, "train/loss": fwd.metrics["loss"]})
        if step % 50 == 0:
            model.log({"eval_step": step, "eval/accuracy": evaluate(model)})
```

- Each `model.log()` call is one complete observation. Put a metric's
  coordinate in the same call: values are never carried over, and River never
  reads `model.step`. For delayed evaluation, log the evaluated checkpoint's
  step, not the current one.
- `define_metric(name, step_metric=..., hidden=...)` sets chart defaults.
  `name` is an exact name, `*`, or a prefix ending in `*`; an exact name wins,
  then the longest prefix. The latest definitions apply to the whole run.
  `hidden=True` keeps values but omits the metric from automatic charts.
- Every observation also records `_river/timestamp` (Unix seconds) and
  `_river/runtime` (seconds since the model was created); either can be a
  `step_metric`. Names starting with `_river/` are reserved.
- Values must be finite Python/NumPy ints or floats — no booleans, strings,
  arrays, or tensors; convert with `.item()`.

Invalid calls raise immediately. Delivery runs in the background and never
raises: transient failures are retried, a full buffer discards the oldest
observations, and losses are logged as warnings. Session exit and
`client.close()` wait up to 30 seconds for buffered metrics; abrupt
termination loses them. Log from the process that created the model.

## Scheduling priority

Where the operator has turned on session priority tiers, a session can run
above the cell's standard priority (100 by default, in the cell's priority
steps, typically 10) up to the ceiling the operator granted your team. A key
whose own priority is below the standard tier cannot set one: its class comes
from the API key. A higher tier gets trainers and sampling first.
Choose the tier when the session starts, before it creates any model:

```python
client = river.Client(api_key="...", scheduling_priority=150)  # every session
with client.session() as session:  # starts at 150
    ...
with client.session(scheduling_priority=120) as session:  # this one at 120
    ...
```

Without `scheduling_priority` a session runs at your API key's priority, as
before. The server refuses a tier that is not one of its tiers or is above
your ceiling, and refuses any tier where tiers are off or not yet supported;
entering the session then raises with the server's reason, so a session
never runs at another priority than the one you asked for. Changing the tier
of a running session (for example in Console) applies to work submitted
afterwards. Sampling a saved checkpoint by its path runs at the priority of
the session that trained it.

## Capacity status and hints

`client.session(capacity_hints=True)` prints capacity changes to stderr:
workers preparing, additional workers starting, or waits for capacity. Hints
are off by default. A state must persist for five seconds before it is printed,
each run and workload prints at most once per 30 seconds, an unchanged state is
not repeated, and a ready message follows only a shown hint. Set
`session.capacity_hints = True` or `False` to toggle hints in a running session.

Structured status is available without printing and costs no extra API call:

```python
with client.session() as session:
    ...
    for status in session.capacity_status:  # e.g. in a progress update
        print(status.training_run_id, status.workload, status.state)
```

`session.capacity_status` is an immutable tuple of `river.CapacityStatus` from
the latest heartbeat, with `training_run_id`, `workload` (`training` or
`inference`), `state`, `capacity_wait`, and `observed_at` (a UTC datetime when
available). States are `ready`, `scaling_up`, `preparing`, `waiting`,
`at_limit`, and `unavailable`. Observations expire after 30 seconds; an empty
tuple or `unavailable` means no fresh status, not readiness. A scaling limit
alone does not imply queuing, and `capacity_wait` is workload pressure, not an
explanation of one request's latency. Status covers the session's training runs
and their checkpoint sampling, not stateless base-model sampling, and requires
a server that reports it in heartbeats.

## Auto-recovery — write loops that survive failures

Long training runs **will** hit transient failures: lost sessions, capacity
squeezes, connection blips, slow steps that exceed a timeout. A script that
just crashes throws away everything since its last checkpoint. Always
structure training loops to recover and continue automatically.

The durability model is simple: **the only durable state is checkpoints.**
A session is a GPU allocation and model weights live in worker memory — when
the session dies, in-memory state is gone. So recovery means: checkpoint on a
cadence, persist your loop progress next to the checkpoint path, and on
failure rebuild the session and resume from the last checkpoint.

Exception taxonomy (all top-level exports, all subclasses of `river.RiverError`):

| exception | meaning | on catch |
|---|---|---|
| `RiverConnectionError` | gRPC/connection failure — **including capacity squeezes**, which arrive as this with a "Server capacity exceeded" message (the exported `CapacityError` is currently never raised by the client) | back off, rebuild session, resume from checkpoint |
| `SessionHeartbeatError` | session lost (heartbeat rejected). A *subclass* of `RiverConnectionError` — an `except RiverConnectionError` clause listed first will swallow it | rebuild session, resume from checkpoint |
| `RiverTimeoutError` | op timed out; carries `.request_id`, the server-side future **stays retrievable** | if you hold the `PendingOp`, call `.result()` again to keep waiting; otherwise resume from checkpoint |
| `AuthenticationError`, `ModelNotFoundError` | config/auth bug | **fail fast — never retry** |
| other `RiverError` (e.g. rejected datum) | usually a data bug | log + skip or fix; blind-retrying the same batch fails the same way |

The canonical resumable-loop skeleton:

```python
import json, os, time
import river_client as river

PROGRESS_FILE = "progress.json"
CKPT_EVERY = 20

def load_progress() -> tuple[int, river.Checkpoint | None]:
    if not os.path.exists(PROGRESS_FILE):
        return 0, None
    with open(PROGRESS_FILE) as f:
        p = json.load(f)
    # Rebuild the Checkpoint object: create_model only restores model.step
    # from a Checkpoint — a bare path string restores weights + optimizer
    # but restarts the step counter at 0.
    ckpt = river.Checkpoint(path=p["ckpt_path"], step=p["ckpt_step"],
                            checkpoint_type="training")
    return p["next_batch"], ckpt

def save_progress(next_batch: int, ckpt: river.Checkpoint) -> None:
    tmp = PROGRESS_FILE + ".tmp"        # write-then-rename: survive a crash mid-write
    with open(tmp, "w") as f:
        json.dump({"next_batch": next_batch, "ckpt_path": ckpt.path,
                   "ckpt_step": ckpt.step}, f)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, PROGRESS_FILE)

def train(client, start_batch: int, ckpt: river.Checkpoint | None) -> None:
    with client.session() as session:
        model = session.create_model(
            base_model=BASE_MODEL,
            lora=river.LoraConfig(rank=16),
            checkpoint=ckpt,           # None on first run; a Checkpoint object
        )                              # restores weights + optimizer + step
        for batch_idx in range(start_batch, num_batches):
            data = build_batch(batch_idx)
            model.train_step(data, lr=1e-4, loss_fn="cross_entropy")
            if (batch_idx + 1) % CKPT_EVERY == 0:
                ckpt = model.save_weights(f"step_{batch_idx + 1:06d}")
                save_progress(batch_idx + 1, ckpt)
        model.save_weights("final")

backoff = 10.0
while True:
    start_batch, ckpt = load_progress()
    try:
        train(client, start_batch, ckpt)
        break
    except (river.RiverConnectionError, river.RiverTimeoutError) as e:
        # RiverConnectionError covers SessionHeartbeatError (subclass) and
        # capacity squeezes ("Server capacity exceeded").
        print(f"transient failure ({type(e).__name__}): {e} — "
              f"resuming from batch {load_progress()[0]} after {backoff:.0f}s")
        time.sleep(backoff)
        backoff = min(backoff * 2, 300.0)
    # AuthenticationError / ModelNotFoundError / data errors propagate: fix, don't retry.
```

Rules that make this correct:

- **Checkpoint and progress move together.** Write the progress record only
  after `save_weights` returns; name checkpoints by step (`step_%06d`) so a
  resumed run overwrites cleanly instead of forking history.
- **Resume from the checkpoint, not from memory.** After any mid-step error,
  don't try to reason about half-applied state (remember: a failed
  forward-backward inside `train_step` does not cancel the already-queued
  optimizer step). Rebuilding from the last checkpoint is always consistent —
  at worst you redo up to `CKPT_EVERY` batches.
- **A timeout is not proof of lost work.** `RiverTimeoutError` keeps its
  `request_id` and `PendingOp.result()` can simply be called again — for a
  slow-but-healthy step, re-waiting is cheaper than a full session rebuild.
  This only applies where you hold the `PendingOp` (pipelined loops like
  Example 3); the blocking `train_step` in the skeleton above doesn't hand
  the pending ops back, so a timeout there falls through to the
  (always-safe) checkpoint rebuild.
- **Reset the backoff after progress.** If the run trains for a while before
  failing again, treat it as a fresh incident (the skeleton above resets
  naturally on `break`; add `backoff = 10.0` after a successful checkpoint if
  runs are very long).
- **Bound nothing silently.** If you cap retries, log loudly what was
  abandoned and leave the progress file intact so a manual restart continues
  where it stopped.
- In RL loops, the same applies to the sampling phase: `model.sample` raising
  a transient error should re-enter the same batch after the session rebuild,
  not skip it.

## Pitfalls checklist

- **Don't** call `forward_backward` + `optim_step` sequentially in a loop when
  a plain complete step is meant — that costs an extra client round trip per
  step; `train_step` is the default.
- **Do** remember `train_step`'s error path: a failed forward-backward does not
  cancel the optimizer step, and `model.step` has already advanced.
- **Pre-shifted RL layout**: response `old_logprobs`/`advantages` start at
  index `prompt_len - 1`, and end with one trailing `0.0`. Off-by-one here
  silently trains on the wrong positions.
- **Skip zero-advantage groups** (all rewards equal) — they contribute zero
  gradient and waste compute.
- **LR scale**: SUM reduction, not mean. Copying LRs from mean-reduced recipes
  will overshoot badly.
- `model.sample` returns `list[list[Sample]]` (per prompt, then per sample),
  even for a single prompt.
- `return_logprobs` is a deprecated no-op on forward-backward; training losses
  return per-token logprobs when the worker includes them.
- There is no packaged helper for building the RL datum — build the dict by
  hand as in Example 2.
- Sessions are not durable — checkpoints are. A long run without the
  auto-recovery skeleton will eventually lose work to a transient failure.
- Never recompute `old_logprobs` client-side — use `Sample.logprobs`
  verbatim, and build datums from the echoed `prompt_token_ids` when the
  server did the tokenization.
- For images, always go through the renderer (`image_part` +
  `build_training_example` / `build_sample_prompt`) or `model_input` — those
  paths validate the placeholder/image pairing client-side with a precise
  `ValueError`. With raw `prompt_token_ids=` + `images=`, validate that
  pairing yourself.

## Reference

- Package: <https://pypi.org/project/river-client/>
- River: <https://river.ai>
