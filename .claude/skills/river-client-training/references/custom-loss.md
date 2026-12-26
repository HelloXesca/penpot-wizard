# Custom losses

Use `river.CustomLoss` when a built-in loss does not express your objective.
Install the extra for capturing custom objectives; a client GPU is not required:

```bash
pip install 'river-client[custom-loss]'
```

## Define, prepare, and train

The callable receives logits `[T, V]` and declared input columns for **one
example**. Return a scalar tensor, or `(scalar, scalar_metrics)`.
With an existing `model`:

```python
import river_client as river
from torch.nn import functional as F


def objective(logits, inputs):
    ce = F.cross_entropy(logits, inputs["targets"], reduction="none").float()
    loss = (ce * inputs["weights"]).sum()
    return loss, {"weight_sum": inputs["weights"].sum()}


loss = model.prepare_loss(
    river.CustomLoss(objective, inputs={"targets": "int64", "weights": "float32"})
)
data = [
    {
        "input_ids": [1, 2, 3],
        "loss_data": {"targets": [2, 3, 0], "weights": [1.0, 1.0, 0.0]},
    }
]
fb = model.forward_backward(data, loss_fn=loss, zero_out=True)
model.optim_step(lr=1e-4)  # Only reached after successful backward.
print(fb.metrics)  # Includes the supplied custom/weight_sum metric.
```

Keep the value returned by `prepare_loss`. It validates the objective and binds
its formula and constants to this model. Prepare again after changing constants
or using another model/session. Put changing per-token values in `loss_data`.
Batches are also validated when submitted.

The prepared loss works with `model.forward` and `model.train_step` too.
`train_step` queues the optimizer before backward finishes; use separate calls
as above when the optimizer must wait for successful backward.

## Reductions and inputs

- Reductions apply within each example. Final example losses and metrics are
  summed across the batch, without extra averaging. Cross-example objectives are
  unsupported. Choose normalization in your formula; `rl.CustomLoss` has no
  built-in `normalize` option.
- For a masked per-example mean with 0/1 weights, divide the example's numerator
  by `inputs["weights"].sum().clamp_min(1)`. This sums example means; it is not a
  batch-wide token mean.
- Declare vector columns with `"int32"`, `"int64"`, or `"float32"`. For a `[T, K]`
  matrix, use a declaration such as `{"dtype": "int32", "shape": ("T", 32)}`.
  `loss_data` must contain exactly those columns, with finite values and matching
  shapes. Use integer values for integer columns and floats for float columns.
- Supply targets explicitly: position `i` is the target predicted from
  `input_ids[i]`. Targets are not shifted automatically, and the last position
  is **not** automatically masked. Use valid vocabulary IDs even for masked
  targets, and mask unwanted positions in the objective.
- Submit unpadded sequences. Omit `attention_mask` or supply all ones. Loss masks
  belong in `loss_data`, not `attention_mask`.
- For images, use `model_input` chunks. Columns must include the image's
  `expected_tokens` positions; provide valid placeholder targets and mask them.
- Optional metrics must be scalar tensors and are returned as `custom/<name>`.
  Custom losses do not return built-in diagnostics or per-token logprobs.

## Supported formulas

Custom objectives use a supported subset of PyTorch, not arbitrary Python:

- Start with `F.cross_entropy(..., reduction="none")` using default options, or
  vocabulary-axis `log_softmax` followed by `gather` using a declared `[T, K]`
  integer column. Positive constant temperature scaling is supported. Do not cast the full
  logits tensor; `log_softmax` can request `dtype=torch.float32`.
- On selected values, use arithmetic, clamps, `minimum`/`maximum`, square,
  negation, `exp`, `expm1`, `log`, `sqrt`, detach, and float32 casts.
- Reduce with `sum`, `mean`, `amin`, `amax`, `logsumexp`, `var`, or `std`, using
  `keepdim=False` and no dtype override. Candidate-axis summation is supported.
  Reduced model-dependent scalars cannot feed back into tokenwise computations,
  even after detach.
- Use Python numeric constants or declared inputs, not captured tensors or
  parameters. Do not branch on input values, sequence length, device, dtype, or
  autograd state. Keep full-vocabulary processing on the supported path above.

`prepare_loss` reports unsupported expressions. Do not bypass validation or
silently replace a rejected objective with another loss.

## Use with AsyncTrainer

Pass `rl.CustomLoss(...)` as the trainer's `loss`. The trainer prepares it before
rollouts. Without an adapter, it supplies any requested subset of
`targets:int64`, `old_logprobs:float32`, `advantages:float32`, and `mask:float32`:

```python
from river_client import rl


def policy_objective(logits, inputs):
    nll = F.cross_entropy(logits, inputs["targets"], reduction="none").float()
    return (nll * inputs["advantages"] * inputs["mask"]).sum()


rl_loss = rl.CustomLoss(
    loss=river.CustomLoss(
        policy_objective,
        inputs={"targets": "int64", "advantages": "float32", "mask": "float32"},
    )
)
# Pass loss=rl_loss to rl.AsyncTrainer(...).
```

For other columns, provide `input_adapter(datum)` returning the declared inputs.
Use `datum["loss_data"]["mask"]` for eligible positions. Request extra sampling
metadata with `requirements=rl.LossRequirements(...)` on the wrapper, as shown in
the main skill. Checkpointed adapters also implement `contract()` describing their
configuration. Overlapped training preserves each example's reductions and scalar
operations. With batch-standardized advantages, each loss or metric must scale
proportionally with the advantages or be independent of them. For other objectives,
use group-local standardization or disable backward overlap.

## Validation errors

The client and server check supported operations, graph and input size, and
memory use. Limits can change; rely on validation rather than hardcoded bounds.

Local validation generally raises `ValueError` or `TypeError`; capture can also
raise a PyTorch error. Server rejections raise `river.RiverConnectionError`:
inspect its `status_code` and `details` for the reason.

- `INVALID_ARGUMENT`: fix the formula or inputs, simplify the loss/metrics, or
  reduce a batch that is too large. Retrying unchanged will not help.
- `FAILED_PRECONDITION`: check custom-loss availability for this model/endpoint
  with River support.
