import { describe, it, expect } from 'vitest';
import { createGuard, isGuardError, GUARD_ERROR_NAMES, DEFAULT_GUARD_LIMITS } from '../guard.js';

// Deterministic clock and macrotask queue.
function harness(limits = {}) {
  let t = 1000;
  const tasks = [];
  const clock = {
    now: () => t,
    advance: (ms) => {
      t += ms;
    },
  };
  const schedule = (fn, ms) => {
    const task = { fn, at: t + ms, cancelled: false };
    tasks.push(task);
    return task;
  };
  const cancel = (task) => {
    task.cancelled = true;
  };
  // run every task due at the current time (one macrotask turn)
  const runDue = () => {
    const due = tasks.filter((x) => !x.cancelled && x.at <= t);
    for (const task of due) {
      tasks.splice(tasks.indexOf(task), 1);
      task.fn();
    }
    return due.length;
  };
  const guard = createGuard({ limits, now: clock.now, schedule, cancel });
  return { guard, clock, tasks, runDue };
}

const thrown = (fn) => {
  try {
    fn();
  } catch (e) {
    return e;
  }
  return null;
};

const callN = (guard, n) => {
  for (let i = 0; i < n; i += 1) guard.check();
};

describe('createGuard', () => {
  it('exposes defaults within the SRS ranges (slice ~1-2 s)', () => {
    expect(DEFAULT_GUARD_LIMITS.maxSyncSliceMs).toBeGreaterThanOrEqual(1000);
    expect(DEFAULT_GUARD_LIMITS.maxSyncSliceMs).toBeLessThanOrEqual(2000);
    const { guard } = harness({ maxSyncSliceMs: 1500 });
    expect(guard.limits.maxSyncSliceMs).toBe(1500);
    expect(Object.isFrozen(guard)).toBe(true);
  });

  it('trips PW_BUDGET_EXCEEDED just past maxIterations', () => {
    const { guard } = harness({ maxIterations: 10 });
    callN(guard, 10);
    const err = thrown(() => guard.check());
    expect(err.code).toBe('PW_BUDGET_EXCEEDED');
    expect(err.name).toBe('LoopBudgetExceeded');
    expect(err.message).toMatch(/^PW_BUDGET_EXCEEDED: /);
    expect(isGuardError(err)).toBe(true);
    expect(guard.state()).toMatchObject({ iterations: 11, tripped: 'PW_BUDGET_EXCEEDED', ended: false });
  });

  it('is sticky: every later call throws a fresh error with the same code', () => {
    const { guard } = harness({ maxIterations: 1 });
    guard.check();
    const a = thrown(() => guard.check());
    const b = thrown(() => guard.check());
    const c = thrown(() => guard.checkNow());
    expect(a).not.toBe(b);
    expect([a.code, b.code, c.code]).toEqual(['PW_BUDGET_EXCEEDED', 'PW_BUDGET_EXCEEDED', 'PW_BUDGET_EXCEEDED']);
    expect(guard.state().iterations).toBe(2); // tripped calls are not counted further
  });

  it('survives catch-and-continue (a loop that swallows the error cannot proceed)', () => {
    const { guard } = harness({ maxIterations: 100 });
    let swallowed = 0;
    let outer = 0;
    const err = thrown(() => {
      for (;;) {
        guard.check(); // outer loop body check
        outer += 1;
        try {
          for (;;) guard.check();
        } catch {
          swallowed += 1;
        }
      }
    });
    expect(err.code).toBe('PW_BUDGET_EXCEEDED');
    expect(swallowed).toBe(1);
    expect(outer).toBe(1);
  });

  it('reads the clock only every 1024 calls', () => {
    let reads = 0;
    const guard = createGuard({ now: () => { reads += 1; return 0; }, schedule: () => null });
    const before = reads;
    callN(guard, 1023);
    expect(reads).toBe(before);
    guard.check();
    expect(reads).toBe(before + 1);
    callN(guard, 1024);
    expect(reads).toBe(before + 2);
  });

  it('trips PW_SYNC_SLICE_EXCEEDED when the event loop never gets a turn', () => {
    const { guard, clock } = harness({ maxSyncSliceMs: 200 });
    callN(guard, 1023);
    clock.advance(201);
    const err = thrown(() => guard.check());
    expect(err.code).toBe('PW_SYNC_SLICE_EXCEEDED');
    expect(err.name).toBe('SyncSliceExceeded');
  });

  it('restarts the slice after a macrotask turn', () => {
    const { guard, clock, runDue } = harness({ maxSyncSliceMs: 200, timeoutMs: 60000 });
    for (let round = 0; round < 5; round += 1) {
      clock.advance(150);
      runDue(); // the pending tick fires: the script yielded
      callN(guard, 1024); // sees the tick, restarts the slice, reads the clock
    }
    expect(guard.state().tripped).toBeNull();
    clock.advance(250); // no turn this time
    expect(thrown(() => callN(guard, 1024)).code).toBe('PW_SYNC_SLICE_EXCEEDED');
  });

  it('trips PW_TIMEOUT past the wall-clock deadline even if the script yields', () => {
    const { guard, clock, runDue } = harness({ maxSyncSliceMs: 200, timeoutMs: 1000 });
    let err = null;
    for (let i = 0; i < 20 && !err; i += 1) {
      clock.advance(100);
      runDue();
      err = thrown(() => callN(guard, 1024));
    }
    expect(err.code).toBe('PW_TIMEOUT');
    expect(err.name).toBe('Timeout');
  });

  it('checkNow() reads the clock on every call without counting an iteration', () => {
    const { guard, clock } = harness({ maxSyncSliceMs: 200, maxIterations: 1 });
    guard.checkNow();
    guard.checkNow();
    expect(guard.state().iterations).toBe(0);
    clock.advance(201);
    expect(thrown(() => guard.checkNow()).code).toBe('PW_SYNC_SLICE_EXCEEDED');
  });

  it('end() poisons the guard for late callbacks (PW_RUN_ENDED)', () => {
    const { guard } = harness();
    guard.check();
    guard.end('done');
    const err = thrown(() => guard.check());
    expect(err.code).toBe('PW_RUN_ENDED');
    expect(err.name).toBe(GUARD_ERROR_NAMES.PW_RUN_ENDED);
    expect(err.message).toContain('done');
    expect(thrown(() => guard.awaitHook(1)).code).toBe('PW_RUN_ENDED');
    expect(guard.state().ended).toBe(true);
  });

  it('abort() trips PW_ABORTED and ends the run', () => {
    const { guard } = harness();
    guard.abort('user cancelled');
    const err = thrown(() => guard.check());
    expect(err.code).toBe('PW_ABORTED');
    expect(err.name).toBe('Aborted');
    expect(guard.state()).toMatchObject({ tripped: 'PW_ABORTED', ended: true });
  });

  it('a trip keeps its first cause after abort or end', () => {
    const { guard } = harness({ maxIterations: 0 });
    thrown(() => guard.check());
    guard.abort();
    expect(thrown(() => guard.check()).code).toBe('PW_BUDGET_EXCEEDED');
  });
});

describe('awaitHook', () => {
  it('returns the value synchronously under yieldEveryMs', () => {
    const { guard } = harness({ yieldEveryMs: 50 });
    const v = { a: 1 };
    expect(guard.awaitHook(v)).toBe(v);
  });

  it('returns a promise resolved after one macrotask once yieldEveryMs of sync time accumulated', async () => {
    const { guard, clock, tasks, runDue } = harness({ yieldEveryMs: 50, maxSyncSliceMs: 200 });
    clock.advance(60);
    const p = guard.awaitHook('v');
    expect(p).toBeInstanceOf(Promise);
    expect(tasks.length).toBeGreaterThan(0);
    runDue();
    await expect(p).resolves.toBe('v');
  });

  it('rejects the delayed value when the run ends before the macrotask', async () => {
    const { guard, clock, runDue } = harness({ yieldEveryMs: 50, maxSyncSliceMs: 200 });
    clock.advance(60);
    const p = guard.awaitHook('v');
    guard.end();
    runDue();
    await expect(p).rejects.toMatchObject({ code: 'PW_RUN_ENDED' });
  });

  it('throws PW_SYNC_SLICE_EXCEEDED for a microtask-only await loop', () => {
    const { guard, clock } = harness({ yieldEveryMs: 1e9, maxSyncSliceMs: 200 });
    clock.advance(201);
    expect(thrown(() => guard.awaitHook(1)).code).toBe('PW_SYNC_SLICE_EXCEEDED');
  });
});

describe('race', () => {
  it('resolves with the script value and ends the guard (cancelling its timer)', async () => {
    const { guard, tasks } = harness({ timeoutMs: 1000 });
    await expect(guard.race(Promise.resolve(42))).resolves.toBe(42);
    expect(guard.state().ended).toBe(true);
    expect(tasks.filter((t) => t.at > 1000 && !t.cancelled)).toHaveLength(0);
  });

  it('passes through script errors and ends the guard', async () => {
    const { guard } = harness();
    await expect(guard.race(Promise.reject(new TypeError('x')))).rejects.toBeInstanceOf(TypeError);
    expect(thrown(() => guard.check()).code).toBe('PW_RUN_ENDED');
  });

  it('rejects with PW_TIMEOUT for a never-settling promise and poisons the guard', async () => {
    const { guard, clock, runDue } = harness({ timeoutMs: 1000 });
    const r = guard.race(new Promise(() => {}));
    clock.advance(1001);
    runDue();
    await expect(r).rejects.toMatchObject({ code: 'PW_TIMEOUT', name: 'Timeout' });
    expect(thrown(() => guard.check()).code).toBe('PW_TIMEOUT');
  });

  it('rejects at once when the guard trips inside a detached continuation', async () => {
    const { guard } = harness({ maxIterations: 3 });
    const r = guard.race(new Promise(() => {}));
    expect(thrown(() => callN(guard, 4)).code).toBe('PW_BUDGET_EXCEEDED');
    await expect(r).rejects.toMatchObject({ code: 'PW_BUDGET_EXCEEDED' });
  });

  it('rejects with PW_ABORTED on abort()', async () => {
    const { guard } = harness();
    const r = guard.race(new Promise(() => {}));
    guard.abort('stop');
    await expect(r).rejects.toMatchObject({ code: 'PW_ABORTED' });
  });

  it('rejects immediately when raced after a trip', async () => {
    const { guard } = harness({ maxIterations: 0 });
    thrown(() => guard.check());
    await expect(guard.race(Promise.resolve(1))).rejects.toMatchObject({ code: 'PW_BUDGET_EXCEEDED' });
  });

  it('works with the real Date.now and setTimeout', async () => {
    const guard = createGuard({ limits: { timeoutMs: 50 } });
    const t0 = Date.now();
    await expect(guard.race(new Promise(() => {}))).rejects.toMatchObject({ code: 'PW_TIMEOUT' });
    expect(Date.now() - t0).toBeLessThan(1000);
  });
});

describe('isGuardError', () => {
  it('recognises only errors the guard created (identity), never a PW_* code a script set', async () => {
    expect(isGuardError(null)).toBe(false);
    expect(isGuardError(new Error('x'))).toBe(false);
    expect(isGuardError(Object.assign(new Error('x'), { code: 'ENOENT' }))).toBe(false);
    // SPOOF finding: a script error carrying a guard code and name is not a guard error
    expect(isGuardError(Object.assign(new Error('x'), { code: 'PW_TIMEOUT', name: 'Timeout' }))).toBe(false);
    const guard = createGuard({ limits: { maxIterations: 1 } });
    let real;
    try {
      guard.check();
      guard.check();
    } catch (err) {
      real = err;
    }
    expect(real).toMatchObject({ name: 'LoopBudgetExceeded', code: 'PW_BUDGET_EXCEEDED' });
    expect(isGuardError(real)).toBe(true);
    real.name = 'Whatever'; // renaming a genuine guard error does not unregister it
    expect(isGuardError(real)).toBe(true);
    guard.end();
  });
});
