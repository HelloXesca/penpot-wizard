// `utils` helpers for scripts (SRS-3 FR-2.5, FR-4.7, plan v2 section 4.6).
//
// Dependency-free: bundled into plugin.js (SES compartment). No SES-rejected
// token classes (direct-eval call, dynamic-import call, HTML comment
// open/close) anywhere in this file, not even in comments.
//
// PUBLIC API
//   PURE_UTILS  host-free helpers (also the reference for the QuickJS prelude):
//     range(end) | range(start, end, step = 1)   -> number[]   (max MAX_UTIL_ITEMS)
//     chunk(array, size)                         -> array[]
//     clamp(value, min, max), lerp(a, b, t)
//     hexToRgb('#rgb' | '#rrggbb')               -> { r, g, b }  (TypeError if invalid)
//     rgbToHex(r, g, b) | rgbToHex({ r, g, b })  -> '#rrggbb'
//     lighten(hex, amount 0..1), darken(hex, amount 0..1) -> '#rrggbb'
//     grid({ count?, columns, rows?, cellWidth, cellHeight, gap?, gapX?, gapY?, x?, y? })
//       -> [{ index, row, col, x, y, width, height }]
//   createScriptUtils({ maxSleepMs, schedule, cancel, isLive, tick }) -> { utils, dispose }
//     utils = frozen { ...PURE_UTILS, sleep(ms), yield() }
//     schedule/cancel  PRIVATE setTimeout/clearTimeout references (the realm
//                      globals are deleted by hardenRealm)
//     isLive()         run token: false once the run ended
//     tick()           optional guard.check, called every 1024 generated items
//     dispose()        cancels pending sleeps. Their promises then stay pending
//                      forever, so a leftover continuation never resumes (and no
//                      unhandled rejection is produced).
//   sleep(ms): ms is clamped to [0, maxSleepMs]; throws (rejects) when called
//   after the run ended, so no timer is registered after the end. A timer that
//   fires after the end never resolves its promise.

import { hostError } from './hostErrors';

export const MAX_UTIL_ITEMS = 100000;

function utilError(fn, message) {
  return new TypeError('utils.' + fn + ': ' + message);
}

const num = (fn, name, v) => {
  if (typeof v !== 'number' || Number.isNaN(v)) throw utilError(fn, name + ' must be a number');
  return v;
};

function makePure(tick) {
  const step = (i) => {
    if (tick && (i & 1023) === 1023) tick();
  };

  function range(a, b, s) {
    let start = 0;
    let end = a;
    if (b !== undefined) {
      start = a;
      end = b;
    }
    const inc = s === undefined ? 1 : s;
    num('range', 'start', start);
    num('range', 'end', end);
    num('range', 'step', inc);
    if (inc === 0 || !Number.isFinite(inc)) throw utilError('range', 'step must be a finite non-zero number');
    const count = Math.max(0, Math.ceil((end - start) / inc));
    if (!Number.isFinite(count) || count > MAX_UTIL_ITEMS) throw utilError('range', 'at most ' + MAX_UTIL_ITEMS + ' items');
    const out = new Array(count);
    for (let i = 0; i < count; i += 1) {
      step(i);
      out[i] = start + i * inc;
    }
    return out;
  }

  function chunk(array, size) {
    if (!Array.isArray(array)) throw utilError('chunk', 'first argument must be an array');
    const n = Math.floor(num('chunk', 'size', size));
    if (n < 1) throw utilError('chunk', 'size must be >= 1');
    const out = [];
    for (let i = 0; i < array.length; i += n) {
      step(i);
      out.push(array.slice(i, i + n));
    }
    return out;
  }

  const clamp = (value, min, max) => Math.min(Math.max(num('clamp', 'value', value), num('clamp', 'min', min)), num('clamp', 'max', max));
  const lerp = (a, b, t) => num('lerp', 'a', a) + (num('lerp', 'b', b) - a) * num('lerp', 't', t);

  function hexToRgb(hex) {
    if (typeof hex !== 'string') throw utilError('hexToRgb', 'expected a hex colour string');
    let h = hex.trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{3}$/.test(h)) h = h.split('').map((c) => c + c).join('');
    if (!/^[0-9a-fA-F]{6}$/.test(h)) throw utilError('hexToRgb', 'invalid hex colour "' + hex + '"');
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }

  function rgbToHex(r, g, b) {
    if (r !== null && typeof r === 'object') {
      ({ r, g, b } = r);
    }
    const part = (name, v) => {
      const n = Math.round(Math.min(255, Math.max(0, num('rgbToHex', name, v))));
      return n.toString(16).padStart(2, '0');
    };
    return '#' + part('r', r) + part('g', g) + part('b', b);
  }

  const mix = (fn, hex, target, amount) => {
    const t = Math.min(1, Math.max(0, num(fn, 'amount', amount)));
    const c = hexToRgb(hex);
    return rgbToHex(c.r + (target - c.r) * t, c.g + (target - c.g) * t, c.b + (target - c.b) * t);
  };
  const lighten = (hex, amount) => mix('lighten', hex, 255, amount);
  const darken = (hex, amount) => mix('darken', hex, 0, amount);

  function grid(opts = {}) {
    const columns = Math.floor(num('grid', 'columns', opts.columns));
    if (columns < 1) throw utilError('grid', 'columns must be >= 1');
    const cellWidth = num('grid', 'cellWidth', opts.cellWidth);
    const cellHeight = num('grid', 'cellHeight', opts.cellHeight);
    const gap = opts.gap === undefined ? 0 : num('grid', 'gap', opts.gap);
    const gapX = opts.gapX === undefined ? gap : num('grid', 'gapX', opts.gapX);
    const gapY = opts.gapY === undefined ? gap : num('grid', 'gapY', opts.gapY);
    const x0 = opts.x === undefined ? 0 : num('grid', 'x', opts.x);
    const y0 = opts.y === undefined ? 0 : num('grid', 'y', opts.y);
    let count;
    if (opts.count !== undefined) count = Math.floor(num('grid', 'count', opts.count));
    else if (opts.rows !== undefined) count = Math.floor(num('grid', 'rows', opts.rows)) * columns;
    else throw utilError('grid', 'give count or rows');
    if (count < 0 || count > MAX_UTIL_ITEMS) throw utilError('grid', 'count must be between 0 and ' + MAX_UTIL_ITEMS);
    const out = [];
    for (let index = 0; index < count; index += 1) {
      step(index);
      const row = Math.floor(index / columns);
      const col = index % columns;
      out.push({ index, row, col, x: x0 + col * (cellWidth + gapX), y: y0 + row * (cellHeight + gapY), width: cellWidth, height: cellHeight });
    }
    return out;
  }

  return { range, chunk, clamp, lerp, hexToRgb, rgbToHex, lighten, darken, grid };
}

export const PURE_UTILS = Object.freeze(makePure(null));

function runEndedError() {
  return hostError('Aborted', 'PW_RUN_ENDED: the script run has already ended', { code: 'PW_RUN_ENDED' });
}

const noop = () => {};

// A rejected promise handed to the script, already marked handled: an unawaited
// utils.sleep() after the run ended must not become an unhandled rejection of the host.
function rejectHandled(err) {
  const p = Promise.reject(err);
  p.catch(noop);
  return p;
}

export function createScriptUtils({ maxSleepMs = 5000, schedule, cancel, isLive = () => true, tick } = {}) {
  if (typeof schedule !== 'function') throw new TypeError('createScriptUtils: schedule (private setTimeout) is required');
  const pending = new Set();
  let disposed = false;

  const wait = (ms) => {
    if (disposed || !isLive()) return rejectHandled(runEndedError());
    const d = Math.min(maxSleepMs, Math.max(0, Number(ms) || 0));
    return new Promise((resolve) => {
      const entry = { handle: null };
      entry.handle = schedule(() => {
        pending.delete(entry);
        // A timer that fires after the run never resumes the continuation.
        if (!disposed && isLive()) resolve();
      }, d);
      pending.add(entry);
    });
  };

  const utils = Object.freeze({
    ...makePure(tick),
    sleep: (ms) => wait(ms),
    yield: () => wait(0),
  });

  function dispose() {
    disposed = true;
    for (const entry of pending) {
      try {
        if (cancel) cancel(entry.handle);
      } catch {
        // ignore
      }
    }
    pending.clear();
  }

  return { utils, dispose, pendingCount: () => pending.size };
}
