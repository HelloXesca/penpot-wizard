// E2E-only (SRS-34 FR-1.1). Times every script: how long it waited for its turn and how long it ran.
// The body of runScript is not touched: it gets the queue through deps.mutex, so a queue that keeps the
// time is passed in. A record holds numbers, names and the call id, never the code or the result.

export const MAX_SCRIPT_TIMINGS = 500;
let records = [];

/** Runs `core(args)` and keeps its times. Never throws for its own reasons, and never changes the result. */
export async function timeScriptRun(core, mutex, args, now = Date.now) {
  let calledAt = 0;
  let waitMs = 0;
  let grantedAt = null;
  let timedArgs;
  try {
    const given = args.deps && typeof args.deps === 'object' ? args.deps : {};
    const queue = given.mutex || mutex;
    const timed = {
      acquire: async (signal) => {
        calledAt = now();
        const got = await queue.acquire(signal);
        const answeredAt = now();
        waitMs = answeredAt - calledAt;
        if (typeof got === 'function') grantedAt = answeredAt; // else 'busy' or 'aborted': it never ran
        return got;
      },
    };
    timedArgs = { ...args, deps: { ...given, mutex: timed } };
  } catch {
    return core(args);
  }
  const result = await core(timedArgs);
  try {
    records.push({
      toolCallId: typeof args.toolCallId === 'string' ? args.toolCallId : null,
      waitMs,
      runMs: grantedAt === null ? 0 : now() - grantedAt,
      codeChars: typeof args.code === 'string' ? args.code.length : 0,
      ok: result?.success === true,
      errorType: result?.error?.type ?? null,
    });
    if (records.length > MAX_SCRIPT_TIMINGS) records = records.slice(-MAX_SCRIPT_TIMINGS);
  } catch {
    // a lost time must never break a script
  }
  return result;
}

export const peekScriptTimings = () => [...records];

/** Returns the records and empties the list. */
export function takeScriptTimings() {
  const out = records;
  records = [];
  return out;
}
