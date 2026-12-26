# Multi-turn RL with the public client

This small tool task demonstrates the complete wiring. It uses a separate `Env`
instance for each trajectory: never share mutable browser or game state between
members of a rollout group. Replace this environment with your task and choose
its reward and budgets. Running the script consumes API capacity.

```python
import asyncio
from contextlib import closing
import os

import river_client as river
from river_client import rl
from river_client.renderers import get_renderer

MODEL = "zai-org/GLM-5.3-Flash"


class GuessNumber(rl.Env):
    # Unfinished episodes regenerate after restart; no external state to restore.
    recovery = "drop"

    def __init__(self):
        self.solved = False

        @rl.tool
        async def guess(number: int) -> str:
            """Guess the secret integer; receive higher, lower, or correct."""
            if number == self.target:
                self.solved = True
                return "correct"
            return "higher" if number < self.target else "lower"

        self.tools = (guess,)

    async def reset(self, row):
        self.target = row["target"]
        self.solved = False
        return [{"role": "user", "content":
                 "Find the secret integer from 1 to 100 using the guess tool."}]

    async def on_turn(self, traj):
        # Default dispatch executes tools concurrently. Override it for ordered
        # browser actions or multimodal tool observations.
        observations = await super().on_turn(traj)
        return None if self.solved else observations

    async def reward(self, traj, row):
        return float(self.solved)

    async def on_truncated(self, traj, row, cause):
        return float(self.solved)


def log_eval(result):
    print("eval", result.step, result.checkpoint.step, result.metrics, flush=True)


async def main():
    tokenizer = river.load_tokenizer(base_model=MODEL)
    renderer = get_renderer(MODEL, tokenizer=tokenizer, reasoning_effort="low")
    budget = rl.Budget(max_turns=8, max_generated_tokens=4096,
                       max_turn_tokens=512, segment_tokens=512)
    train_rows = [{"target": n} for n in range(1, 41)]
    holdout = [{"target": n} for n in range(81, 91)]
    with closing(river.Client(api_key=os.environ["RIVER_API_KEY"])) as client:
        with client.session(experiment="tool-rl", role="train") as session, \
                client.session(experiment="tool-rl", role="eval") as eval_session:
            model = session.create_model(
                base_model=MODEL, tokenizer=tokenizer,
                lora=river.LoraConfig(rank=16, train_unembed=False),
            )

            def evaluation_engine(checkpoint, variant):
                return rl.RolloutEngine(
                    rl.CheckpointSampler(eval_session, base_model=MODEL,
                                         checkpoint=checkpoint, tokenizer=tokenizer),
                    env=GuessNumber, renderer=renderer, budget=budget,
                    schedule=rl.Schedule(concurrency=4), temperature=0,
                )

            trainer = rl.AsyncTrainer(
                engine=rl.RolloutEngine(
                    model, env=GuessNumber, renderer=renderer, budget=budget,
                    schedule=rl.Schedule(concurrency=16), temperature=1,
                ),
                optimizer=rl.Adam(lr=1e-5),
                completion=rl.GroupCompletion(mode="wait"),
                advantage=rl.GroupCentered(), loss=rl.CISPO(normalize="token"),
                groups_per_step=4, group_size=4, admission=rl.Admission(max_staleness=0),
                checkpoint=rl.Checkpointing(run_dir="run", weights_every=5),
                evaluator=rl.Evaluator(
                    holdout, engine_factory=evaluation_engine, every=5,
                    group_size=1, final_group_size=1, sink=log_eval,
                ),
                run_config={"task_version": 1, "reasoning_effort": "low"},
            )
            async for step in trainer.run(train_rows, steps=10):
                print("train", step.n, step.model_step, step.metrics, flush=True)


if __name__ == "__main__":
    asyncio.run(main())
```

`Evaluator` saves and measures a specific checkpoint at batch zero, every five
batches, and the final batch. Evaluation can finish after later training batches;
log against `result.step` or `result.checkpoint.step`, not arrival order. Its
sampler uses the evaluation session; do not use the live training model there.

Re-run with the same durable `run` directory, dataset, horizon and configuration
to restore training. Preserve the whole directory, including image files. Include
custom environment, reward and rendering choices in `run_config`; those choices
must stay unchanged across a resume. Use a new directory for a different recipe.
By default, environment failures propagate to the caller. Handle run-level
failures outside the session contexts and reopen fresh sessions with the same
checkpoint directory. Unknown environment state regenerates; implement
`snapshot`/`restore` only when the environment can actually recover it.

## Environment errors

`Env.on_error(error, context)` decides which failures become observations,
propagate, or end unscored. Every default-dispatch tool exception reaches it,
including argument/dispatch errors; exceptions escaping custom `on_turn`,
`reward`, and `on_truncated` callbacks also reach it. There is no separate
infrastructure classifier or automatic exception wrapping.

`context.operation` is an `rl.ErrorOperation` enum: `TOOL`, `ON_TURN`, `REWARD`,
or `ON_TRUNCATED`. The context contains the live `trajectory`, input `row`,
truncation `cause` (only for `ON_TRUNCATED`), and a copy of the failed `tool_call`
(only for `TOOL`; `None` if parsing failed). Direct calls to `Env.on_turn` outside
an engine still invoke the hook but have no input row (`row=None`).

The handler must return one explicit decision:

| Decision | Effect |
| --- | --- |
| `rl.ErrorAction.RAISE` | Propagate the original exception; do not score the failure. |
| `rl.ErrorAction.DROP` | End this rollout unscored and exclude it from the loss and reward baseline. |
| `rl.Recover(result)` | Substitute a normal result for the failed operation. |

For `TOOL`, `Recover(text)` supplies a string observation; dispatch preserves
its tool name and `tool_call_id`. It never reruns a failed or successful tool.
For `ON_TURN`, recovery accepts new messages or a `TurnResult`; `Recover(None)`
explicitly finishes the rollout and calls `reward`. For grading, recovery accepts
only a result that passes normal finite-reward validation. Bare `None` from the
handler is an error, not a successful recovery. A grading outage never implicitly
becomes zero reward. For example, this handler opts to drop grading failures
explicitly classified as infrastructure errors:

```python
async def on_error(self, error, context):
    if context.operation in {
        rl.ErrorOperation.REWARD,
        rl.ErrorOperation.ON_TRUNCATED,
    } and isinstance(error, rl.InfrastructureError):
        return rl.ErrorAction.DROP
    return await super().on_error(error, context)
```

The default hook returns a tool-error observation for ordinary tool exceptions
and raises `InfrastructureError`. Other operations default to
`ErrorAction.RAISE`. Both policies are overridable for any exception type;
`TimeoutError` and `ConnectionError` receive no special treatment. The dispatcher
only packages the observation chosen by the hook. Choose overrides according to
task semantics and actual recovery: unresolved provider or grader outages must
remain unscored through `RAISE` or `DROP`, not become fabricated task observations
or rewards. Converting an outage to text is not recovery. Custom callbacks
control which errors they handle locally; only exceptions escaping them reach
this hook.

The hook does not retry operations or restart rollouts. Environment code may use
its own fallback grader or bounded, replay-safe retries, then return
`Recover(score)` without resampling the trajectory. Continuing a failed turn does
not roll back side effects, including successful concurrent tool calls. The
handler must leave a coherent environment and conversation. Recovery output
passes normal history, message, token-cap, and reward checks; SDK validation
failures do not invoke the hook.

Cancellation and internal stop requests bypass error handling. A group stop can
interrupt a turn handler and proceed to `on_truncated`; grading and its handler
still run under the environment watchdog. Set `environment_timeout` on
`RolloutEngine` to bound each environment call; the default `None` is unbounded.
Watchdog expiry raises `InfrastructureError`. Escaping callback failures are
drained before invoking the hook. Tool handlers run inside dispatch, serialized
per turn; sibling tools can still be running. Observation recovery preserves
successful siblings and original result order; raise/drop cancels and drains
remaining tools before the terminal decision reaches the engine. Tool handlers
are bounded by both their own watchdog and the containing turn's deadline.
Handler failures, invalid decisions, and handler timeouts propagate without
invoking the hook again as an `ON_TURN` failure. Factory, `reset`, `restore`,
`snapshot`, and `close` failures are
outside this hook. Cleanup errors still surface even after a valid score.

A dropped trajectory has `done=True`, `dropped=True`, `reward=None`, and a
`failure` record containing the operation, exception type, and message. It remains
available for diagnostics, but cannot be converted to training data. Drops stay
terminal across checkpoint resume and do not count toward a group's valid-member
quorum. When error drops leave fewer than `min_members` valid rewards,
`GroupCentered` excludes that group's remaining members rather than silently
switching to a batch baseline. `Batchwise` can still use surviving rewards. Loss
normalization uses only contributing sequences and tokens. Exclusion can bias
training when failures correlate with model actions; renormalization does not
remove that bias.

Metrics include `rollout/errors/<operation>`, `rollout/dropped`,
`rollout/dropped_generated_tokens`, `train/error_excluded_groups`, and
`reward/count`. Reward aggregates exclude drops. By default, an all-drop batch consumes one
planned batch and reports `train/updated=0` without a backward or optimizer call;
it does not collect replacement rollouts indefinitely. Evaluation reports
`reward_count` and `dropped_frac`, omitting reward mean/std if nothing was scored.

## Screenshots and image handles

For a vision environment, pass an environment factory that captures the owning
session, e.g. `env=lambda: BrowserEnv(session)`. Create a browser per instance,
release it in `Env.close`, and return observations from `reset` and `on_turn`:

```python
from river_client.renderers import image_part

# Inside an async environment method; screenshot_png is your browser's output.
handle = await self.session.upload_image_async(screenshot_png)
observation = {"role": "user", "content": [
    {"type": "text", "text": "Current screenshot"}, image_part(handle),
]}
```

A custom `on_turn` executes the latest assistant's tool calls and returns only
new messages, or `None` when the episode ends. For a screenshot tool result,
return `role="tool"`, its `tool_call_id`, and text/image content parts. `@tool`
functions themselves return strings; multimodal results belong in `on_turn`.
Do not re-render sampled history to append a screenshot. The engine preserves
exact sampled tokens and image positions. Use the evaluation session for eval
uploads. Release handles once no pending rollout or request needs them; local
checkpoint image storage supports recovery in a new session. Handle TTL refresh,
quota and reupload behavior are covered in the main skill's image section.

When constructing chunked `model_input` lists directly, vision renderers expose
`renderer.image_chunk(data, format=..., height=..., width=...)` for image bytes
or an `ImageHandle` (explicit `height`/`width` avoids Pillow decoding when
calling `image_chunk` directly; `prompt_chunks` and `continuation_chunks`
forward only image payloads and formats, so RL rollouts passing inline raw bytes
still require Pillow, whereas `ImageHandle`s carry their own dimensions without
Pillow). On `NemotronSuperVLRenderer`, `image_chunk` emits an unwrapped chunk
whose `expected_tokens` includes the tokenizer-encoded `<img>`/`</img>` boundary
tokens that serving and training splice around it, so do not wrap it manually
with `<img>`/`</img>` text chunks; `build_training_example` emits explicit
`<img>`/`</img>` text chunks around a feature-only image chunk.

## Routing replay

For Mixture-of-Experts models, `RolloutEngine(return_expert_routing=True)`
with `AsyncTrainer(routing_replay=True)` trains every datum with the experts
the sampler chose. The engine stores that routing in one of two ways:

- **Chunks**, where the model lists the `routing_chunks_v1` feature. Each
  sampling request stores only the rows of positions that no earlier request
  of its trajectory stored, and a datum lists its chunks in order. Every token
  trains with the routing that sampled it, and a trajectory stores each row
  once, however many turns it has.
- **Whole-sequence captures**, elsewhere. Each request stores its whole
  sequence and a datum uses its last capture.

`RolloutEngine(routing_chunks=...)` selects between them:

| `routing_chunks` | Behavior |
| --- | --- |
| `None` (default) | Chunks where the model lists `routing_chunks_v1`, whole-sequence captures otherwise. |
| `False` | Whole-sequence captures always. |
| `True` | Chunks required: entering the engine raises `RiverError` when the model does not list the feature. |

Nothing else in a training script changes. Use `routing_chunks=True` when a
run must not fall back to whole-sequence captures without notice.

The engine takes every position from the server's replies: a request starts
at the position where the previous reply's chunk ended, so image expansion
never moves a chunk. `Trajectory.rewrite` starts a new run, whose first
request stores from position 0. A trajectory restored from a checkpoint
continues from its saved chunks. If the server stops storing chunks while a
run is sampling, its replies become whole-sequence captures and the run
trains on those until it restarts.

A datum falls back to trainer-computed routing when the server no longer
holds one of its chunks, or when its rollout ended on a turn for which the
server stored nothing. If a reply does not fit the trajectory's earlier
chunks, or a run has more than 8192 chunks (the most a datum may list), the
engine logs a warning and that run's datum carries no routing; a backward
batch that contains such a datum trains without replay.

A checkpoint that holds rollouts sampled in chunks needs a river-client with
routing chunks to resume. Before going back to an older client, resume once
with `routing_chunks=False` until those rollouts have trained and a weights
checkpoint has been saved.

A custom loop that drives `Trajectory` itself passes
`routing_start=traj.routing_start()` to the sampling call and the same value
to `traj.append_span(sample, routing_start=...)`.

## Sampling policy and overlap

The example is synchronous: `max_staleness=0`, trajectory-pinned sampling, and
wait semantics. Ready groups can already train while other groups are sampling.
The default `forward_backward_batch="auto"` aggregates their work; increasing
policy staleness is not necessary to enable this overlap. Batch-wide advantages
may require all rewards before training can begin.

In overlap mode, the trainer splits built-in-loss requests over the 1 GiB
upload limit at datum boundaries using encoded byte sizes, not token estimates.
Each piece uses the same pipeline, bounded by `max_pending_forward_backward`, without
first draining earlier requests. The optimizer waits for every piece to
succeed; failure or cancellation drains accepted work without updating weights.
A single datum over the limit is rejected. Custom-loss requests are not split.

For asynchronous multi-turn sampling, choose both bounds deliberately:
`AsyncTrainer(admission=rl.Admission(max_staleness=2), ...)` bounds training-policy age, while
`RolloutEngine(sampling_policy="segment", kv_cache=rl.KVCache(max_staleness=1,
on_limit="hold"), ...)` bounds cached KV age relative to sampling weights.
`hold` keeps sampling on compatible weights; `refill` permits a new prefill and requires
`allow_reprefill=True`. Use server/model capability discovery for optional
features; the engine also preflights requirements. These knobs do not provision
additional sampling or training capacity.

Live full-weight training defaults to `sampling_policy="segment"` and
`rl.KVCache(max_staleness=0, on_limit="refill", allow_reprefill=True)`.
Reusing an earlier request's KV across a policy change requires opting in to a
positive age limit.
Explicit `sampling_policy="trajectory"` is rejected for live full-weight runs,
which cannot pin an old policy. LoRA models and immutable `CheckpointSampler`
evaluation retain the trajectory-pinned default.
Checkpoint directories created with v0.17.0's full-weight defaults resume with
the corrected defaults above; other recipe changes still require a new directory.

For live full-weight training, use
`rl.KVCache(max_staleness=1, on_limit="refill", allow_reprefill=True)` to retain
prefixes across publications. The async trainer publishes sampler weights with
`save_weights(mode="publish")` and uses `policy_selection="latest_snapshot"`.
New requests and continuation turns run on the sampler while training is busy;
they use published weights, which may lag the trainer's current policy. Sampling
does not trigger publication or wait for a queued update. Publish at least once
before sampling. Full-weight samplers cannot hold an older policy.
LoRA `sample_from_checkpoint` selects an immutable adapter checkpoint. Full-weight
checkpoint evaluation loads the saved weights onto a separate sampler, described below.
The KV age bound is checked when each request starts prefill: an expired prefix
is rebuilt under the current weights. Publications during a request preserve
its existing KV and use the new weights for subsequent GPU iterations, so the
cache-to-decoding policy gap can exceed the admission bound. Thus a
single response can contain tokens from several policies; its policy spans
preserve their training provenance, while `kv_cache_policy_version` records the
cache's oldest possible policy. The trainer's separate staleness bound still
applies to each generated token.

## Full-weight checkpoint evaluation

Use `Evaluator` and `CheckpointSampler` just as for LoRA evaluation. A full-weight
checkpoint loads onto a separate sampler allocated on demand by the server.
Sampling uses the normal `sample_from_checkpoint` API and checkpoint ownership;
no deployment URL or dedicated-deployment team grant is needed. The model's
server capabilities advertise `full_weight_checkpoint_sampling_v1` when this
path is enabled.

```python
def evaluation_engine(checkpoint, variant):
    return rl.RolloutEngine(
        rl.CheckpointSampler(
            eval_session,
            base_model=model.base_model,
            checkpoint=checkpoint,
            tokenizer=tokenizer,
        ),
        env=eval_env,
        renderer=renderer,
        budget=rl.Budget(max_generated_tokens=2048),
        temperature=0,
    )

evaluator = rl.Evaluator(
    holdout,
    engine_factory=evaluation_engine,
    every=100,  # Respect the model's full-export rate limit.
)
# Pass evaluator=evaluator to rl.AsyncTrainer as in the LoRA example above.
```

Workers supporting background export capture an immutable snapshot at the
optimizer boundary, then let training continue while the Hugging Face export
finishes. The evaluator persists the submitted request and can resume waiting
for that same checkpoint after a restart. Older workers finish the export at
the checkpoint barrier. Sampling never replaces the trainer's weights or
subscribes the evaluation sampler to later publications.

Requests and evaluation variants for the same caller and checkpoint reuse its
sampler. The server bounds concurrent checkpoint instances and queues additional
checkpoints. Idle samplers are automatically removed, including after the client
exits. Checkpoint files are protected while capacity or accepted requests use
them. Sampling remains available after the producing training session ends.

The helper uses temporary exports (`durable=False`, normally a 24-hour TTL).
Plan the cadence and queue length so exports remain available until requests
are submitted. The final trainer drain waits for evaluation; sampler cleanup is
server-owned. Metrics retain the measured checkpoint's step and policy even as
training advances. Use `Checkpointing` on durable POSIX storage to recover
pending evaluation state.

For custom orchestration, `model.submit_save_weights(..., mode="inference",
immutable=True)` returns a `PendingOp` after enqueueing the save. Its `result()`
returns the ready checkpoint. Persist `request_id` and the submission step,
then use `model.resume_save_weights(request_id, step=step)` to reattach without
saving newer weights. Pass the resulting checkpoint to normal session sampling.
`model.save_weights(...)` still waits for completion.

GLM-5.3 Flash supports `reasoning_effort="low"`, `"high"`, or `"max"` (default)
through `get_renderer` or `Glm53FlashRenderer`. This controls the checkpoint's
prompt template; it does not disable thinking or impose a token limit. Set
`rl.Budget` separately. Unsupported effort values fail instead of being ignored.

Full GLM-5.3 uses the text-only `Glm53Renderer`, selected by `get_renderer` for
`GLM-5.3`, `nvidia/GLM-5.3-NVFP4`, and `zai-org/GLM-5.3-BF16`.
It accepts the same three reasoning efforts. `thinking=False` prefills
`<think></think>` because the full model's checkpoint template ignores the
usual thinking toggle. Use the renderer for this mode; passing
`enable_thinking=False` directly to that template still opens a reasoning block.

Routing replay is optional for full GLM-5.3 LoRA RL. To opt in, capture sampled
expert IDs with `return_expert_routing=True`, include
`sample.routing_datum_keys(required=True)` in each training datum, and set
`force_routing_replay=True` on
`forward_backward`. Floating-point rounding can change near-tied expert selections
between sampling and training even with FP32 reductions. Replay preserves the
sampled choices while the trainer recomputes their weights.

Amazon Ergo (`Amazon-FMR/Ergo`) uses the text-only `ErgoRenderer`, auto-selected
by `get_renderer("Amazon-FMR/Ergo", tokenizer=...)`. Thinking defaults on
(`thinking=True` opens `<ctrl1>`; `thinking=False` prefills `<ctrl1><ctrl2>`),
history reasoning is preserved by default (`strip_thinking_from_history=False`),
tool calls use `<ctrl3>{"name":...,"arguments":{...}}<ctrl4>` with
`CodeExecutor` tool results, and stops are `["<ctrl100>", "<eos>"]`. Prefer
`sp = renderer.build_sample_prompt(...)` with `**sp.to_kwargs()` so prompts that
quote control tokens are sent as sanitized `prompt_token_ids`, and decode with
`skip_special_tokens=False` before `renderer.parse_response(...)`. Image inputs
and `reasoning_effort` are not supported and raise `ValueError`.

### Dynamic sampling

Configure the trainer with
`admission=rl.Admission(dynamic_sampling=rl.DynamicSampling())`
for [DAPO](https://arxiv.org/pdf/2503.14476) filtering. It replaces groups with
insufficient scored members or no trainable advantages. Requires `GroupCentered`
and wait completion/staleness; custom dataset schedulers and
`train_zero_advantage_batches` are unsupported.

`max_attempted_group_ratio=8.0` bounds the groups examined per batch at that
multiple of `groups_per_step`: refilling stops once more than
`(ratio - 1) * groups_per_step` groups were rejected since the previous batch.
Only rejections spend it, so lookahead and oversampling do not. Groups already
sampling still finish. The trainer then trains the kept groups if there are at
least `min_groups_per_step` (default: a full `groups_per_step` batch); otherwise
it saves configured checkpoints and raises `rl.SamplingExhausted` (`batch`,
`rejected`). Both limits may change on resume. `train/groups` reports the groups
in each batch.

`DynamicSampling(keep=...)` adds a filter after the built-in signal check: it
receives each `CompletedGroup` with trainable advantages and returns `False` to
reject it, for example to filter on a correctness metric in `traj.metrics` when
the training reward includes shaping. It cannot keep a group without signal.
Sync or async callables work; keep them cheap and deterministic. Rejections
spend the budget and are counted in `sampling/groups_rejected_by_keep`. The
filter is part of the resume fingerprint: implement `contract()` to version it,
otherwise its qualified name is used. Finite datasets finish normally, training any
remaining informative groups as a smaller final batch. With `repeat_dataset=False`,
`steps` is a maximum, but learning-rate schedules still use that requested horizon;
early exhaustion does not rescale decay. Use `repeat_dataset=True` to target the
full schedule, subject to the sampling budget.
If every group is rejected, the trainer warns that no training occurred and skips
the final evaluation; an explicitly requested initial evaluation still runs.

`Admission.ahead` defaults to `max_staleness` and cannot exceed it. `oversample`
prepares extra groups within that bound, including when filtering is off;
synchronous admission requires `oversample=1`. Trainer `max_staleness=` and
`Schedule.admit_ahead` / `oversample_factor` are deprecated and emit
`FutureWarning`; migrate to `Admission`.
To preserve default lookahead, use `Admission(max_staleness=N, ahead=min(2, N))`.
For a custom Schedule, use `ahead=min(admit_ahead, N)` and
`oversample=oversample_factor`, then remove those Schedule options. Do not mix
the APIs; equivalent settings keep existing checkpoint fingerprints compatible.

For Console, either log `step.metrics` yourself or pass
`metrics=rl.Metrics(steps=True)` to `AsyncTrainer`. Separately,
`rl.Metrics(interval=60)` publishes `progress/*` every minute. Both streams
default to off; enable only streams your script does not already publish.

`progress/finished_groups_awaiting_training` counts distinct finished groups in
the trainer and buffered lookahead results (before filtering). Groups stay counted
through their optimizer update and leave when consumed or discarded; this is not
a cumulative total. `progress/rollouts/finished_groups` covers only engine results
awaiting collection. Both reuse periodic progress reporting.

`sampling/reward_mean` covers raw scored arrivals, including rejected groups;
`reward/mean` covers selected training groups. `sampling/rollout/*` and
`sampling/truncated/*` describe arrivals since the previous batch. Kept/rejected
counts, acceptance rate, and `sampling/rejected_generated_tokens` (generation
spent on rejected groups) are emitted only with dynamic sampling enabled.
Reward mean and acceptance rate are omitted without scored or group arrivals,
respectively.

### Batch order

By default a batch takes the reward groups that finish first. When rollout
times vary widely (long agentic tasks, for example), the first batches of a
run, and the first ones after a resume that restarts rollouts, then hold mostly
short rollouts, and short often means easy. To train groups in the order they
were admitted instead, pass `batching=rl.Batching(order="admission")`:

```python
trainer = rl.AsyncTrainer(
    # ... engine, optimizer, completion, loss, groups_per_step=64 ...
    admission=rl.Admission(max_staleness=16, ahead=10),
    batching=rl.Batching(order="admission"),
)
```

With `K = floor(max_skipped_group_ratio × groups_per_step)`, each batch takes
finished groups oldest-admitted first from a window of the oldest
`groups_per_step + K` outstanding groups, so it passes over at most `K`
unfinished, older groups; the trainer waits while more of the oldest groups
are still sampling. The default ratio is 0.25; `0` trains exactly the oldest
groups, and ratios above 1 widen the window past more than one batch. The first
update waits for most of the first groups admitted, so a run starts with a
burn-in: its first update comes later, and later updates are unaffected. Groups
that finish and wait for older ones do not count against `Admission.ahead`,
which keeps rollouts sampling meanwhile; all outstanding groups still train
within `max_staleness`, so leave room between the two (as `ahead=10` with
`max_staleness=16` does). Resumed groups keep their place, including rollouts
that start again from their reset. The order and allowance are part of the
resume fingerprint. `batch_order="admission"` is the older strict form: it
always trains the oldest groups and counts waiting groups against `ahead`.

## Rollout worker processes

When one Python process cannot keep up with the rollouts in flight (its event
loop pegged at one core while sampling results queue), run rollout groups in
several processes. Build the engine with an importable factory:

```python
def make_engine(sampler, config, *, worker):  # top level of an importable module
    return rl.RolloutEngine(sampler, env=MyEnv, renderer=renderer_for(config), ...)

engine = rl.RolloutEngine.spawn(make_engine, model=model, args=(config,), workers=4)
trainer = rl.AsyncTrainer(engine=engine, ...)  # unchanged
```

- `workers=1` (the default) calls the factory in this process and returns its
  engine: exactly the single-process engine.
- With more workers, each process builds its own engine and runs whole groups:
  sampling, tokenization, environment calls and grading. The trainer keeps
  admission, staleness, batching, updates and checkpoints in this process.
- `worker` is `rl.WorkerInfo(index, count)` in a worker, for splitting
  per-process resources such as sandbox quotas. The factory is also called once
  with `worker=None` in the trainer's process to describe the engine, so
  building one must not start environments.
- `args` must be picklable. A River `Model` reaches each worker as a
  sampling-only handle on the same model; any other sampler needs
  `sampler=`, a picklable callable that builds it in the worker.
- `Schedule.concurrency` and the sampling request limit are totals, divided
  among the workers. Seeds depend on admission order, not on the worker count.
- Checkpoints keep the single-process format: a run can resume with another
  worker count, including `workers=1` or an older client.
- A crashed worker restarts. Its groups resume from the last checkpoint
  snapshot or rerun from reset. More than `max_worker_restarts` crashes
  (default 3) within `restart_window` seconds (default 1800) stop the run.
- Results that only the environment process knows, such as a grader's
  details, must travel on the trajectory (for example `traj.metrics`).

## Rust rollout core

`rl.RolloutEngine(..., core="rust")` moves the engine's sampling runtime into
a compiled extension: admission and batching, submissions, retries and
deadlines, and result delivery (polling or push). Environments, the renderer,
rewards, the trainer and checkpoints are unchanged, and so are samples and
trajectories, token for token. It costs the engine's process far less CPU per
sampled result, so one process carries more rollouts; it combines with
`RolloutEngine.spawn` (pass `core="rust"` in the factory).

- The core is built into river-client; there is nothing extra to install.
  An install without its extension makes `core="rust"` raise `ImportError`;
  it never falls back to `core="python"`.
- `core="python"` is the default.
- Checkpoints are the same with either core: a run saved with one resumes with
  the other.
- Not yet supported, and refused with an error: image prompts,
  `Session(before_poll=...)` and `Client(compression="gzip")`.

## Automatic sampling metrics

Each trainer `Step.metrics` includes `sampling/prompt_tokens`,
`sampling/cached_prompt_tokens`, `sampling/generated_tokens`, request/prompt
counts, KV refresh counts, and client queue/request durations. No separate engine
polling is needed. `sampling/cached_prompt_fraction` is cached prompt tokens
divided by prompt tokens (not the fraction of requests
with a hit); it is omitted when no prompt tokens were reported.

These are deltas since the preceding emitted step, not totals to sum repeatedly.
With async lookahead or oversampling, they describe sampling work during that
interval, not just trajectories consumed by that training batch. They include
work while the caller handles a yielded step and start fresh after resume.
Evaluation uses its own engine and is not included. In-flight/ready counts are
current gauges. `sampling/generated_tokens_per_second` uses the entire interval
(including training and caller time), not just time spent decoding. Retention
mode is separate from actual token cache hits.
