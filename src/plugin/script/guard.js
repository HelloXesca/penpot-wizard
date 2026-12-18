// Runtime guard for instrumented scripts (SRS-3 FR-4.9, FR-4.14).
//
// Dependency-free on purpose: this file may be bundled into plugin.js, which
// runs inside Penpot's SES compartment. It must never contain the token
// classes SES rejects (direct-eval call, dynamic-import call, HTML comment
// open/close), not even in comments or strings. Keep it that way; the
// prepareScript tests scan this file.
//
// The instrumented code produced by prepareScript calls `__pwChk()` at the
// start of every loop body and every function body, and (opt-in) wraps awaits
// as `await __pwAwait(await X)`. Both names are parameters of the evaluator's
// `new Function`; bind them to `guard.check` and `guard.awaitHook`.
//
// Semantics:
// - check() counts calls. Over `maxIterations` it trips PW_BUDGET_EXCEEDED.
//   Every 1024 calls it reads `now()`; past the wall-clock deadline it trips
//   PW_TIMEOUT; if the script has run longer than `maxSyncSliceMs` without the
//   event loop getting a turn it trips PW_SYNC_SLICE_EXCEEDED.
// - "Event loop got a turn" is detected with a single pending `schedule(fn, 0)`
//   callback that flips a flag; check()/awaitHook() then restart the slice.
//   Microtask-only loops (promise chains, `await null`) never let that
//   callback run, so they are caught by the slice limit too.
// - STICKY: once tripped, or once `end()`/`abort()` was called, every later
//   check()/awaitHook() throws again (a fresh Error each time, same code).
//   Catch-and-continue inside a loop therefore cannot survive, and callbacks
//   that fire after the run ended die at their first function entry.
// - race(promise) settles with the script promise or rejects with PW_TIMEOUT
//   at the deadline / PW_ABORTED on abort(), and always end()s the guard.
//   It covers `await` on promises that never settle. If the guard tripped
//   during the run, race() rejects with that guard error even when the script
//   swallowed it and returned normally.
//
// - checkNow() reads the clock on every call (for host-API boundaries).
//
// Known limits: native calls and memory cannot be interrupted or capped; only
// instrumented code reaches check().
//
// Errors are plain Error objects with `code` (PW_*) and `name` (the
// run-script error type of plan section 4.3). Every guard error is registered
// in hostErrors.js at creation; isGuardError() checks that registration (identity),
// so a script error carrying a PW_* code is never taken for a guard error.

import { hostError, hostErrorInfo } from './hostErrors';

export const GUARD_ERROR_NAMES = Object.freeze({
  PW_BUDGET_EXCEEDED: 'LoopBudgetExceeded',
  PW_SYNC_SLICE_EXCEEDED: 'SyncSliceExceeded',
  PW_TIMEOUT: 'Timeout',
  PW_ABORTED: 'Aborted',
  PW_RUN_ENDED: 'Aborted',
});

export const DEFAULT_GUARD_LIMITS = Object.freeze({
  maxIterations: 2000000,
  maxSyncSliceMs: 2000,
  timeoutMs: 60000,
  yieldEveryMs: 50,
});

const CHECK_EVERY_MASK = 1023;

const hasOwn = Function.prototype.call.bind(Object.prototype.hasOwnProperty);

export function isGuardError(err) {
  const info = hostErrorInfo(err);
  return !!info && typeof info.code === 'string' && hasOwn(GUARD_ERROR_NAMES, info.code);
}

function makeGuardError(code, message) {
  return hostError(GUARD_ERROR_NAMES[code] || 'Error', code + ': ' + message, { code });
}

/**
 * @param {object} [opts]
 * @param {object} [opts.limits]   maxIterations, maxSyncSliceMs, timeoutMs, yieldEveryMs
 * @param {() => number} [opts.now]                 defaults to Date.now
 * @param {(fn: Function, ms: number) => any} [opts.schedule]  a private setTimeout reference
 * @param {(handle: any) => void} [opts.cancel]     a private clearTimeout reference
 */
export function createGuard(opts = {}) {
  const limits = { ...DEFAULT_GUARD_LIMITS, ...(opts.limits || {}) };
  const now = opts.now || Date.now;
  const schedule = opts.schedule || (typeof setTimeout === 'function' ? setTimeout : null);
  const cancel = opts.cancel || (typeof clearTimeout === 'function' ? clearTimeout : null);

  const startedAt = now();
  const deadline = startedAt + limits.timeoutMs;
  let sliceStart = startedAt;
  let ticked = false;
  let iterations = 0;
  let tripped = null; // { code, message }
  let ended = false;
  let endReason = null;
  let settleRace = null;

  const arm = () => {
    ticked = false;
    if (schedule) {
      schedule(() => {
        ticked = true;
      }, 0);
    }
  };
  arm();

  const trip = (code, message) => {
    if (!tripped) tripped = { code, message };
    if (settleRace) settleRace(makeGuardError(tripped.code, tripped.message));
    throw makeGuardError(tripped.code, tripped.message);
  };

  const throwIfDead = () => {
    if (tripped) throw makeGuardError(tripped.code, tripped.message);
    if (ended) throw makeGuardError('PW_RUN_ENDED', endReason || 'the script run has already ended');
  };

  const checkTime = (t) => {
    if (t > deadline) trip('PW_TIMEOUT', 'script exceeded ' + limits.timeoutMs + ' ms');
    if (t - sliceStart > limits.maxSyncSliceMs) {
      trip('PW_SYNC_SLICE_EXCEEDED', 'script ran ' + (t - sliceStart) + ' ms without yielding (limit ' + limits.maxSyncSliceMs + ' ms)');
    }
  };

  function check() {
    if (tripped || ended) throwIfDead();
    if (ticked) {
      sliceStart = now();
      arm();
    }
    iterations += 1;
    if (iterations > limits.maxIterations) {
      trip('PW_BUDGET_EXCEEDED', 'more than ' + limits.maxIterations + ' loop iterations/function calls');
    }
    if ((iterations & CHECK_EVERY_MASK) === 0) checkTime(now());
  }

  // Same as check() but always reads the clock and does not count an
  // iteration. For host-API boundaries (the guarded penpot proxy calls it per
  // operation) so that slow iterations cannot overshoot the slice by 1024x.
  function checkNow() {
    if (tripped || ended) throwIfDead();
    const t = now();
    if (ticked) {
      sliceStart = t;
      arm();
    }
    checkTime(t);
  }

  // Opt-in await hook: `await __pwAwait(await X)`. Returns the value, or a
  // promise that resolves to it after one macrotask once `yieldEveryMs` of
  // synchronous time has accumulated (lets Penpot repaint and deliver aborts).
  function awaitHook(value) {
    if (tripped || ended) throwIfDead();
    const t = now();
    if (ticked) {
      sliceStart = t;
      arm();
    }
    checkTime(t);
    if (schedule && t - sliceStart >= limits.yieldEveryMs) {
      return new Promise((resolve, reject) => {
        schedule(() => {
          try {
            throwIfDead();
            sliceStart = now();
            resolve(value);
          } catch (err) {
            reject(err);
          }
        }, 0);
      });
    }
    return value;
  }

  function end(reason) {
    if (!ended) {
      ended = true;
      endReason = reason || null;
    }
  }

  function abort(reason) {
    if (!tripped) tripped = { code: 'PW_ABORTED', message: reason || 'the run was aborted' };
    end(reason);
    if (settleRace) settleRace(makeGuardError(tripped.code, tripped.message));
  }

  /**
   * Race the script promise against the deadline and abort. Ends the guard
   * when settled, whatever the outcome.
   */
  function race(promise) {
    let timer = null;
    const stop = new Promise((resolve, reject) => {
      settleRace = (err) => reject(err);
      if (tripped) {
        reject(makeGuardError(tripped.code, tripped.message));
        return;
      }
      if (schedule) {
        const remaining = Math.max(0, deadline - now());
        timer = schedule(() => {
          if (!tripped) tripped = { code: 'PW_TIMEOUT', message: 'script exceeded ' + limits.timeoutMs + ' ms' };
          reject(makeGuardError(tripped.code, tripped.message));
        }, remaining);
      }
    });
    const cleanup = () => {
      settleRace = null;
      if (timer !== null && cancel) cancel(timer);
      end();
    };
    // A script that trips the guard, catches the error and then returns (or
    // throws something else) still fails with the guard error: the trip wins.
    return Promise.race([Promise.resolve(promise), stop]).then(
      (value) => {
        cleanup();
        if (tripped) throw makeGuardError(tripped.code, tripped.message);
        return value;
      },
      (err) => {
        cleanup();
        if (tripped && !isGuardError(err)) throw makeGuardError(tripped.code, tripped.message);
        throw err;
      },
    );
  }

  function state() {
    return {
      iterations,
      tripped: tripped ? tripped.code : null,
      ended,
      elapsedMs: now() - startedAt,
    };
  }

  return Object.freeze({ check, checkNow, awaitHook, end, abort, race, state, limits: Object.freeze({ ...limits }) });
}
