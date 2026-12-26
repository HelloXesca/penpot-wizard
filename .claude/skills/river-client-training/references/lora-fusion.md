# Fuse and quantize LoRA checkpoints (`river_client.ptq`)

Post-Training Quantization (PTQ) LoRA fusion merges a trained LoRA adapter into
its quantized base model and re-quantizes the merged weights into a standalone
full-weight Hugging Face inference checkpoint (`FP8`, `NVFP4`, or `MXFP4`).

Use `river_client.ptq` when you want:

- **Native serving throughput** on dedicated deployments without per-request
  LoRA adapter overhead.
- **Standalone quantized weights** for self-hosting or offline evaluation
  without inflating quantized weights to BF16 as PEFT `merge_and_unload()` does.

If you only need the unfused PEFT LoRA adapter files, use
`river_client.hf_export` instead.

## Supported models

PTQ LoRA fusion supports the following models (pass an owned LoRA inference or
training checkpoint URI `river://<run_id>/weights/<name>` or a
`river.Checkpoint` object):

| Model | Aliases | Output quantization |
|---|---|---|
| `zai-org/GLM-5.3-Flash` | — | Block-128 FP8 |
| `nvidia/GLM-5.3-NVFP4` | `zai-org/GLM-5.3` / `GLM-5.3` | NVFP4 |
| `deepseek-ai/DeepSeek-V4.1-Flash-1017` | `deepseek-ai/DeepSeek-V4.1-Flash` | MXFP4 routed experts + FP8 attention/shared expert |
| `nvidia/NVIDIA-Nemotron-3.5-Super-VL-120B-A12B-NVFP4` | — | NVFP4 |
| `Qwen/Qwen3.8-27B-FP8` | — | Block-128 FP8 |

## Modes and calibration data

### `mode="gptq"` (recommended default)

Data-aware GPTQ uses activation statistics from representative tokenized
sequences to compensate quantization error when folding the LoRA delta back into
low-precision weights.

- **Recommended budget:** 1M–4M tokens drawn from your target or training
  distribution (rendered with the same tokenizer/chat template used during
  training).
- **Per-sequence bounds:** each sequence must contain at least 2 and at most
  `262,144` non-negative integer token IDs.
- **Job cap on `api.river.ai`:** `4,000,000` total calibration tokens per job.

Pass calibration data as token sequences, a 2D NumPy array, or training datums:

```python
import numpy as np
from river_client import ptq

# 1. Plain list[list[int]] (or 1D np.ndarray per sequence)
calibration_tokens = [
    tokenizer.encode(prompt_and_response, add_special_tokens=False)
    for prompt_and_response in representative_texts
]

# 2. 2D np.ndarray of fixed-length token rows
calibration_array = np.asarray(fixed_length_rows, dtype=np.int64)

# 3. train_step-style datum dicts (reuse batches from training or a renderer directly)
calibration_datums = [
    renderer.build_training_example(messages).to_dict()
    for messages in sample_conversations
]

job = ptq.run_ptq_job(
    client,
    "river://run-id/weights/final",
    mode="gptq",
    calibration=calibration_datums,   # or calibration_tokens / calibration_array
    name="fused-v1",
)
print(job.output_uri, job.calibration_tokens)
```

Any mapping element in `calibration` must carry exactly one of `"input_ids"`,
`"tokens"`, or text-only `"model_input"` chunks (the form emitted by
`renderer.build_training_example(...).to_dict()` for GLM, Qwen, and DeepSeek
renderers; image chunks are rejected because PTQ calibration is text-only).
Payloads whose serialized protobuf size exceeds `inline_byte_limit` (default
`16 MiB`) are automatically uploaded via parallel chunked gRPC upload
(`CreateUpload` + `UploadChunk`).

### `mode="rtn"` (calibration-free)

Round-To-Nearest fusion requires no calibration data and starts immediately. Do
not pass `calibration` or `calibration_upload_id` with `mode="rtn"` (passing
either raises `ValueError`):

```python
job = ptq.run_ptq_job(
    client,
    "river://run-id/weights/final",
    mode="rtn",
    name="fused-rtn-v1",
)
```

Use `mode="gptq"` whenever quantization quality matters (especially for 4-bit
NVFP4/MXFP4 models); use `mode="rtn"` for quick smoke checks or when no
calibration text is available.

## Non-blocking submission, polling, listing, and cancellation

`ptq.run_ptq_job` is a convenience wrapper around `create_ptq_job` and
`wait_for_ptq_job`. For long-running pipelines or async orchestration, submit
and poll separately:

```python
from river_client import ptq

job = ptq.create_ptq_job(
    client,
    checkpoint,
    mode="gptq",
    calibration=calibration_tokens,
    name="fused-v1",
    idempotency_key="fuse-run-123-step-500-v1",
)
print(job.job_id, job.status)   # e.g. ptq-..., PtqJobStatus.QUEUED

# Check once without blocking:
current = ptq.get_ptq_job(client, job.job_id)

# Or block until terminal (also available as job.wait(client, ...)):
try:
    finished = ptq.wait_for_ptq_job(
        client,
        job.job_id,
        poll_interval=15.0,
        timeout=7200.0,
    )
    print("Output checkpoint:", finished.output_uri)
except ptq.PtqJobError as err:
    print(f"Job {err.job.job_id} ended {err.job.status}: {err.job.error_message}")

# List recent PTQ jobs (newest first), optionally filtered by source training run:
page = ptq.list_ptq_jobs(client, training_run_id="run-123", limit=20)
for item in ptq.iter_ptq_jobs(client, training_run_id="run-123"):
    print(item.job_id, item.status, item.output_uri)

# Cancel a queued or running job (idempotent if already cancelled):
cancelled = ptq.cancel_ptq_job(client, job.job_id)
```

Pass `raise_on_error=False` to `wait_for_ptq_job` / `run_ptq_job` to inspect a
`failed` or `cancelled` `PtqJob` without raising `PtqJobError`.

## Idempotency (`idempotency_key`)

Supply a stable `idempotency_key` (1–255 non-whitespace printable ASCII
characters) when submitting from retryable jobs or orchestrators:

- Retrying `create_ptq_job` with the same `idempotency_key` and identical
  request parameters returns the original `PtqJob` without creating a duplicate.
- Reusing an `idempotency_key` with different parameters (checkpoint, mode,
  name, calibration, `durable`, or `ttl_seconds`) fails with `ALREADY_EXISTS`.
- When `idempotency_key` is omitted, the SDK generates a fresh UUID per call so
  transient transport retries stay safe.
- When a large calibration payload triggers automatic chunked upload alongside
  an explicit `idempotency_key`, the client records the upload ID in a local
  idempotency journal (default under `~/.cache/river-client`; override with
  `RIVER_CLIENT_CACHE_DIR`) so retries across restarts reuse the same upload.

## Output URI, durability, and retention (`durable`, `ttl_seconds`)

A succeeded PTQ job registers a standalone full-weight inference checkpoint
under a companion run ID:

```text
river://<run_id>-ptq/weights/<name>
```

- `name` must be a single path segment without `"/"` and must not already exist;
  when omitted, the server assigns `ptq-<short_id>`.
- `durable=True` (server default) uploads the fused full-weight checkpoint to
  durable cloud storage so it persists across cluster restarts and can be
  downloaded.
- `durable=False` keeps the output only as a temporary checkpoint on shared
  storage (no cloud upload; cannot be recovered after expiry).
- `ttl_seconds` sets an optional positive-integer lifetime measured from job
  completion (bounded by the server's checkpoint retention cap).

```python
job = ptq.run_ptq_job(
    client,
    checkpoint,
    mode="gptq",
    calibration=calibration_tokens,
    name="eval-candidate",
    durable=False,
    ttl_seconds=86400,   # 24 hours from completion
)
```

## Quotas and billing on `api.river.ai`

| Limit | Value on `api.river.ai` |
|---|---|
| Max calibration tokens per job | `4,000,000` (each sequence `<= 262,144` tokens) |
| Concurrent active PTQ jobs per owner | `2` (queued + running) |
| Hourly submission rate limit per owner | `6` jobs / hour |
| Daily submission rate limit per owner | `24` jobs / day |
| PTQ fusion compute charge | `$0` (free) |
| Output checkpoint storage | Standard cloud checkpoint storage rate when `durable=True` |

Exceeding concurrency or rate limits rejects `create_ptq_job` with
`RESOURCE_EXHAUSTED`.

## Deploy a fused checkpoint

Pass `job.output_uri` directly to `client.create_deployment` (requires dedicated
deployment access for the team and base model):

```python
from openai import OpenAI

deployment = client.create_deployment(
    checkpoint=job.output_uri,
    prefill_replicas=2,
    decode_replicas=2,
    wait=True,
)
# Or unified replicas:
# deployment = client.create_deployment(checkpoint=job.output_uri, unified_replicas=2, wait=True)

inference = OpenAI(
    api_key=os.environ["RIVER_API_KEY"],
    base_url=deployment.base_url,
    max_retries=8,
)
```

Because the weights are already merged into the base quantization format,
dedicated deployments serve the checkpoint at full native full-weight speed with
no LoRA runtime overhead.

## Download raw Hugging Face shards

A durable PTQ output checkpoint is already a complete standalone Hugging Face
model directory (quantized safetensors shards, `model.safetensors.index.json`,
`config.json`, and tokenizer files). **Do not pass `--format hf`** (which runs
`river_client.hf_export`, an unfused PEFT adapter converter).

Download the raw shards directly with the `river` CLI (default `--format raw`):

```bash
# Find the checkpoint ID under the companion <run_id>-ptq run:
river checkpoints list --run <run_id>-ptq

# Download the standalone HF shards without --format hf:
river checkpoints download <checkpoint_id> --out ./fused-model
```

Or in River Console, open the checkpoint under `<run_id>-ptq` and choose
**Download HF checkpoint script** (`RIVER_API_KEY=... python download.py`).
