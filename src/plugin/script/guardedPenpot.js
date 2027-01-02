// Guarded `penpot` for engine B scripts (SRS-3 FR-4.2, FR-4.13, FR-4.14,
// FR-5.3, C-5; plan v2 section 3.1; Quint model specs/quint/srs3_hardening.qnt
// guards G_DENY, G_REVOKE, G_STICKY, G_LATE).
//
// Dependency-free on purpose: bundled into plugin.js, which runs inside
// Penpot's SES compartment. It must never contain the token classes SES
// rejects (direct-eval call, dynamic-import call, HTML comment open/close),
// not even in comments or strings.
//
// PUBLIC API
//   createGuardedPenpot(realPenpot, { guard, ledger, limits, denied, runToken }) -> Proxy
//     guard     createGuard() result; guard.checkNow() runs on every access.
//     ledger    createLedger() result (shared with the api facade).
//     limits    { maxOps = 500, maxCreatedShapes = 300 }.
//     denied    { penpot: string[], nested: string[] } (DEFAULT_DENIED).
//     runToken  optional: a function returning false, or an object whose
//               `active` is false, once the run is no longer current.
//     onWrite   optional (SRS-15 FR-21.2): called BEFORE every property set and every method
//               call that is not a read (get*, find*, is*, has*, to*, component*, generate*,
//               waitFor*, center, shapesColors, export, anything under penpot.utils), with { owner, key, args, path }. `owner` is the REAL shape
//               the write belongs to (or null: root, library, tokens, page), `args` the real
//               arguments (null for a set), `path` the path of the object written to. It
//               tells the turn tracker which shapes a raw script touches. A throwing hook is
//               ignored: tracking can never break a script.
//   revokeGuardedPenpot(proxy) -> boolean   kill the proxy and every wrapper
//                                           derived from it (G_REVOKE).
//   unwrapGuarded(value) -> the real object behind a wrapper (host code only).
//   createLedger() -> { add, has, ids, ops, opsSucceeded, createdCount, pendingCreates,
//                       beginOp, countOp, rollbackIds, rollback }
//     beginOp({ creates }) RESERVES one op at CALL time (ops += 1, and one pending create
//     when `creates`) and returns done(ok) to call when the op settles. Caps are checked
//     against `ops` and `createdCount + pendingCreates`, so un-awaited (fire-and-forget)
//     calls are capped when they start, not when they settle. countOp(ok) = beginOp()(ok).
//   DEFAULT_DENIED, DEFAULT_PENPOT_LIMITS, CREATE_METHODS, isPermissionError
//
// SEMANTICS
// - Each wrapper is a Proxy over an EMPTY target that forwards to the real
//   object. Penpot freezes the objects it returns (S24), and Proxy invariants
//   would forbid returning wrappers for frozen data properties; an empty
//   target avoids that.
// - Wrapping is recursive on read: objects returned by penpot (currentPage,
//   shapes, fills, library, ...) are wrapped again, arrays are copied into
//   fresh plain arrays of wrappers, promises resolve to wrappers. So the deny
//   list, the liveness check and the create ledger also apply to nested
//   members such as `shape.clone()` or `component.instance()`.
// - Wrappers are fresh objects on every read (like Penpot itself, S20):
//   `board.children[0] === r` is false; compare `.id`.
// - Arguments passed back into penpot are unwrapped (wrappers to real
//   objects, inside arrays and plain objects too); script callbacks passed to
//   penpot are wrapped so that they do nothing once the run is over.
// - Every get/set/has/ownKeys/call first runs the liveness check: the proxy
//   was not revoked, the run token is current, and guard.checkNow() (which
//   throws the sticky trip error, or PW_RUN_ENDED once the guard ended). A
//   late callback holding a wrapper therefore cannot read or create anything.
// - Denied members throw PermissionError (code PW_PERMISSION_DENIED) naming
//   the member, on read and on write. `has` reports them absent and `ownKeys`
//   hides them (choice: a script enumerating penpot sees only what it may
//   use; reading the name still gives the clear error, not undefined).
// - Inert keys never throw, even after the run: `then` is always undefined
//   (so `await wrapper` works and a wrapper is never thenable), every Symbol
//   key reads undefined, and `toJSON` gives `{ id, type, name }` for objects
//   with a string id (undefined once the run is over).
// - Create methods (CREATE_METHODS) reserve one op BEFORE the call (ledger.beginOp)
//   and record the returned shape ID(s) in the ledger. Before the call: LimitExceeded
//   when `ledger.ops >= maxOps` or `ledger.createdCount + ledger.pendingCreates >=
//   maxCreatedShapes`. Promises handed to the script are marked handled (a
//   fire-and-forget rejection is not an unhandled rejection of the host).
//   Other method calls and property reads are not ops (plan 4.2: maxOps counts
//   facade calls and intercepted creates).
//
// KNOWN GAPS (document, do not rely on)
// - Shapes created indirectly by Penpot (e.g. a component swap, boolean
//   operands, `flatten` on many shapes) are recorded only if returned by the
//   intercepted call. A before/after findShapes diff is the runner's job.
// - Array-returning creators (`flatten`) are checked against the cap before
//   the call only, so one call may overshoot maxCreatedShapes.
// - Library writes, `penpot.fonts` and flows are allowed. `page.remove()` is denied (PYA
//   VULN-004): deleting a page waits for the user's approval in the chat (delete-page).
// - `addInteraction` (including open-url actions) and `library.connectLibrary` are allowed on
//   purpose (PYA VULN-020, reviewed 2026-12-19): scripts get both through api.*
//   (add-open-url-interaction, connect-library) for link buttons and design systems, and
//   connectLibrary only reaches libraries shared in the user's own teams. Denying the raw
//   members would not remove the capability. The tools that need the user's approval
//   (assets/tools/approvalTools.js) are kept out of api.* instead.
// - `group`'s ID is recorded; rolling it back deletes its children too, which
//   may be pre-existing shapes (runner must decide; see WP-1.6).
// - Plain data objects (fills, strokes) are wrapped too, so they cannot be
//   identity-compared and `Object.isFrozen` reports false on the wrapper.

import { hostError, hostErrorInfo } from './hostErrors';
import { holds, kindOf, refusal, isOwn, rawCall, unmaking, usersIn } from './protected';

export const PERMISSION_ERROR_CODE = 'PW_PERMISSION_DENIED';
export const LIMIT_ERROR_CODE = 'PW_LIMIT_EXCEEDED';
export const RUN_ENDED_CODE = 'PW_RUN_ENDED';

export const DEFAULT_PENPOT_LIMITS = Object.freeze({ maxOps: 500, maxCreatedShapes: 300 });

// FR-4.13 deny list. `penpot` applies to the root object only, `nested` to
// every wrapped object reachable from it (including the root).
export const DEFAULT_DENIED = Object.freeze({
  penpot: Object.freeze([
    'closePlugin', 'on', 'off', 'addListener', 'removeListener', 'ui', 'localStorage',
    'management', 'penpotMgmt', 'uploadMediaUrl', 'uploadMediaData', 'createShapeFromSvgWithImages',
    'openViewer', 'openPage', 'createPage', 'history', 'flags', 'currentUser', 'activeUsers',
  ]),
  nested: Object.freeze([
    // currentFile: export, saveVersion, findVersions (FR-4.13); shape.export (candidate)
    'export', 'saveVersion', 'findVersions',
    // comment APIs (candidate by product scope; they also expose users)
    'addCommentThread', 'removeCommentThread', 'findCommentThreads',
    // network / listeners anywhere they might reappear
    'uploadMediaUrl', 'uploadMediaData', 'createShapeFromSvgWithImages',
    'on', 'off', 'addListener', 'removeListener', 'closePlugin',
    // SRS-8 FR-8.7: plugin data holds skills shared in the file; agent scripts may not read or
    // write it (a hijacked agent could otherwise plant skills for every collaborator).
    'getPluginData', 'setPluginData', 'getPluginDataKeys',
    'getSharedPluginData', 'setSharedPluginData', 'getSharedPluginDataKeys',
  ]),
});

// Methods that only read (SRS-15 FR-21.2): they are not reported to onWrite.
const READ_RE = /^(get|find|is|has|to|component|generate|waitFor|center$|shapesColors$|export$)/;

// Methods whose result is one or more new shapes.
export const CREATE_METHODS = Object.freeze([
  'createRectangle', 'createEllipse', 'createPath', 'createBoard', 'createText',
  'createShapeFromSvg', 'createBoolean', 'group', 'flatten', 'clone', 'instance',
]);

// A Penpot page: it has a root shape and findShapes, and no shape type (shapes have one).
function looksLikePage(real) {
  try {
    return !!real && typeof real === 'object' && typeof real.findShapes === 'function'
      && 'root' in real && typeof real.type !== 'string';
  } catch {
    return false;
  }
}

function makeError(name, code, message) {
  return hostError(name, code + ': ' + message, { code });
}

/** True only for permission errors created by a guarded penpot (identity, not `code`). */
export function isPermissionError(err) {
  const info = hostErrorInfo(err);
  return !!info && info.code === PERMISSION_ERROR_CODE;
}

/** Created-ID ledger and op counter shared by the guarded penpot and the api facade (C-5). */
export function createLedger() {
  const list = [];
  const seen = new Set();
  const inner = new Set(); // SRS-3 FR-5.4: made too, never deleted by itself
  const held = new Set(); // made out of layers the script did not create: never deleted
  let ops = 0;
  let opsSucceeded = 0;
  let openedPage = null; // SRS-37 FR-7.1: the page left open, the one open before the first, and all that were opened
  let pendingCreates = 0;
  const ledger = {
    add(id) {
      if (typeof id !== 'string' || seen.has(id)) return false;
      seen.add(id);
      list.push(id);
      return true;
    },
    has: (id) => seen.has(id),
    inside(ids) {
      for (const id of ids) inner.add(id);
    },
    inner: () => [...inner].filter((id) => !seen.has(id)),
    hold: (id) => held.add(id),
    held,
    wrappers: new Set(), // what tools made outside the ledger, named when a rollback leaves it
    placed: new Set(), // copies that place-component made (SRS-34 FR-8.13)
    own: () => new Set([...list, ...inner].filter((id) => !held.has(id))),
    ids: () => list.slice(),
    get ops() {
      return ops;
    },
    get opsSucceeded() {
      return opsSucceeded;
    },
    get createdCount() {
      return list.length;
    },
    get openedPage() {
      return openedPage;
    },
    noteOpened(page) {
      openedPage = { id: page.id, from: openedPage?.from ?? page.from, ids: [...(openedPage?.ids ?? []), page.id] };
    },
    get pendingCreates() {
      return pendingCreates;
    },
    /** Reserve one op now (call time); returns done(ok), idempotent, for when it settles. */
    beginOp({ creates = false } = {}) {
      ops += 1;
      if (creates) pendingCreates += 1;
      let settled = false;
      return (ok) => {
        if (settled) return;
        settled = true;
        if (creates) pendingCreates -= 1;
        if (ok) opsSucceeded += 1;
      };
    },
    countOp(ok) {
      ledger.beginOp()(ok);
    },
    // FR-5.3: deletion order (newest first).
    rollbackIds: () => list.slice().reverse(),
    /**
     * Delete every ledger ID, newest first, with `removeById(id)`. A deletion
     * that throws or returns false is a failure. Returns
     * { attempted, deleted: string[], rollbackFailures: string[] }; the
     * shapes that remain are exactly `rollbackFailures` (rollbackSound).
     */
    rollback(removeById) {
      const deleted = [];
      const rollbackFailures = [];
      for (const id of ledger.rollbackIds()) {
        let ok = false;
        try {
          ok = removeById(id) !== false;
        } catch {
          ok = false;
        }
        (ok ? deleted : rollbackFailures).push(id);
      }
      return { attempted: deleted.length + rollbackFailures.length, deleted, rollbackFailures };
    },
  };
  return Object.freeze(ledger);
}

// proxy -> real object, for unwrapping arguments; proxy -> shared state, for revocation.
const REAL = new WeakMap();
const STATE = new WeakMap();

export function unwrapGuarded(value) {
  return REAL.has(value) ? REAL.get(value) : value;
}

export function revokeGuardedPenpot(proxy) {
  const st = STATE.get(proxy);
  if (!st) return false;
  st.revoked = true;
  return true;
}

const noop = () => {};
// Mark a promise handed to the script as handled (its rejection stays visible to a
// script that awaits it; an un-awaited one is no unhandled rejection of the host).
const handled = (p) => {
  p.then(undefined, noop);
  return p;
};

const isThenable = (v) => v !== null && (typeof v === 'object' || typeof v === 'function') && typeof v.then === 'function';
const isPlainObject = (v) => {
  if (v === null || typeof v !== 'object') return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};

export function createGuardedPenpot(realPenpot, opts = {}) {
  const { guard, ledger, runToken } = opts;
  // from the runner, to keep this module free of imports; without them a flatten counts as not the script's
  const { insideOf = () => [], foreignIn = () => false } = opts.helpers || {};
  if (!guard || typeof guard.checkNow !== 'function') throw new TypeError('createGuardedPenpot: guard is required');
  if (!ledger || typeof ledger.add !== 'function') throw new TypeError('createGuardedPenpot: ledger is required');
  const limits = { ...DEFAULT_PENPOT_LIMITS, ...(opts.limits || {}) };
  const denied = opts.denied || DEFAULT_DENIED;
  const deniedRoot = new Set([...(denied.penpot || []), ...(denied.nested || [])]);
  const deniedNested = new Set(denied.nested || []);
  const createSet = new Set(CREATE_METHODS);
  const onWrite = typeof opts.onWrite === 'function' ? opts.onWrite : null;
  const notify = (owner, key, args, path) => {
    if (!onWrite) return;
    try {
      onWrite({ owner, key, args, path });
    } catch {
      // tracking must never break a script
    }
  };

  const st = { revoked: false };

  // SRS-37 FR-10.1: an api.* call sets naturalChildOrdering false until it ends. What the script does on the raw
  // penpot meanwhile (it did not await the call) must still stack as the rest of it does.
  const natural = (run) => {
    const flags = realPenpot.flags;
    if (flags?.naturalChildOrdering !== false) return run();
    flags.naturalChildOrdering = true;
    try {
      return run();
    } finally {
      flags.naturalChildOrdering = false;
    }
  };

  const tokenActive = () => {
    if (!runToken) return true;
    if (typeof runToken === 'function') return runToken() !== false;
    return runToken.active !== false;
  };

  const isDead = () => {
    if (st.revoked || !tokenActive()) return true;
    const s = guard.state();
    return !!(s.ended || s.tripped);
  };

  // Liveness check on every access (G_STICKY, G_LATE, G_REVOKE).
  const assertLive = () => {
    if (st.revoked) throw makeError('Aborted', RUN_ENDED_CODE, 'penpot is not available after the script run ended');
    if (!tokenActive()) throw makeError('Aborted', RUN_ENDED_CODE, 'penpot belongs to a run that is no longer current');
    guard.checkNow();
  };

  const denyError = (path, key) =>
    makeError('PermissionError', PERMISSION_ERROR_CODE, path + '.' + key + ' is not available to scripts (FR-4.13)');

  const limitError = (message) => makeError('LimitExceeded', LIMIT_ERROR_CODE, message);

  function unwrapArg(v, depth) {
    if (REAL.has(v)) return REAL.get(v);
    if (depth > 4) return v;
    if (Array.isArray(v)) return v.map((x) => unwrapArg(x, depth + 1));
    if (typeof v === 'function') {
      // a script callback handed to penpot: dead once the run is over
      return function guardedCallback(...args) {
        assertLive();
        return v.apply(undefined, args.map((a) => wrap(a, 'callback')));
      };
    }
    if (isPlainObject(v)) {
      const out = {};
      for (const k of Object.keys(v)) out[k] = unwrapArg(v[k], depth + 1);
      return out;
    }
    return v;
  }

  function wrap(value, path, ownerOf) {
    if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return value;
    if (REAL.has(value)) return value;
    if (Array.isArray(value)) return value.map((x, i) => wrap(x, path + '[' + i + ']', ownerOf));
    if (isThenable(value)) return handled(Promise.resolve(value).then((v) => wrap(v, path, ownerOf)));
    if (typeof value === 'function') return wrapMethod(value, undefined, path, '', ownerOf);
    return makeProxy(value, path, false, ownerOf);
  }

  // group, boolean and flatten are made of layers that were there before
  function recordCreated(result, key, hold) {
    if (result === null || typeof result !== 'object') return;
    if (Array.isArray(result)) {
      for (const x of result) recordCreated(x, key, hold);
      return;
    }
    let id;
    try {
      id = result.id;
    } catch {
      id = undefined;
    }
    if (typeof id !== 'string') return;
    ledger.add(id);
    if (hold) ledger.hold(id);
    else if (key !== 'group' && key !== 'createBoolean' && key !== 'flatten') ledger.inside(insideOf(result));
  }

  // SRS-38 FR-1: refused before anything changes
  function protect(o) {
    const kind = kindOf(o);
    if (kind === true) return;
    let why = '';
    let [what, id, name] = [kind, o.id, o.name];
    // judged by what would go with it now, whoever made it: also an own component takes what lies in its main
    if (kind === 'layer' || (kind === 'component' && isOwn(o.id))) {
      let top = o;
      let unread = false;
      try {
        if (kind === 'component') top = o.mainInstance();
      } catch {
        unread = true;
        top = null;
      }
      if (!top && !unread) return; // its main is gone: nothing lies in it
      const found = usersIn(top);
      if (!found.over && !found.list.length) return;
      why = holds(found);
      // delete-shape on the main asks with the names of all it holds
      if (kind === 'component' && top) [what, id, name] = ['layer', top.id, top.name];
    } else if (isOwn(o.id)) {
      // an own set may hold a token that someone else added to it
      if (kind !== 'token set' || Array.from(o.tokens ?? []).every((t) => isOwn(t.id))) return;
      why = ', as it holds a token that the script did not make';
    }
    throw makeError('PermissionError', PERMISSION_ERROR_CODE, refusal(what, id, name, why));
  }

  function wrapMethod(fn, self, path, key, ownerOf) {
    const isCreate = createSet.has(key);
    const label = path + '.' + key;
    return function guardedMethod(...args) {
      assertLive();
      let done = null;
      if (isCreate) {
        if (ledger.ops >= limits.maxOps) throw limitError('more than ' + limits.maxOps + ' operations in one script');
        if (ledger.createdCount + ledger.pendingCreates >= limits.maxCreatedShapes) {
          throw limitError('more than ' + limits.maxCreatedShapes + ' shapes created in one script (' + label + ')');
        }
        // reserved at call time: un-awaited async creates are capped too
        done = ledger.beginOp({ creates: true });
      }
      let result;
      let hold = false; // flatten destroys its sources: its result is the script's only if they were
      try {
        const realArgs = args.map((a) => unwrapArg(a, 0));
        if (key === 'remove' && self) protect(self);
        const unmade = (key === 'detach' && self && unmaking('detached', [self]))
          || (key === 'flatten' && unmaking('flattened', realArgs.flat(), true));
        if (unmade) throw makeError('PermissionError', PERMISSION_ERROR_CODE, unmade);
        if (key === 'flatten') {
          const own = ledger.own();
          hold = !realArgs.flat().every((s) => own.has(s?.id) && foreignIn(s, own) === null);
        }
        // clone and instance make a new shape and leave the source alone (SRS-15 FR-21.2)
        if (!READ_RE.test(key) && key !== 'clone' && key !== 'instance' && !path.startsWith('penpot.utils')) {
          notify(self === realPenpot ? null : (ownerOf ? ownerOf() : null), key, realArgs, path);
        }
        // SRS-39 FR-1.2: applyTypography of a connected library's style saves a wrong link; the style's own call does not
        const style = key === 'applyTypography' && realArgs[0];
        const made = self ? rawCall(key, self, realArgs) : null;
        result = natural(() => (style
          ? style['resize' in self ? 'applyToText' : 'applyToTextRange'](self)
          : Reflect.apply(fn, self, realArgs)));
        made?.(result);
      } catch (err) {
        if (done) done(false);
        throw err;
      }
      if (done) {
        if (isThenable(result)) {
          return handled(Promise.resolve(result).then(
            (v) => {
              recordCreated(v, key, hold);
              done(true);
              return wrap(v, label + '()', ownerOf);
            },
            (err) => {
              done(false);
              throw err;
            },
          ));
        }
        recordCreated(result, key, hold);
        done(true);
      }
      return wrap(result, label + '()', ownerOf);
    };
  }

  function summary(real) {
    let id;
    try {
      id = real.id;
    } catch {
      return undefined;
    }
    if (typeof id !== 'string') return undefined;
    const out = { id };
    try {
      if (typeof real.type === 'string') out.type = real.type;
      if (typeof real.name === 'string') out.name = real.name;
    } catch {
      // keep the id only
    }
    return out;
  }

  function makeProxy(real, path, isRoot, parentOwnerOf) {
    // The real shape a write on this object belongs to (shape, a text range's shape, or the
    // nearest shape above). Runs on a write only, so reads cost nothing more.
    const ownerOf = () => {
      try {
        if (typeof real.id === 'string' && typeof real.type === 'string') return real;
        if (real.shape && typeof real.shape.id === 'string') return real.shape;
      } catch {
        // not a shape
      }
      return parentOwnerOf ? parentOwnerOf() : null;
    };
    const deny = isRoot ? deniedRoot : deniedNested;
    const page = !isRoot && looksLikePage(real);
    const isDenied = (key) => typeof key === 'string' && (deny.has(key) || (page && key === 'remove'));
    const handler = {
      get(_t, key) {
        // Inert keys: never throw (await, String(), console.log, inspection).
        if (typeof key === 'symbol') return undefined;
        if (key === 'then') return undefined;
        if (key === 'toJSON') {
          if (isDead()) return undefined;
          const sum = summary(real);
          if (sum) return () => sum;
          const own = real.toJSON;
          return typeof own === 'function' ? () => own.call(real) : undefined;
        }
        assertLive();
        if (page && key === 'remove') { // SRS-38 FR-2.1: said, with the tool that asks
          throw makeError('PermissionError', PERMISSION_ERROR_CODE, path + '.remove is not available to scripts. ' + refusal('page', real.id, real.name));
        }
        if (isDenied(key)) throw denyError(path, key);
        const value = natural(() => Reflect.get(real, key));
        if (typeof value === 'function') return wrapMethod(value, real, path, key, ownerOf);
        return wrap(value, path + '.' + key, ownerOf);
      },
      set(_t, key, value) {
        assertLive();
        if (isDenied(key)) throw denyError(path, String(key));
        if (typeof key === 'symbol') throw denyError(path, 'Symbol');
        if (!path.startsWith('penpot.utils')) notify(ownerOf(), String(key), null, path);
        return natural(() => Reflect.set(real, key, unwrapArg(value, 0)));
      },
      has(_t, key) {
        if (key === 'then' || typeof key === 'symbol') return false;
        assertLive();
        if (isDenied(key)) return false;
        return Reflect.has(real, key);
      },
      ownKeys() {
        assertLive();
        return Reflect.ownKeys(real).filter((k) => typeof k === 'string' && !deny.has(k) && k !== 'then');
      },
      getOwnPropertyDescriptor(_t, key) {
        if (typeof key === 'symbol' || key === 'then') return undefined;
        assertLive();
        if (isDenied(key)) return undefined;
        if (!Object.prototype.hasOwnProperty.call(real, key)) return undefined;
        return { value: handler.get(_t, key), writable: true, enumerable: true, configurable: true };
      },
      defineProperty(_t, key) {
        assertLive();
        throw denyError(path, 'defineProperty(' + String(key) + ')');
      },
      deleteProperty(_t, key) {
        assertLive();
        throw denyError(path, 'delete ' + String(key));
      },
      setPrototypeOf() {
        return false;
      },
    };
    const proxy = new Proxy({}, handler);
    REAL.set(proxy, real);
    STATE.set(proxy, st);
    return proxy;
  }

  return makeProxy(realPenpot, 'penpot', true);
}
