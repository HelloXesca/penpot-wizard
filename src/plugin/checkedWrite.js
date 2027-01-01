// SRS-26 FR-3.6, FR-3.9: compare, write, read back, one target at a time. It knows nothing of colours, findings or
// pages: a `kind` = { read(target, pp), same(read, expects), write(target, pp, args, expects),
// wrote(target, pp, args, expects, before), restore(target, pp, read), hold? }. `expects` is parallel to `targets`.
// There is no await between a target's compare and its write, so no other edit can slip in.

const attempt = (fn) => {
  try {
    return fn();
  } catch {
    return null;
  }
};

/** Equal as Penpot may give a value back: keys in any order, null for a missing key, numbers rounded, methods ignored. */
export function sameValue(a, b) {
  const none = (v) => v == null || typeof v === 'function'; // an image fill has a method, new on each read
  if (none(a) || none(b)) return none(a) && none(b);
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 1e-3;
  if (typeof a !== 'object' || typeof b !== 'object') return a === b;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => sameValue(a[k], b[k]));
}

/**
 * A failed target is put back and read again: `failed` when it is as it was, `unknown` when that is not so.
 *
 * A kind with `settle` cannot finish at once (it waits for Penpot's layout): every target is written first, then `wait()`,
 * then `guard()` (a reason to stop, or null) and `settle(target, pp, args, expects, made, go, waited)` per target, which
 * finishes it or takes back what it made and answers 'fixed', 'skipped', 'failed' or 'unknown'. It never writes to a
 * target it cannot find. `write` notes in `made` what it created, so that it can be taken back after a failure too. A
 * second `wait()` follows, so that the layout is in the same undo step, also after a failed write.
 *
 * A kind whose writes arrive later has its own `wait(mades)` in place of `wait()`: it never throws, and it returns only
 * when what `write` and `settle` noted in `made` can be read, or after its time limit. The undo block of the caller is
 * open all that time.
 *
 * A kind with `rounds` writes in steps with a layout between them: `settle` may answer 'again' ("I wrote something, wait
 * and call me again"), at most `rounds` times in all, then the target is 'unknown'. A reason of the guard is kept once
 * given. A failed write is not restored at once: it goes to `settle` with `made.failed`.
 * @returns {Promise<{ fixed: string[], skipped: string[], failed: string[], unknown?: string[], seen?: any[], reason?: string }>}
 */
export async function runCheckedWrites(pp, kind, { targets, expects, args }, { dryRun = false, wait, guard } = {}) {
  const out = { fixed: [], skipped: [], failed: [] };
  const add = (outcome, id) => (out[outcome] ??= []).push(id);
  const placed = [];
  // what a kind says did not match, for a trial to read; the user is not shown it
  const note = (id, made) => { if (made.why) (out.why ??= {})[id] = made.why; };
  let touched = false;
  targets.forEach((target, i) => {
    const before = attempt(() => kind.read(target, pp, expects[i]));
    // a dry run of a kind that looks reads now what its click will compare with, so there is nothing to compare yet
    if (dryRun && kind.look) {
      const seen = before && attempt(() => kind.look(target, pp, args));
      (out.seen ??= []).push(seen || null);
      add(seen ? 'fixed' : 'skipped', target.id);
      return;
    }
    if (!before || !attempt(() => kind.same(before, expects[i]))) {
      add('skipped', target.id);
      return;
    }
    if (dryRun) {
      add('fixed', target.id);
      return;
    }
    const made = {};
    touched = true;
    const done = attempt(() => {
      kind.write(target, pp, args, expects[i], made);
      return kind.wrote(target, pp, args, expects[i], before, made);
    });
    if (!done && kind.rounds) made.failed = true;
    if (done || kind.rounds) {
      if (kind.settle) placed.push({ target, i, made });
      else add('fixed', target.id);
    } else {
      const clean = attempt(() => kind.restore(target, pp, before, made));
      const back = kind.settle ? clean : attempt(() => sameValue(kind.read(target, pp, expects[i]), before));
      add(back ? 'failed' : 'unknown', target.id);
      note(target.id, made);
    }
  });
  if (!kind.settle || !touched) return out;
  const rest = () => (kind.wait ? kind.wait(placed.map((p) => p.made)) : wait());
  let waited = await rest();
  let reason = null;
  let open = placed;
  for (let round = 1; round === 1 || open.length; round += 1) {
    try {
      reason ??= guard?.() ?? null;
    } catch {
      // a check that cannot be read is a reason to stop; what was made is still taken back
      reason = 'asset-changed';
    }
    open = open.filter(({ target, i, made }) => {
      const outcome = attempt(() => kind.settle(target, pp, args, expects[i], made, !reason, waited));
      if (outcome === 'again' && round < (kind.rounds ?? 1)) return true;
      add((outcome !== 'again' && outcome) || 'unknown', target.id);
      note(target.id, made);
      return false;
    });
    waited = await rest();
  }
  if (reason) out.reason = reason;
  return out;
}
