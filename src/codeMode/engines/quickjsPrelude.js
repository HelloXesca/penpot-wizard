// Source of the prelude evaluated inside every QuickJS context before the script
// (SRS-3 FR-2.1, FR-2.5, FR-4.1, FR-4.3; plan v2 sections 3.2, 4.6, WP-2.1).
//
// UI-ONLY (engine A). The prelude is a JS source STRING: it runs inside the VM, never in
// the UI realm. It reads two natives the engine installs on the VM global and deletes them:
//   __host(fn, argsJson)    -> QuickJS promise of the JSON text of the tool payload ('' = undefined),
//                              rejected with the JSON text of { name, message, fn?, toolId?, issues?, code? }.
//                              fn '#sleep' is the host-side bounded timer behind utils.sleep / yield.
//   __console(level, text)  sync log sink.
// It defines frozen, non-writable globals:
//   api      { [fnName](args) -> Promise<payload> }, rejects with an ApiError-like Error whose
//            `stack` is the CALL SITE (so the engine maps an uncaught api error to the model line)
//   console  log / info / warn / error / debug
//   utils    range, chunk, clamp, lerp, hexToRgb, rgbToHex, lighten, darken, grid (same behaviour as
//            PURE_UTILS in src/plugin/script/scriptUtils.js), sleep(ms), yield()
//   penpot   getter that throws PermissionError: raw penpot is not available in the quickjs engine
// The prelude expression EVALUATES TO a classifier function `classify(err) -> string`: the JSON
// text the host sent for an error the prelude created (host rejections, the penpot getter), or ''
// for anything else. The engine keeps that function's handle and classifies a rejected run by
// IDENTITY (a VM-private WeakMap filled before the script runs; its methods are captured as bound
// functions so a script that replaces WeakMap.prototype or Function.prototype.call cannot change
// the lookup). A script that sets e.name = 'Aborted' therefore stays a ScriptError (SPOOF finding).
//
// PUBLIC API
//   PRELUDE_FILENAME, SCRIPT_FILENAME     file names used in QuickJS stacks
//   SLEEP_FN                              reserved __host name for utils.sleep
//   PENPOT_UNAVAILABLE_MESSAGE
//   buildPreludeSource(fnNames: string[], { dropEmpty? }) -> string   (a single expression statement whose value is classify)

export const PRELUDE_FILENAME = 'prelude.js';
export const SCRIPT_FILENAME = 'script.js';
export const SLEEP_FN = '#sleep';
export const PENPOT_UNAVAILABLE_MESSAGE = 'raw penpot is not available in the quickjs engine; use api.*';
export const MAX_UTIL_ITEMS = 100000;

const PRELUDE_BODY = String.raw`
'use strict';
var g = globalThis;
var host = g.__host;
var hostLog = g.__console;
delete g.__host;
delete g.__console;
var stringify = JSON.stringify;
var parse = JSON.parse;
var then = Promise.prototype.then;
var reject = Promise.reject.bind(Promise);
var freeze = Object.freeze;
var define = Object.defineProperty;
var isArray = Array.isArray;
var ErrorCtor = Error;
var TypeErrorCtor = TypeError;
var MAX_ITEMS = ${MAX_UTIL_ITEMS};
var hostErrors = new WeakMap();
var wmGet = Function.prototype.call.bind(WeakMap.prototype.get);
var wmSet = Function.prototype.call.bind(WeakMap.prototype.set);
var PERMISSION_INFO = '{"name":"PermissionError"}';
function markHost(err, text) {
  wmSet(hostErrors, err, text);
  return err;
}

function safeString(v) {
  try { return String(v); } catch (e) { return '[unprintable]'; }
}

function fmt(v) {
  if (typeof v === 'string') return v;
  try {
    if (v instanceof ErrorCtor) return v.name + ': ' + v.message;
  } catch (e) { /* fall through */ }
  try {
    var t = stringify(v);
    return t === undefined ? safeString(v) : t;
  } catch (e) {
    return safeString(v);
  }
}

var consoleObj = {};
['log', 'info', 'warn', 'error', 'debug'].forEach(function (level) {
  consoleObj[level] = function () {
    var parts = [];
    for (var i = 0; i < arguments.length; i += 1) parts.push(fmt(arguments[i]));
    hostLog(level, parts.join(' '));
  };
});
freeze(consoleObj);

function toError(text, site) {
  var info;
  try { info = parse(text); } catch (e) { info = { name: 'Error', message: safeString(text) }; }
  if (!info || typeof info !== 'object') info = { name: 'Error', message: safeString(info) };
  var err = new ErrorCtor(typeof info.message === 'string' ? info.message : '');
  err.name = typeof info.name === 'string' ? info.name : 'Error';
  if (info.fn !== undefined) err.fn = info.fn;
  if (info.toolId !== undefined) err.toolId = info.toolId;
  if (info.issues !== undefined) err.issues = info.issues;
  if (info.payload !== undefined) err.payload = info.payload;
  if (info.code !== undefined) err.code = info.code;
  if (typeof site === 'string') err.stack = site;
  return markHost(err, typeof text === 'string' ? text : '{"name":"Error"}');
}

function hostCall(name, json, site) {
  var p = host(name, json);
  return then.call(p,
    function (text) { return text === '' ? undefined : parse(text); },
    function (text) { throw toError(text, site); });
}

// SRS-34 FR-6.1: JSON writes NaN and Infinity as null, and where empty fields are left out of a
// modify call they would go unnoticed: there the call is refused, naming the field
function finite(key, v) {
  if (typeof v === 'number' && v - v !== 0) throw new TypeErrorCtor('"' + key + '" is ' + v);
  return v;
}

// SRS-10 FR-1.11: JSON leaves an undefined key out, so an unset asset id is refused while it can be
// seen. A walk of its own: a replacer for stringify would run for every value of every call.
function assetIds(v, depth) {
  if (v === null || typeof v !== 'object' || depth > 6) return;
  for (var key in v) {
    var x = v[key];
    if (x === undefined && (key === 'libraryColorId' || key === 'typographyId')) {
      throw new TypeErrorCtor(key + ' is given and undefined; give the id or leave the key out');
    }
    assetIds(x, depth + 1);
  }
}

var api = {};
fnNames.forEach(function (name) {
  var fn = function (args) {
    var site = new ErrorCtor().stack;
    var json = '';
    if (args !== undefined) {
      try {
        assetIds(args, 0);
      } catch (e) {
        return reject(new TypeErrorCtor('api.' + name + ': invalid arguments (' + (e && e.message) + ')'));
      }
      try {
        json = stringify(args, emptyFields && args && args.propertiesToModify ? finite : undefined);
      } catch (e) {
        return reject(new TypeErrorCtor('api.' + name + ': arguments must be JSON-serialisable (' + (e && e.message) + ')'));
      }
      if (json === undefined) json = '';
    }
    return hostCall(name, json, site);
  };
  define(fn, 'name', { value: name });
  api[name] = fn;
});
freeze(api);

function utilError(fn, message) {
  return new TypeErrorCtor('utils.' + fn + ': ' + message);
}
function num(fn, name, v) {
  if (typeof v !== 'number' || v !== v) throw utilError(fn, name + ' must be a number');
  return v;
}
function range(a, b, s) {
  var start = 0;
  var end = a;
  if (b !== undefined) { start = a; end = b; }
  var inc = s === undefined ? 1 : s;
  num('range', 'start', start);
  num('range', 'end', end);
  num('range', 'step', inc);
  if (inc === 0 || !isFinite(inc)) throw utilError('range', 'step must be a finite non-zero number');
  var count = Math.max(0, Math.ceil((end - start) / inc));
  if (!isFinite(count) || count > MAX_ITEMS) throw utilError('range', 'at most ' + MAX_ITEMS + ' items');
  var out = new Array(count);
  for (var i = 0; i < count; i += 1) out[i] = start + i * inc;
  return out;
}
function chunk(array, size) {
  if (!isArray(array)) throw utilError('chunk', 'first argument must be an array');
  var n = Math.floor(num('chunk', 'size', size));
  if (n < 1) throw utilError('chunk', 'size must be >= 1');
  var out = [];
  for (var i = 0; i < array.length; i += n) out.push(array.slice(i, i + n));
  return out;
}
function clamp(value, min, max) {
  return Math.min(Math.max(num('clamp', 'value', value), num('clamp', 'min', min)), num('clamp', 'max', max));
}
function lerp(a, b, t) {
  return num('lerp', 'a', a) + (num('lerp', 'b', b) - a) * num('lerp', 't', t);
}
function hexToRgb(hex) {
  if (typeof hex !== 'string') throw utilError('hexToRgb', 'expected a hex colour string');
  var h = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(h)) h = h.split('').map(function (c) { return c + c; }).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) throw utilError('hexToRgb', 'invalid hex colour "' + hex + '"');
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
}
function rgbToHex(r, gg, b) {
  if (r !== null && typeof r === 'object') { gg = r.g; b = r.b; r = r.r; }
  function part(name, v) {
    var n = Math.round(Math.min(255, Math.max(0, num('rgbToHex', name, v))));
    return n.toString(16).padStart(2, '0');
  }
  return '#' + part('r', r) + part('g', gg) + part('b', b);
}
function mix(fn, hex, target, amount) {
  var t = Math.min(1, Math.max(0, num(fn, 'amount', amount)));
  var c = hexToRgb(hex);
  return rgbToHex(c.r + (target - c.r) * t, c.g + (target - c.g) * t, c.b + (target - c.b) * t);
}
function lighten(hex, amount) { return mix('lighten', hex, 255, amount); }
function darken(hex, amount) { return mix('darken', hex, 0, amount); }
function grid(opts) {
  if (opts === undefined) opts = {};
  var columns = Math.floor(num('grid', 'columns', opts.columns));
  if (columns < 1) throw utilError('grid', 'columns must be >= 1');
  var cellWidth = num('grid', 'cellWidth', opts.cellWidth);
  var cellHeight = num('grid', 'cellHeight', opts.cellHeight);
  var gap = opts.gap === undefined ? 0 : num('grid', 'gap', opts.gap);
  var gapX = opts.gapX === undefined ? gap : num('grid', 'gapX', opts.gapX);
  var gapY = opts.gapY === undefined ? gap : num('grid', 'gapY', opts.gapY);
  var x0 = opts.x === undefined ? 0 : num('grid', 'x', opts.x);
  var y0 = opts.y === undefined ? 0 : num('grid', 'y', opts.y);
  var count;
  if (opts.count !== undefined) count = Math.floor(num('grid', 'count', opts.count));
  else if (opts.rows !== undefined) count = Math.floor(num('grid', 'rows', opts.rows)) * columns;
  else throw utilError('grid', 'give count or rows');
  if (count < 0 || count > MAX_ITEMS) throw utilError('grid', 'count must be between 0 and ' + MAX_ITEMS);
  var out = [];
  for (var index = 0; index < count; index += 1) {
    var row = Math.floor(index / columns);
    var col = index % columns;
    out.push({ index: index, row: row, col: col, x: x0 + col * (cellWidth + gapX), y: y0 + row * (cellHeight + gapY), width: cellWidth, height: cellHeight });
  }
  return out;
}
function sleep(ms) {
  var site = new ErrorCtor().stack;
  var v = Number(ms);
  return then.call(hostCall('${SLEEP_FN}', stringify(v === v ? v : 0), site), function () { return undefined; });
}
var utils = freeze({
  range: range, chunk: chunk, clamp: clamp, lerp: lerp, hexToRgb: hexToRgb, rgbToHex: rgbToHex,
  lighten: lighten, darken: darken, grid: grid, sleep: sleep,
  yield: function () { return sleep(0); },
});

define(g, 'api', { value: api, writable: false, enumerable: false, configurable: false });
define(g, 'utils', { value: utils, writable: false, enumerable: false, configurable: false });
define(g, 'console', { value: consoleObj, writable: false, enumerable: false, configurable: false });
define(g, 'penpot', {
  get: function () {
    var err = new ErrorCtor(${JSON.stringify(PENPOT_UNAVAILABLE_MESSAGE)});
    err.name = 'PermissionError';
    throw markHost(err, PERMISSION_INFO);
  },
  enumerable: false,
  configurable: false,
});

return function classify(e) {
  if (e === null || (typeof e !== 'object' && typeof e !== 'function')) return '';
  var t = wmGet(hostErrors, e);
  return typeof t === 'string' ? t : '';
};
`;

/** Prelude source for one run; `fnNames` are the api function names (identifiers). */
export function buildPreludeSource(fnNames, { dropEmpty } = {}) {
  const names = Array.isArray(fnNames) ? fnNames.filter((n) => typeof n === 'string') : [];
  return `(function (fnNames, emptyFields) {${PRELUDE_BODY}})(${JSON.stringify(names)}, ${dropEmpty === true});\n`;
}
