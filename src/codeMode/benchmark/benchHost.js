// Benchmark host (SRS-3 WP-3.3): the fake Penpot host plus a permissive adapter.
//
// The plain fake (src/codeMode/testing/fakePenpotApi.js) returns frozen views and rejects every
// property it does not model (borderRadius, fontSize, parentX, ...), while real Penpot accepts them.
// A benchmark run would then fail for reasons that have nothing to do with the arms being compared.
// This adapter wraps the fake `penpot` global in Proxies that
//   - accept and remember any extra property (stored per shape id),
//   - model parentX / parentY (relative to the parent's x / y),
//   - expose permissive flex / grid layout objects,
//   - mint UUID-shaped ids (the tool schemas require z.uuid(); the fake mints "board-3"),
//   - provide insertChild(index, child) (the real draw handler uses it),
//   - unwrap proxies again when they are handed back to the fake (appendChild, group, ...).
// Everything else (ids, hierarchy, fills, names, history, the real dispatch and scriptRunner) is the fake.
//
// createBenchHost(options?) -> { ...fakeHost, install, uninstall, snapshot() }
//   snapshot() -> live shapes (root excluded) as plain records, with the remembered extras merged in
//   (characters, borderRadius, fontSize, ...). Checkers read this.

import { createFakePenpotHost } from '@/codeMode/testing/fakePenpotHost';

const OWN_SETTABLE = new Set(['name', 'x', 'y', 'fills']);

function permissiveObject() {
  const store = {};
  return new Proxy(store, {
    get: (t, k) => (k in t ? t[k] : undefined),
    set: (t, k, v) => {
      t[k] = v;
      return true;
    },
  });
}

export function createBenchHost(options = {}) {
  const host = createFakePenpotHost(options);
  const extras = new Map(); // shape id -> { prop: value }
  const unwrapMap = new WeakMap(); // proxy -> underlying fake object

  const isShape = (v) => v && typeof v === 'object' && typeof v.id === 'string' && typeof v.appendChild === 'function';
  const hasBehaviour = (o) => {
    for (const d of Object.values(Object.getOwnPropertyDescriptors(o))) {
      if (typeof d.value === 'function' || d.get) return true;
    }
    return false;
  };

  // ids: real fake id <-> UUID-shaped alias
  const toAlias = new Map();
  const toReal = new Map();
  const alias = (id) => {
    if (!toAlias.has(id)) {
      const a = `00000000-0000-4000-8000-${(toAlias.size + 1).toString(16).padStart(12, '0')}`;
      toAlias.set(id, a);
      toReal.set(a, id);
    }
    return toAlias.get(id);
  };

  const unwrap = (v) => {
    if (typeof v === 'string') return toReal.get(v) ?? v;
    if (Array.isArray(v)) return v.map(unwrap);
    if (v && typeof v === 'object' && unwrapMap.has(v)) return unwrapMap.get(v);
    return v;
  };

  function wrap(v) {
    if (v === null || v === undefined) return v;
    if (Array.isArray(v)) return v.map(wrap);
    if (typeof v === 'function') return v; // functions are wrapped where they are read (see wrapMember)
    if (typeof v !== 'object') return v;
    if (typeof v.then === 'function') return v.then(wrap);
    if (isShape(v)) return shapeProxy(v);
    if (hasBehaviour(v)) return objectProxy(v);
    return v;
  }

  const wrapFn = (fn, thisArg) => (...args) => wrap(fn.apply(thisArg, args.map(unwrap)));

  function wrapMember(target, key) {
    const value = Reflect.get(target, key, target);
    return typeof value === 'function' ? wrapFn(value, target) : wrap(value);
  }

  function objectProxy(target) {
    const shell = {};
    const proxy = new Proxy(shell, {
      get: (_s, key) => wrapMember(target, key),
      set: (_s, key, value) => {
        try {
          Reflect.set(target, key, unwrap(value), target);
        } catch {
          // ignore, like real Penpot ignores unknown assignments
        }
        return true;
      },
      has: (_s, key) => key in target,
      ownKeys: () => [],
    });
    unwrapMap.set(proxy, target);
    return proxy;
  }

  function shapeProxy(view) {
    const id = view.id;
    const ex = () => {
      if (!extras.has(id)) extras.set(id, {});
      return extras.get(id);
    };
    const shell = {};
    const proxy = new Proxy(shell, {
      get(_s, key) {
        if (key === 'parentX' || key === 'parentY') {
          const axis = key === 'parentX' ? 'x' : 'y';
          const parent = view.parent;
          return parent ? view[axis] - parent[axis] : view[axis];
        }
        if (key === 'id') return alias(id);
        if (key === 'insertChild') {
          return (index, child) => {
            view.appendChild(unwrap(child));
            if (typeof index === 'number') unwrap(child).setParentIndex(index);
          };
        }
        const mine = extras.get(id);
        if (mine && key in mine) return mine[key];
        if (key in view) return wrapMember(view, key);
        if (key === 'addFlexLayout' || key === 'addGridLayout') {
          return () => (ex()[key === 'addFlexLayout' ? 'flex' : 'grid'] = permissiveObject());
        }
        if (key === 'layoutChild') return (ex().layoutChild = permissiveObject());
        return undefined;
      },
      set(_s, key, value) {
        if (key === 'parentX' || key === 'parentY') {
          const axis = key === 'parentX' ? 'x' : 'y';
          const parent = view.parent;
          view[axis] = (parent ? parent[axis] : 0) + Number(value);
          return true;
        }
        if (OWN_SETTABLE.has(key)) {
          view[key] = value;
          return true;
        }
        ex()[key] = value;
        return true;
      },
      has: (_s, key) => key in view || !!(extras.get(id) && key in extras.get(id)),
      ownKeys: () => [],
    });
    unwrapMap.set(proxy, view);
    return proxy;
  }

  const adapted = wrap(host.fake.penpot);
  let saved;
  let installed = false;

  return {
    ...host,
    install() {
      if (installed) return;
      saved = globalThis.penpot;
      globalThis.penpot = adapted;
      installed = true;
    },
    uninstall() {
      if (!installed) return;
      globalThis.penpot = saved;
      installed = false;
    },
    snapshot() {
      return host.fake.shapes().map((rec) => ({
        ...rec,
        ...(extras.get(rec.id) || {}),
        id: alias(rec.id),
        parentId: rec.parentId ? alias(rec.parentId) : rec.parentId,
        childIds: rec.childIds.map(alias),
      }));
    },
  };
}
