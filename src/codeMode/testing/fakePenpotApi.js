// Small in-memory stand-in for the Penpot plugin API (`penpot`), for tests of
// the guarded penpot proxy and the plugin script runner (SRS-3 WP-1.3/1.6).
//
// Mimics the runtime facts that matter (SRS-3 S20, S21, S24):
// - every read of a shape returns a FRESH view object (compare `.id`);
// - `appendChild`/`group` accept only views made by this fake (a Proxy or a
//   look-alike object is rejected), so tests prove that wrappers are unwrapped;
// - views and returned data are frozen-ish (fills are frozen copies);
// - `flags.throwValidationErrors` makes invalid input throw, otherwise it is
//   silently ignored.
// Every member call is appended to `calls` (`'createRectangle'`, `'ui.sendMessage'`,
// ...) so tests can assert that a denied member never executed.
//
// createFakePenpot() -> { penpot, calls, shapes(), shapeById(id), history, flags, removeById(id) }

export function createFakePenpot() {
  const calls = [];
  const records = new Map(); // id -> record
  const views = new WeakMap(); // view -> id
  let seq = 0;
  const history = { begun: 0, finished: 0, open: 0 };
  const flags = { throwValidationErrors: false, naturalChildOrdering: false };

  const note = (name) => calls.push(name);
  const invalid = (msg, code) => {
    if (flags.throwValidationErrors) throw new Error('[PENPOT PLUGIN] Value not valid: ' + msg + '. Code: ' + code);
    return false;
  };

  const page = { id: 'page-1', name: 'Page 1', rootId: null };

  function newRecord(type, extra = {}) {
    seq += 1;
    const rec = {
      id: type + '-' + seq, type, name: type + ' ' + seq, x: 0, y: 0, width: 100, height: 100,
      fills: [], parentId: page.rootId, childIds: [], removed: false, ...extra,
    };
    records.set(rec.id, rec);
    if (rec.parentId) records.get(rec.parentId).childIds.push(rec.id);
    return rec;
  }

  const rootRec = newRecord('board', { name: 'Root Frame', parentId: null, width: 0, height: 0, root: true });
  page.rootId = rootRec.id;

  const live = (id) => {
    const rec = records.get(id);
    if (!rec || rec.removed) throw new Error('[PENPOT PLUGIN] shape ' + id + ' does not exist');
    return rec;
  };
  const recordOf = (shape) => {
    if (shape === null || typeof shape !== 'object' || !views.has(shape)) return null;
    const rec = records.get(views.get(shape));
    return rec && !rec.removed ? rec : null;
  };

  function detach(rec) {
    if (rec.parentId && records.has(rec.parentId)) {
      const p = records.get(rec.parentId);
      p.childIds = p.childIds.filter((c) => c !== rec.id);
    }
  }

  function view(id) {
    if (!id) return null;
    const rec = records.get(id);
    if (!rec || rec.removed) return null;
    const v = {
      get id() { return rec.id; },
      get type() { return rec.type; },
      get name() { return rec.name; },
      set name(n) { if (typeof n === 'string') rec.name = n; else invalid(String(n), ':name'); },
      get x() { return rec.x; },
      set x(n) { if (typeof n === 'number' && Number.isFinite(n)) rec.x = n; else invalid(String(n), ':x'); },
      get y() { return rec.y; },
      set y(n) { if (typeof n === 'number' && Number.isFinite(n)) rec.y = n; else invalid(String(n), ':y'); },
      get width() { return rec.width; },
      get height() { return rec.height; },
      get fills() { return Object.freeze(rec.fills.map((f) => Object.freeze({ ...f }))); },
      set fills(list) {
        if (!Array.isArray(list)) invalid(String(list), ':fills');
        else rec.fills = list.map((f) => ({ ...f }));
      },
      get parent() { return view(rec.parentId); },
      get children() { return Object.freeze(rec.childIds.map((c) => view(c))); },
      resize(w, h) {
        note('shape.resize');
        if (!(w > 0 && h > 0)) return void invalid(w + ',' + h, ':resize');
        live(rec.id).width = w;
        rec.height = h;
      },
      appendChild(child) {
        note('shape.appendChild');
        const c = recordOf(child);
        if (!c) return void invalid('appendChild expects a shape', ':append-child');
        detach(c);
        c.parentId = rec.id;
        rec.childIds.push(c.id);
      },
      remove() {
        note('shape.remove');
        live(rec.id);
        detach(rec);
        const drop = (r) => {
          r.removed = true;
          r.childIds.forEach((c) => drop(records.get(c)));
        };
        drop(rec);
      },
      isComponentInstance() { return false; },
      clone() {
        note('shape.clone');
        const copy = newRecord(rec.type, { name: rec.name, x: rec.x, y: rec.y, width: rec.width, height: rec.height, fills: rec.fills.map((f) => ({ ...f })), parentId: rec.parentId });
        return view(copy.id);
      },
      getPluginData(key) {
        return (rec.pluginData && rec.pluginData[key]) || '';
      },
      setPluginData(key, value) {
        rec.pluginData = { ...(rec.pluginData || {}), [key]: String(value) };
      },
      setParentIndex(index) {
        note('shape.setParentIndex');
        const p = rec.parentId && records.get(rec.parentId);
        if (!p) return;
        p.childIds = p.childIds.filter((c) => c !== rec.id);
        p.childIds.splice(Math.max(0, Math.min(Number(index) || 0, p.childIds.length)), 0, rec.id);
      },
      export() {
        note('shape.export');
        return Promise.resolve(new Uint8Array([1, 2, 3]));
      },
    };
    views.set(v, rec.id);
    return Object.freeze(v);
  }

  const create = (type) => () => {
    note('create' + type[0].toUpperCase() + type.slice(1));
    return view(newRecord(type === 'rectangle' ? 'rect' : type).id);
  };

  const pageView = () => Object.freeze({
    get id() { return page.id; },
    get name() { return page.name; },
    get root() { return view(page.rootId); },
    getShapeById(id) {
      note('page.getShapeById');
      return view(id);
    },
    findShapes(criteria = {}) {
      note('page.findShapes');
      return Object.freeze([...records.values()]
        .filter((r) => !r.removed && !r.root)
        .filter((r) => (criteria.name === undefined || r.name === criteria.name) && (criteria.type === undefined || r.type === criteria.type))
        .map((r) => view(r.id)));
    },
    addCommentThread() {
      note('page.addCommentThread');
      return Promise.resolve({ id: 'comment-1' });
    },
  });

  const fileView = () => Object.freeze({
    id: 'file-1',
    name: 'File',
    export() { note('file.export'); return Promise.resolve(new Uint8Array([0])); },
    saveVersion() { note('file.saveVersion'); return Promise.resolve({ id: 'v1' }); },
    findVersions() { note('file.findVersions'); return Promise.resolve([]); },
  });

  let selection = [];

  const penpot = {
    version: '1.7.0-fake',
    get root() { return view(page.rootId); },
    get currentPage() { return pageView(); },
    get currentFile() { return fileView(); },
    get selection() { return Object.freeze(selection.map((id) => view(id)).filter(Boolean)); },
    set selection(list) {
      selection = (Array.isArray(list) ? list : []).map((s) => recordOf(s)).filter(Boolean).map((r) => r.id);
    },
    createRectangle: create('rectangle'),
    createEllipse: create('ellipse'),
    createText(text) {
      note('createText');
      return view(newRecord('text', { characters: String(text) }).id);
    },
    createBoard: create('board'),
    createPath: create('path'),
    createShapeFromSvg(svg) {
      note('createShapeFromSvg');
      return typeof svg === 'string' && svg.length ? view(newRecord('group').id) : null;
    },
    createShapeFromSvgWithImages(svg) {
      note('createShapeFromSvgWithImages');
      return Promise.resolve(view(newRecord('group', { svg }).id));
    },
    group(shapes) {
      note('group');
      const recs = (shapes || []).map((s) => recordOf(s));
      if (!recs.length || recs.some((r) => !r)) {
        invalid('group expects shapes', ':group');
        return null;
      }
      const g = newRecord('group');
      for (const r of recs) {
        detach(r);
        r.parentId = g.id;
        g.childIds.push(r.id);
      }
      return view(g.id);
    },
    ungroup(group) {
      note('ungroup');
      const g = recordOf(group);
      if (!g || g.type !== 'group') return void invalid('ungroup expects a group', ':ungroup');
      const parent = g.parentId ? records.get(g.parentId) : null;
      for (const cid of g.childIds) {
        const c = records.get(cid);
        c.parentId = g.parentId;
        if (parent) parent.childIds.push(cid);
      }
      g.childIds = [];
      detach(g);
      g.removed = true;
    },
    utils: Object.freeze({
      types: Object.freeze({
        isBoard: (s) => {
          const r = recordOf(s);
          return !!r && r.type === 'board';
        },
      }),
    }),
    history: Object.freeze({
      undoBlockBegin() {
        note('history.undoBlockBegin');
        history.begun += 1;
        history.open += 1;
        return Symbol('undo-block');
      },
      undoBlockFinish() {
        note('history.undoBlockFinish');
        history.finished += 1;
        history.open = Math.max(0, history.open - 1);
      },
    }),
    flags,
    ui: Object.freeze({
      open() { note('ui.open'); },
      sendMessage() { note('ui.sendMessage'); },
      onMessage() { note('ui.onMessage'); },
    }),
    localStorage: Object.freeze({ getItem() { note('localStorage.getItem'); return null; } }),
    currentUser: Object.freeze({ id: 'user-1', name: 'Fake User', sessionId: 'secret-session' }),
    activeUsers: Object.freeze([]),
    management: Object.freeze({}),
    uploadMediaUrl(name, url) {
      note('uploadMediaUrl');
      return Promise.resolve({ name, url });
    },
    uploadMediaData(name) {
      note('uploadMediaData');
      return Promise.resolve({ name });
    },
    closePlugin() { note('closePlugin'); },
    on() { note('on'); return Symbol('listener'); },
    off() { note('off'); },
    openViewer() { note('openViewer'); },
    openPage() { note('openPage'); },
    createPage() { note('createPage'); return { id: 'page-2' }; },
    waitForLayoutUpdate() { note('waitForLayoutUpdate'); return Promise.resolve(); },
    waitForSave() { note('waitForSave'); return Promise.resolve(); },
  };

  return {
    penpot,
    calls,
    history,
    flags,
    /** Live (not removed) shapes, root excluded, as plain records (copies). */
    shapes: () => [...records.values()].filter((r) => !r.removed && !r.root).map((r) => ({ ...r })),
    shapeById: (id) => {
      const r = records.get(id);
      return r && !r.removed ? { ...r } : null;
    },
    /** Host-side delete for rollback tests: true when the shape existed. */
    removeById: (id) => {
      const v = view(id);
      if (!v) return false;
      v.remove();
      return true;
    },
  };
}
