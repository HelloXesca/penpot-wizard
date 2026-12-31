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
 * @returns {Promise<{ fixed: string[], skipped: string[], failed: string[], unknown?: string[] }>} each target id once
 */
export async function runCheckedWrites(pp, kind, { targets, expects, args }, { dryRun = false } = {}) {
  const out = { fixed: [], skipped: [], failed: [] };
  targets.forEach((target, i) => {
    const before = attempt(() => kind.read(target, pp, expects[i]));
    if (!before || !attempt(() => kind.same(before, expects[i]))) {
      out.skipped.push(target.id);
      return;
    }
    if (dryRun) {
      out.fixed.push(target.id);
      return;
    }
    const done = attempt(() => {
      kind.write(target, pp, args, expects[i]);
      return kind.wrote(target, pp, args, expects[i], before);
    });
    if (done) out.fixed.push(target.id);
    else {
      attempt(() => kind.restore(target, pp, before));
      const back = attempt(() => sameValue(kind.read(target, pp, expects[i]), before));
      if (back) out.failed.push(target.id);
      else (out.unknown ??= []).push(target.id);
    }
  });
  return out;
}
