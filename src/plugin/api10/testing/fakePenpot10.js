// In-memory Penpot for SRS-10 handler tests: several pages, library, components and variants,
// tokens with themes, versions, comments, viewport, events. It reproduces the spike findings
// (SRS-10 §8.1) that the tools must defend against:
// - S-2: writes to shapes on a page that is not active are ignored without an error;
//        appendChild to another page's root puts the shape on the active page.
// - S-4: createVariantFromComponents returns null for copies, a single component, mains on
//        different pages, or a component already in a set; switchVariant to an unknown value or
//        position, or on a main or plain instance, does nothing; library.components lists one
//        component per variant set.
// - S-6: replaceColor to a library colour does nothing; hex to hex ignores case.
// - Versions: findVersions is unsorted; pin() only works on autosaves.
// - Comments (live, 2026-12-29): findCommentThreads returns the threads of the whole file from any
//   page; thread.page is the page it was called on. thread.board depends on that page: the board if
//   it is there, the all-zero id on bare canvas, and id '' for a board that is not there (another
//   page, or deleted). addCommentThread stores the page it was called on but takes the frame id from
//   the OPEN page. Setting thread.resolved shows on that object at once but is saved later
//   (options.resolveDelayMs); a re-read before then returns the old value.
//
// `control.ignore(name, id)` true: that move or removal of a shape does nothing, as Penpot can ignore a write.
//
// `options.realGrid` (SRS-36 part 6.10): places come with the layout. Until then a grid counts the cell of a child that
// left as taken; a child that was pushed on is drawn in that cell whatever its cell says later; a push past the last
// cell adds a column. `layout()` is what waitForLayoutUpdate does: it also gives a flex child that left and came back
// its place again, and brings a new one inside. A saved version is laid out too.
//
// `options.uuids`: ids that the tools' schemas take. `options.readable`: `in` sees the properties of a shape, as get-shape needs.
//
// `options.realRow` (SRS-36 part 6.14): `layout()` packs the children of a flex board that are not absolute along
// `flex.dir`, from its corner and in child order, so that a wider layer pushes the later ones.
//
// createFakePenpot10(options) -> { penpot, calls, history, messages, emit(event, arg), ...helpers }

const SHAPE_PROPS = [
  'name', 'x', 'y', 'fills', 'strokes', 'shadows', 'blur', 'backgroundBlur', 'exports', 'opacity', 'blendMode',
  'visible', 'hidden', 'blocked', 'proportionLock', 'constraintsHorizontal', 'constraintsVertical',
  'fixedWhenScrolling', 'rotation', 'flipX', 'flipY', 'borderRadius',
  'guides', 'showInViewMode', 'clipContent', 'characters', 'fontFamily', 'fontId', 'fontVariantId',
  'fontWeight', 'fontStyle', 'fontSize', 'lineHeight', 'letterSpacing', 'textTransform', 'textDecoration', 'growType',
  'horizontalSizing', 'verticalSizing', 'content',
];

export const TOKEN_TYPES_17 = [
  'borderRadius', 'shadow', 'color', 'dimension', 'fontFamilies', 'fontSizes', 'fontWeights', 'letterSpacing',
  'number', 'opacity', 'rotation', 'sizing', 'spacing', 'borderWidth', 'textCase', 'textDecoration', 'typography',
];
const ZERO_UUID = '00000000-0000-0000-0000-000000000000';
const TOKEN_NAME_RE = /^[a-zA-Z0-9_-][a-zA-Z0-9$_-]*(\.[a-zA-Z0-9$_-]+)*$/;

const FONTS = [
  // Inter Tight first: Penpot's findByName returns the first partial match (check V-1).
  { name: 'Inter Tight', fontId: 'gfont-inter-tight', fontFamily: 'Inter Tight', weights: ['400', '700'] },
  { name: 'Inter', fontId: 'gfont-inter', fontFamily: 'Inter', weights: ['400', '500', '600', '700'] },
  { name: 'Roboto', fontId: 'gfont-roboto', fontFamily: 'Roboto', weights: ['400', '700'] },
];

// saved with a text, and read as undefined by a plugin in real Penpot
const SAVED_ONLY = ['typographyRefId', 'typographyRefFile'];

export function createFakePenpot10(options = {}) {
  const calls = [];
  const messages = [];
  const listeners = new Map();
  const listenerIds = new Map(); // id returned by on() to { event, cb }
  // `options.undo`: `stack` holds the file as it was before each undo step, and `undo()` takes one back
  const history = { begun: 0, finished: 0, open: 0, loose: 0, stack: [] };
  const flags = { throwValidationErrors: false, naturalChildOrdering: false };
  let seq = 0;
  let clock = Date.UTC(2026, 11, 19, 10, 0, 0);
  const nextId = (p) => (options.uuids ? `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}` : `${p}-${++seq}`);
  // `control.failOn(name)` true: that call throws, as a Penpot call that fails part way
  const control = {};
  const note = (n) => {
    calls.push(n);
    if (control.failOn?.(n)) throw new Error(`[fake] ${n} failed`);
  };
  const user = Object.freeze({ id: 'user-me', name: 'Me', color: '#FF0000', avatarUrl: 'https://x/a.png', sessionId: 's-me' });
  const otherUser = Object.freeze({ id: 'user-other', name: 'Other', color: '#00FF00', avatarUrl: 'https://x/b.png', sessionId: 's-o' });

  // ---------- pages and shapes ----------
  const records = new Map();
  const views = new WeakMap();

  // As real Penpot: a value that is an object is a new one at each read, at every depth, so `===` on two
  // reads is false. A write keeps its own copy.
  const isData = (v) => Object.prototype.toString.call(v) === '[object Object]' && !views.has(v);
  const hand = (v) => {
    if (Array.isArray(v)) return v.map(hand);
    if (!isData(v)) return v;
    return Object.defineProperties({}, Object.fromEntries(Object.keys(v).map((k) => {
      let own = v[k];
      return [k, { enumerable: true, configurable: true, get: () => hand(own), set: (n) => { own = n; } }];
    })));
  };
  const keep = (v) => {
    if (Array.isArray(v)) return v.map(keep);
    return isData(v) ? Object.fromEntries(Object.keys(v).map((k) => [k, keep(v[k])])) : v;
  };
  // layouts are proxies: a new one at each read, and a write goes through
  const liveProxy = (target) => target && new Proxy(target, { get: (t, k) => hand(t[k]) });
  const pages = [];
  const commentReads = { total: 0, active: 0, max: 0 };
  let activePageId = null;

  function newPage(name) {
    const page = { id: nextId('page'), name, rootId: null, flows: [], rulerGuides: [], threads: [], removed: false };
    const root = newRecord('board', { name: 'Root Frame', pageId: page.id, parentId: null, root: true });
    page.rootId = root.id;
    pages.push(page);
    return page;
  }

  function newRecord(type, extra = {}) {
    const rec = {
      id: nextId(type), type, name: `${type} ${seq}`, pageId: activePageId, parentId: null, childIds: [], removed: false,
      x: 0, y: 0, width: 100, height: 100, fills: [], strokes: [], shadows: [], exports: [], interactions: [],
      visible: true, hidden: false, blocked: false, proportionLock: false, guides: [], rulerGuides: [], pluginData: {},
      componentId: null, isMain: false, mask: false, ...extra,
    };
    records.set(rec.id, rec);
    return rec;
  }

  // parentX and boardX are x seen from the parent or from the nearest board; writing them moves the shape with its content
  const shiftTree = (rec, key, d) => {
    rec[key] += d;
    rec.childIds.forEach((c) => shiftTree(records.get(c), key, d));
  };
  const originOf = (rec, key, boardOnly) => {
    let p = records.get(rec.parentId);
    while (boardOnly && p && p.type !== 'board') p = records.get(p.parentId);
    return p && !p.root ? p[key] : 0;
  };
  const RELATIVE = { parentX: ['x', false], parentY: ['y', false], boardX: ['x', true], boardY: ['y', true] };

  const live = (id) => {
    const r = records.get(id);
    return r && !r.removed ? r : null;
  };
  const recordOf = (v) => (v && typeof v === 'object' && views.has(v) ? live(views.get(v)) : null);
  const activePage = () => pages.find((p) => p.id === activePageId);
  const writable = (rec) => rec.pageId === activePageId; // S-2

  function attach(child, parent, index) {
    if (child.parentId && records.has(child.parentId)) {
      const old = records.get(child.parentId);
      old.childIds = old.childIds.filter((c) => c !== child.id);
      if (options.realGrid && old !== parent) (child.was ??= {})[old.id] = [child.x - old.x, child.y - old.y];
      // a grid's cell keeps the id of a shape that leaves it
      if (old.grid && old !== parent && child.layoutCell?.row) (old.grid.stale ??= []).push({ ...child.layoutCell });
    }
    child.parentId = parent.id;
    const at = index === undefined ? parent.childIds.length : Math.max(0, Math.min(index, parent.childIds.length));
    parent.childIds.splice(at, 0, child.id);
    const setPage = (r) => {
      r.pageId = parent.pageId;
      r.childIds.forEach((c) => setPage(records.get(c)));
    };
    setPage(child);
  }

  function removeRec(rec) {
    if (rec.parentId && records.has(rec.parentId)) {
      const p = records.get(rec.parentId);
      p.childIds = p.childIds.filter((c) => c !== rec.id);
      if (options.realGrid && p.grid && rec.layoutCell?.row) (p.grid.stale ??= []).push({ ...rec.layoutCell });
    }
    const drop = (r) => {
      r.removed = true;
      r.childIds.forEach((c) => drop(records.get(c)));
    };
    drop(rec);
  }

  function cloneTree(rec, parent, extra = {}) {
    const { id: _id, childIds: _c, parentId: _p, removed: _r, interactions: _i, rulerGuides: _g, ...props } = rec;
    const copy = newRecord(rec.type, { ...JSON.parse(JSON.stringify(props)), rulerGuides: [], ...extra });
    if (parent) attach(copy, parent);
    for (const c of rec.childIds) {
      const cr = records.get(c);
      if (cr && !cr.removed) cloneTree(cr, copy, { componentId: null, isMain: false, refShapeId: cr.id });
    }
    return copy;
  }

  function view(id) {
    const rec = live(id);
    if (!rec) return null;
    const methods = {
      get parent() { return view(rec.parentId); },
      get parentIndex() { const p = live(rec.parentId); return p ? p.childIds.indexOf(rec.id) : 0; },
      get children() {
        const list = rec.childIds.map(view).filter(Boolean);
        // SRS-19: opt-in model of Flags.naturalChildOrdering (false: top-most first, true: bottom first)
        return options.reverseChildrenWhenNotNatural && !flags.naturalChildOrdering ? list.reverse() : list;
      },
      get parentX() { return rec.x - originOf(rec, 'x'); },
      get parentY() { return rec.y - originOf(rec, 'y'); },
      get boardX() { return rec.x - originOf(rec, 'x', true); },
      get boardY() { return rec.y - originOf(rec, 'y', true); },
      get width() { return rec.width; },
      get height() { return rec.height; },
      get bounds() { return { x: rec.x, y: rec.y, width: rec.width, height: rec.height }; },
      get interactions() { return rec.interactions.map((i) => interactionView(rec, i)); },
      get rulerGuides() { return rec.rulerGuides.map(guideView); },
      get tokens() { return { ...(rec.tokens ?? {}) }; },
      // as U-7 and TR-1: readable some ms later, whatever the layout wait says, and applying it again takes it off.
      // `options.tokenFails` never applies.
      applyToken(token, properties) {
        note('shape.applyToken');
        if (!writable(rec) || options.tokenFails) return;
        // the tokens of one run of code arrive together
        if (!pendingTokens.length) setTimeout(settleTokens, options.tokenDelayMs ?? 20);
        pendingTokens.push({ rec, name: token.name, properties: [...properties] });
      },
      get borderRadiusTopLeft() { return rec.corners?.[0] ?? rec.borderRadiusTopLeft ?? rec.borderRadius ?? 0; },
      get borderRadiusTopRight() { return rec.corners?.[1] ?? rec.borderRadiusTopRight ?? rec.borderRadius ?? 0; },
      get borderRadiusBottomRight() { return rec.corners?.[2] ?? rec.borderRadiusBottomRight ?? rec.borderRadius ?? 0; },
      get borderRadiusBottomLeft() { return rec.corners?.[3] ?? rec.borderRadiusBottomLeft ?? rec.borderRadius ?? 0; },
      // a test makes a layout board with record(id).flex = {}
      get flex() { return layoutView(rec, 'flex'); },
      get grid() { return layoutView(rec, 'grid'); },
      // Penpot has these only for the child of a layout board
      get layoutChild() { const p = live(rec.parentId); return liveProxy(rec.layoutChild ?? (p?.flex || p?.grid ? (rec.layoutChild = {}) : undefined)); },
      get layoutCell() { const p = live(rec.parentId); return liveProxy(rec.layoutCell ?? (p?.grid ? (rec.layoutCell = {}) : undefined)); },
      get textBounds() { return hand(rec.textBounds); }, // a test gives a text its lines
      resize(w, h) {
        note('shape.resize');
        if (!writable(rec)) return;
        if (rec.type === 'board' && !rec.flex && !rec.grid) constrain(rec, w - rec.width, h - rec.height);
        // as seen in Penpot (SRS-40 AC-5): a new height fixes a text's box, a new width alone lets it grow in height only
        if (rec.type === 'text' && h !== rec.height) rec.growType = 'fixed';
        else if (rec.type === 'text' && w !== rec.width && rec.growType === 'auto-width') rec.growType = 'auto-height';
        rec.width = w; rec.height = h;
      },
      appendChild(child) {
        note('shape.appendChild');
        const c = recordOf(child);
        if (!c) throw new Error('appendChild expects a shape');
        if (control.ignore?.('appendChild', c.id)) return;
        // S-2: a root of another page lands on the active page
        const target = rec.root && rec.pageId !== activePageId ? live(activePage().rootId) : rec;
        // as Penpot's plugin API: childIds is bottom first; without natural ordering, or in a flex board, a
        // child is appended at the back
        // appended at the back of a grid, a new child takes the last taken cell and pushes its child on
        if (target.grid?.columns?.length && c.parentId !== target.id && !flags.naturalChildOrdering) {
          const at = (cell) => (cell.row - 1) * target.grid.columns.length + cell.column;
          const last = target.childIds.map((id) => records.get(id).layoutCell).filter((cell) => cell?.row)
            .sort((a, b) => at(a) - at(b)).pop();
          if (last) gridAppend(target, c, last.row, last.column);
        }
        attach(c, target, !flags.naturalChildOrdering || target.flex ? 0 : target.childIds.length);
        // a layout moves a child that is not absolute to its place
        if (target.grid && !c.layoutChild?.absolute) Object.assign(c, { x: target.x, y: target.y });
      },
      // and insertChild counts from the other end
      insertChild(i, child) {
        const c = recordOf(child);
        if (!c) return;
        // grid, as measured: insertChild gives no cell in a grid without any, else it pushes children on
        if (rec.grid && c.parentId !== rec.id) gridInsert(rec, c, i);
        attach(c, rec, !flags.naturalChildOrdering || rec.flex ? rec.childIds.length - i : i);
      },
      remove() { note('shape.remove'); if (writable(rec) && !control.ignore?.('remove', rec.id)) removeRec(rec); },
      clone() { note('shape.clone'); return view(cloneTree(rec, live(rec.parentId)).id); },
      // strictIndexes: nothing may rely on what Penpot does with an index out of range
      setParentIndex(n) { const p = live(rec.parentId); const i = options.indexCountsSelf && p && p.childIds.indexOf(rec.id) < n ? n - 1 : n; if (p && !(options.strictIndexes && (i < 0 || i >= p.childIds.length))) { p.childIds = p.childIds.filter((c) => c !== rec.id); p.childIds.splice(i, 0, rec.id); } },
      getPluginData(k) { return rec.pluginData[k] ?? ''; },
      setPluginData(k, v) { rec.pluginData[k] = String(v); },
      addInteraction(trigger, action, delay) {
        note('shape.addInteraction');
        if (!writable(rec)) return null;
        const i = { trigger, action, delay: delay ?? null };
        rec.interactions.push(i);
        return interactionView(rec, i);
      },
      removeInteraction(iv) { note('shape.removeInteraction'); rec.interactions = rec.interactions.filter((i) => i !== iv?.__raw); },
      export(cfg) {
        note('shape.export');
        const size = { png: 2000, jpeg: 1500, webp: 1200, svg: 800, pdf: 3000 }[cfg?.type] ?? 100;
        return Promise.resolve(new Uint8Array(size));
      },
      // components
      isComponentInstance() { return !!rec.componentId; },
      isComponentMainInstance() { return !!rec.componentId && rec.isMain; },
      isComponentCopyInstance() { return !!rec.componentId && !rec.isMain; },
      isComponentRoot() { return !!rec.componentId; },
      isComponentHead() { return !!rec.componentId; },
      componentRoot() { return rec.componentId ? view(rec.id) : null; },
      component() { const c = comps.get(rec.componentId); return c ? compView(c) : null; },
      detach() { note('shape.detach'); if (writable(rec) && !rec.keepInstance) rec.componentId = null; },
      resetOverrides() { note('shape.resetOverrides'); },
      updateMain() { note('shape.updateMain'); },
      swapComponent(cv) { note('shape.swapComponent'); const c = cv && comps.get(cv.id); if (c && writable(rec)) rec.componentId = c.id; },
      switchVariant(pos, value) {
        note('shape.switchVariant');
        if (!writable(rec) || !rec.componentId || rec.isMain) return; // S-4: no-op on main or plain
        const c = comps.get(rec.componentId);
        const set = c && sets.get(c.variantSetId);
        if (!set) return;
        const prop = set.properties[pos];
        if (prop === undefined) return; // unknown position: no-op
        const want = { ...c.variantProps, [prop]: value };
        const match = set.componentIds.map((id) => comps.get(id)).find((o) => !o.deleted
          && set.properties.every((p) => (o.variantProps[p] ?? '') === (want[p] ?? '')));
        if (match) rec.componentId = match.id; // unknown value: no-op
      },
      isVariantHead() { return false; },
      // groups
      isMask() { return rec.mask; },
      makeMask() { note('group.makeMask'); if (writable(rec)) rec.mask = true; },
      removeMask() { note('group.removeMask'); if (writable(rec)) rec.mask = false; },
      // boards
      addFlexLayout() { note('board.addFlexLayout'); rec.flex = {}; return layoutView(rec, 'flex'); },
      addGridLayout() { note('board.addGridLayout'); rec.grid = { rows: [], columns: [] }; return layoutView(rec, 'grid'); },
      isVariantContainer() { return !!rec.variantSetId; },
      get variants() { const s = sets.get(rec.variantSetId); return s ? variantsView(s) : null; },
      addRulerGuide(orientation, value) { return guideView(rulerGuide(rec.rulerGuides, orientation, value, view(rec.id))); },
      removeRulerGuide(g) { rec.rulerGuides = rec.rulerGuides.filter((x) => x !== g?.__raw); },
      // texts
      // as real Penpot, a range has its own applyTypography, which the guard must not use
      // `record.charFills` holds the fills of each character of a text with more than one fill (`record.fills` 'mixed')
      getRange(start, end) {
        return {
          shape: view(rec.id), start, end, __textId: rec.id,
          applyTypography() { throw new Error('wrong link'); },
          get fills() {
            if (!rec.charFills) return hand(rec.fills);
            const part = rec.charFills.slice(start, end);
            return part.every((x) => JSON.stringify(x) === JSON.stringify(part[0])) ? hand(part[0]) : 'mixed';
          },
          set fills(next) { note('textRange.fills'); if (writable(rec)) { for (let i = start; i < end; i += 1) rec.charFills[i] = keep(next); dropTokens(rec, 'fills'); } },
        };
      },
      // as real Penpot: the open file's id, also for a style of a connected library
      applyTypography(t) { note('text.applyTypography'); if (writable(rec)) applyTypo(rec, t, localLibId); },
    };
    const v = new Proxy(methods, {
      get(target, key) {
        if (key === 'id') return rec.id;
        if (key === 'type') return rec.type === 'rect' ? 'rectangle' : rec.type;
        if (key in target) return target[key];
        if (key === '__rec') return rec;
        if (typeof key === 'string' && key in rec && !['childIds', 'removed', 'pluginData', ...SAVED_ONLY].includes(key)) {
          return hand(rec[key]);
        }
        return undefined;
      },
      // `'fills' in shape` is true in Penpot, and get-shape asks that way
      ...(options.readable ? { has: (target, key) => key in target || (typeof key === 'string' && key in rec) } : {}),
      set(target, key, value) {
        if (RELATIVE[key]) {
          note(`set:${key}`);
          const [axis, boardOnly] = RELATIVE[key];
          if (writable(rec)) shiftTree(rec, axis, value + originOf(rec, axis, boardOnly) - rec[axis]);
          return true;
        }
        if (!SHAPE_PROPS.includes(key)) throw new Error(`[fake] property ${String(key)} is not settable`);
        note(`set:${String(key)}`);
        if (!writable(rec)) return true; // S-2: ignored without an error
        if (key === 'name' && typeof value !== 'string') return true;
        rec[key] = keep(value);
        dropTokens(rec, key);
        return true;
      },
    });
    views.set(v, rec.id);
    return v;
  }

  // as real Penpot (2027-01-01): writing the fills or strokes takes their tokens off, also when a value stays
  function dropTokens(rec, key) {
    const gone = { fills: ['fill'], strokes: ['strokeColor', ...SIDES], shadows: ['shadow'] }[key];
    if (gone && rec.tokens) rec.tokens = Object.fromEntries(Object.entries(rec.tokens).filter(([k]) => !gone.includes(k)));
  }

  // a board without layout moves or stretches its children as their constraints say when it is resized
  function constrain(rec, dw, dh) {
    for (const child of rec.childIds.map((id) => records.get(id))) {
      for (const [key, at, size, far, by, was] of [['constraintsHorizontal', 'x', 'width', 'right', dw, rec.width], ['constraintsVertical', 'y', 'height', 'bottom', dh, rec.height]]) {
        const c = child[key];
        if (c === far) shiftTree(child, at, by);
        else if (c === 'center') shiftTree(child, at, by / 2);
        else if (c === 'leftright' || c === 'topbottom') child[size] += by;
        else if (c === 'scale' && was) { shiftTree(child, at, ((child[at] - rec[at]) * by) / was); child[size] += (child[size] * by) / was; }
      }
    }
  }

  // flex.appendChild and grid.appendChild as Penpot's proxies, without natural ordering: the child is
  // moved to the front (parentIndex), even when it is there already
  function layoutView(rec, kind) {
    const layout = rec[kind];
    if (!layout) return null;
    if (kind === 'grid' && !layout.addRow) {
      layout.rows ??= [];
      layout.columns ??= [];
      layout.dir ??= 'row';
      for (const [method, tracks] of [['addRow', 'rows'], ['addColumn', 'columns']]) {
        Object.defineProperty(layout, method, { configurable: true, value: (type, value) => { note(`grid.${method}`); layout[tracks].push({ type, value: value ?? null }); } });
      }
      if (options.realGrid) {
        for (const [method, tracks] of [['setRow', 'rows'], ['setColumn', 'columns']]) {
          Object.defineProperty(layout, method, { configurable: true, value: (i, type, value) => { note(`grid.${method}`); layout[tracks][i] = { type, value }; } });
        }
      }
    }
    if (!layout.appendChild) {
      Object.defineProperty(layout, 'appendChild', {
        configurable: true,
        value: (child, row, column) => {
          note(`${kind}.appendChild`);
          const c = recordOf(child);
          if (!c || control.ignore?.('appendChild', c.id)) return;
          if (kind === 'grid' && !(Number.isInteger(row) && row >= 0 && Number.isInteger(column) && column >= 0)) return;
          if (kind === 'grid') gridAppend(rec, c, row, column);
          attach(c, rec, rec.childIds.length);
          if (kind === 'grid' && !c.layoutChild?.absolute) Object.assign(c, { x: rec.x, y: rec.y });
        },
      });
    }
    return liveProxy(layout);
  }

  // grid.appendChild, as Penpot's push-into-cell: a taken cell pushes the others on, also when it only
  // still holds the id of a shape that has left (rec.grid.stale); a cell outside the tracks (0, 0 too)
  // gives the first free one. Every append clears the ids of the shapes that left.
  function gridAppend(rec, child, row, column) {
    const columns = rec.grid.columns.length;
    const at = (cell) => (cell.row - 1) * columns + cell.column - 1;
    const cellOf = (n) => ({ row: Math.floor(n / columns) + 1, column: (n % columns) + 1 });
    const others = rec.childIds.map((id) => records.get(id)).filter((r) => r !== child && r.layoutCell?.row && !r.layoutChild?.absolute);
    const taken = new Map(others.map((r) => [at(r.layoutCell), r]));
    for (const cell of rec.grid.stale ?? []) if (!taken.has(at(cell))) taken.set(at(cell), null);
    const inside = row >= 1 && row <= rec.grid.rows.length && column >= 1 && column <= columns;
    let n = inside ? at({ row, column }) : 0;
    if (!inside) while (taken.has(n)) n += 1;
    let end = n;
    while (taken.has(end)) end += 1;
    let wider = false;
    for (let i = end - 1; i >= n; i -= 1) {
      const r = taken.get(i);
      if (!r) continue;
      const past = options.realGrid && i + 1 >= rec.grid.rows.length * columns;
      wider ||= past;
      const cell = past ? { row: rec.grid.rows.length, column: columns + 1 } : cellOf(i + 1);
      r.layoutCell = { ...r.layoutCell, ...cell };
      if (options.realGrid) r.drawn = cell;
    }
    child.layoutCell = { ...child.layoutCell, ...cellOf(n) };
    delete child.drawn;
    if (wider) rec.grid.columns.push({ type: 'flex', value: 1 });
    rec.grid.stale = [];
  }

  function layout() {
    for (const board of records.values()) {
      if (board.removed || !(board.flex || board.grid)) continue;
      const { grid } = board;
      if (grid) grid.stale = [];
      const [along, across, size] = board.flex?.dir === 'column' ? ['y', 'x', 'height'] : ['x', 'y', 'width'];
      let next = board[along];
      for (const c of board.childIds.map((id) => records.get(id))) {
        if (c.layoutChild?.absolute) continue;
        if (options.realRow && board.flex) {
          shiftTree(c, along, next - c[along]);
          shiftTree(c, across, board[across] - c[across]);
          next += c[size];
          continue;
        }
        const cell = grid && (c.drawn ?? c.layoutCell);
        const was = !grid && c.was?.[board.id];
        const outside = c.x < board.x || c.y < board.y || c.x >= board.x + board.width || c.y >= board.y + board.height;
        const to = cell?.row ? [board.x + ((cell.column - 1) * board.width) / grid.columns.length,
          board.y + ((cell.row - 1) * board.height) / grid.rows.length]
          : (was && [board.x + was[0], board.y + was[1]]) || (!grid && outside && [board.x, board.y]);
        if (to) {
          shiftTree(c, 'x', to[0] - c.x);
          shiftTree(c, 'y', to[1] - c.y);
        }
      }
    }
  }

  // insertChild(0) targets no cell: nobody moves
  function gridInsert(rec, child, index) {
    const columns = rec.grid.columns?.length || 1;
    const celled = rec.childIds.map((id) => records.get(id)).filter((r) => r.layoutCell?.row);
    delete child.layoutCell;
    if (!celled.length || index === 0) return;
    const at = (cell) => (cell.row - 1) * columns + cell.column - 1;
    const cellOf = (n) => ({ row: Math.floor(n / columns) + 1, column: (n % columns) + 1 });
    const taken = new Set(celled.map((r) => at(r.layoutCell) + 1));
    for (const r of celled) r.layoutCell = { ...r.layoutCell, ...cellOf(at(r.layoutCell) + 1) };
    let free = 0;
    while (taken.has(free)) free += 1;
    child.layoutCell = cellOf(free);
  }

  function interactionView(rec, raw) {
    return {
      __raw: raw,
      get shape() { return view(rec.id); },
      get trigger() { return hand(raw.trigger); },
      set trigger(t) { raw.trigger = t; },
      get delay() { return raw.delay; },
      set delay(d) { raw.delay = d; },
      get action() { return hand(raw.action); },
      set action(a) { raw.action = a; },
      remove() { rec.interactions = rec.interactions.filter((i) => i !== raw); },
    };
  }

  function rulerGuide(list, orientation, value, board) {
    const g = { orientation, position: value, board, remove() { const i = list.indexOf(g); if (i >= 0) list.splice(i, 1); } };
    list.push(g);
    return g;
  }

  function pageView(page) {
    if (!page || page.removed) return null;
    return {
      get id() { return page.id; },
      get name() { return page.name; },
      set name(n) { note('page.name'); if (typeof n === 'string') page.name = n; },
      get root() { return view(page.rootId); },
      get rulerGuides() { return page.rulerGuides.map(guideView); },
      get flows() { return page.flows.map((f) => flowView(page, f)); },
      remove() { note('page.remove'); page.removed = true; pages.splice(pages.indexOf(page), 1); },
      getShapeById(id) { const r = live(id); return r && r.pageId === page.id ? view(id) : null; },
      findShapes(criteria = {}) {
        return [...records.values()]
          .filter((r) => !r.removed && !r.root && r.pageId === page.id)
          .filter((r) => (criteria.name === undefined || r.name === criteria.name)
            && (criteria.type === undefined || (r.type === 'rect' ? 'rectangle' : r.type) === criteria.type))
          .map((r) => view(r.id));
      },
      createFlow(name, board) { const f = { name, startingBoardId: board.id }; page.flows.push(f); return flowView(page, f); },
      removeFlow(fv) { page.flows = page.flows.filter((f) => f !== fv.__raw); },
      addRulerGuide(orientation, value, board) {
        const b = board && recordOf(board);
        return b ? view(b.id).addRulerGuide(orientation, value) : guideView(rulerGuide(page.rulerGuides, orientation, value));
      },
      removeRulerGuide(g) { page.rulerGuides = page.rulerGuides.filter((x) => x !== g?.__raw); },
      async addCommentThread(content, position) {
        note('page.addCommentThread');
        const t = addThread(page, content, position, user, { frameId: frameAt(activePage(), position) });
        if (options.dropNewThreads) page.threads.pop(); // test setup: the write is lost
        await options.onAddThread?.(t);
        return threadView(page, t);
      },
      removeCommentThread(tv) { dropThread(tv.__raw); return Promise.resolve(); },
      async findCommentThreads(c = {}) {
        note('page.findCommentThreads');
        await options.onFindThreads?.();
        // The whole file's threads, whatever page this is. Threads of removed pages disappear with
        // the page (not verified in Penpot).
        return pages.flatMap((p) => p.threads)
          .sort((a, b) => a.seqNumber - b.seqNumber)
          .filter((t) => (c.showResolved ? true : !t.resolved) && (c.onlyYours ? t.owner.id === user.id : true))
          .map((t) => threadView(page, t));
      },
    };
  }

  function flowView(page, f) {
    return {
      __raw: f,
      get page() { return pageView(page); },
      get name() { return f.name; },
      set name(n) { f.name = n; },
      get startingBoard() { return view(f.startingBoardId); },
      set startingBoard(b) { f.startingBoardId = b.id; },
      remove() { page.flows = page.flows.filter((x) => x !== f); },
    };
  }

  function guideView(g) {
    return {
      __raw: g,
      get orientation() { return g.orientation; },
      get position() { return g.position; },
      set position(p) { g.position = p; },
      get board() { return g.board; },
      remove() { g.remove(); },
    };
  }

  // ---------- comments ----------
  let threadSeq = 0;
  function addThread(page, content, position, owner, extra = {}) {
    const t = { seqNumber: ++threadSeq, owner, position, resolved: false, comments: [{ user: owner, date: new Date(clock += 1000), content }], ...extra };
    page.threads.push(t);
    return t;
  }
  /** Id of the deepest board of the page that contains the position. */
  function frameAt(page, position) {
    const depth = (r) => (r.parentId ? 1 + depth(records.get(r.parentId)) : 0);
    const hits = [...records.values()].filter((r) => !r.removed && !r.root && r.pageId === page.id && r.type === 'board'
      && position.x >= r.x && position.x <= r.x + r.width && position.y >= r.y && position.y <= r.y + r.height);
    return hits.sort((a, b) => depth(b) - depth(a))[0]?.id;
  }
  function dropThread(raw) {
    pages.forEach((p) => { p.threads = p.threads.filter((x) => x !== raw); });
  }
  function threadView(page, t) {
    let written; // what this object was told, saved or not
    return {
      __raw: t,
      get seqNumber() { return t.seqNumber; },
      get owner() { return hand(t.owner); },
      get board() {
        if (!t.frameId || t.frameId === ZERO_UUID) return { id: ZERO_UUID, name: 'Root Frame', type: 'board' };
        return live(t.frameId)?.pageId === page.id ? view(t.frameId) : { id: '', name: null, type: null };
      },
      get page() { return pageView(page); }, // the page it was asked from, not the thread's page
      get position() { return hand(t.position); },
      set position(p) { t.position = p; },
      get resolved() { return written ?? t.resolved; },
      set resolved(r) {
        note('thread.resolved');
        written = !!r;
        if (options.ignoreResolve) return; // never saved
        const save = () => { t.resolved = !!r; };
        if (options.resolveDelayMs) setTimeout(save, options.resolveDelayMs);
        else save();
      },
      async findComments() {
        note('thread.findComments');
        commentReads.total += 1;
        commentReads.active += 1;
        commentReads.max = Math.max(commentReads.max, commentReads.active);
        try {
          await options.onFindComments?.(t);
          await Promise.resolve();
          return t.comments.map((c) => ({ ...hand(c), remove() {} }));
        } finally {
          commentReads.active -= 1;
        }
      },
      reply(content) { note('thread.reply'); const c = { user, date: new Date(clock += 1000), content }; t.comments.push(c); return Promise.resolve(c); },
      remove() {
        note('thread.remove');
        if (t.owner.id !== user.id) throw new Error('Only the owner can remove a thread');
        dropThread(t);
      },
    };
  }

  // ---------- library ----------
  const localLibId = 'file-1';
  const colors = [];
  const typographies = [];
  const comps = new Map();
  const sets = new Map();
  const tokenSets = [];
  const themes = [];

  function colorView(c) {
    return new Proxy({}, {
      get(_, k) {
        if (k === 'asFill') return () => ({ fillColor: c.color, fillOpacity: c.opacity ?? 1, fillColorRefId: c.id, fillColorRefFile: localLibId });
        if (k === 'asStroke') return () => ({ strokeColor: c.color, strokeOpacity: c.opacity ?? 1, strokeColorRefId: c.id, strokeColorRefFile: localLibId, strokeWidth: 1, strokeStyle: 'solid', strokeAlignment: 'inner' });
        if (k === 'libraryId' || k === 'fileId') return localLibId;
        if (k === 'remove') return undefined; // the API has no remove for colours
        return hand(c[k]);
      },
      set(_, k, v) { note(`color.${String(k)}`); c[k] = v; return true; },
    });
  }

  function applyTypo(rec, t, fileId) {
    const raw = t.__raw ?? t;
    rec.typographyRefId = raw.id;
    rec.typographyRefFile = fileId;
    rec.fontFamily = raw.fontFamily;
    rec.fontSize = raw.fontSize;
    for (const k of ['fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'textTransform']) if (raw[k] !== undefined) rec[k] = raw[k];
  }

  function typoView(t, libraryId = localLibId) {
    return new Proxy({}, {
      get(_, k) {
        if (k === '__raw') return t;
        if (k === 'libraryId') return libraryId;
        if (k === 'setFont') return (font, variant) => { t.fontFamily = font.fontFamily; t.fontId = font.fontId; if (variant) { t.fontVariantId = variant.fontVariantId; t.fontWeight = variant.fontWeight; t.fontStyle = variant.fontStyle; } };
        if (k === 'applyToText') return (shape) => { const r = recordOf(shape); if (r && writable(r)) applyTypo(r, t, libraryId); };
        if (k === 'applyToTextRange') return (range) => { const r = live(range.__textId); if (r && writable(r)) (r.rangeTypos ??= []).push({ start: range.start, end: range.end, id: t.id }); };
        if (k === 'remove') return undefined;
        return t[k];
      },
      set(_, k, v) { t[k] = v; return true; },
    });
  }

  function splitName(full) {
    const parts = String(full).split('/').map((s) => s.trim()).filter(Boolean);
    return { path: parts.slice(0, -1).join(' / '), name: parts[parts.length - 1] ?? String(full) };
  }

  function compView(c) {
    const set = () => sets.get(c.variantSetId);
    return {
      get id() { return c.id; },
      get libraryId() { return localLibId; },
      get name() { return c.name; },
      set name(n) { c.name = n; },
      get path() { return c.path; },
      set path(p) { c.path = p; },
      get annotation() { return c.annotation; },
      set annotation(a) { c.annotation = a; },
      get variants() { return set() ? variantsView(set()) : null; },
      get variantError() { return c.variantError ?? ''; },
      set variantError(e) { c.variantError = e; },
      get variantProps() { return { ...c.variantProps }; },
      mainInstance() { return view(c.mainId); },
      instance() {
        note('component.instance');
        const main = live(c.mainId);
        const copy = cloneTree(main, null, { componentId: c.id, isMain: false });
        copy.pageId = activePageId;
        attach(copy, live(activePage().rootId));
        // as in Penpot, an instance takes the constraints of where it lands, not those of the main
        Object.assign(copy, { constraintsHorizontal: 'left', constraintsVertical: 'top' });
        selection = [copy.id]; // and it is selected
        return view(copy.id);
      },
      duplicate() { const main = live(c.mainId); const m = cloneTree(main, live(main.parentId), {}); return compView(makeComponent(m, `${c.path ? c.path + ' / ' : ''}${c.name}`)); },
      remove() { note('component.remove'); c.deleted = true; },
      restore() { note('component.restore'); c.deleted = false; },
      isVariant() { return !!c.variantSetId; },
      transformInVariant() { if (!c.variantSetId) createSet([c]); },
      addVariant() { const s = set(); if (s) variantsView(s).addVariant(); },
      setVariantProperty(pos, value) {
        const s = set();
        if (!s || s.properties[pos] === undefined) return;
        c.variantProps[s.properties[pos]] = value;
      },
    };
  }

  function makeComponent(mainRec, fullName) {
    const { path, name } = splitName(fullName ?? mainRec.name);
    const c = { id: nextId('comp'), name, path, annotation: null, mainId: mainRec.id, deleted: false, variantSetId: null, variantProps: {} };
    comps.set(c.id, c);
    mainRec.componentId = c.id;
    mainRec.isMain = true;
    return c;
  }

  function createSet(list) {
    const s = { id: nextId('vset'), properties: [], componentIds: list.map((c) => c.id), containerId: null };
    const segs = list.map((c) => [...(c.path ? c.path.split(' / ') : []), c.name]);
    let common = 0;
    while (segs.every((x) => x.length > common + 1 && x[common] === segs[0][common])) common += 1;
    const setName = segs[0].slice(0, common).join(' / ') || list[0].name;
    const levels = Math.max(...segs.map((x) => x.length - common));
    s.properties = Array.from({ length: levels }, (_, i) => `Property ${i + 1}`);
    list.forEach((c, i) => {
      c.variantSetId = s.id;
      c.variantProps = Object.fromEntries(s.properties.map((p, j) => [p, segs[i][common + j] ?? '']));
      c.path = setName;
    });
    const firstMain = live(list[0].mainId);
    const container = newRecord('board', { name: setName, pageId: firstMain.pageId, variantSetId: s.id });
    attach(container, live(pageById(firstMain.pageId).rootId));
    for (const c of list) attach(live(c.mainId), container);
    s.containerId = container.id;
    sets.set(s.id, s);
    return s;
  }

  function variantsView(s) {
    return {
      get id() { return s.id; },
      get libraryId() { return localLibId; },
      get properties() { return [...s.properties]; },
      currentValues(prop) { return [...new Set(s.componentIds.map((id) => comps.get(id).variantProps[prop] ?? ''))]; },
      removeProperty(pos) { const p = s.properties[pos]; s.properties.splice(pos, 1); s.componentIds.forEach((id) => delete comps.get(id).variantProps[p]); },
      renameProperty(pos, name) {
        const old = s.properties[pos];
        let n = name;
        let k = 1;
        while (s.properties.some((p, i) => p === n && i !== pos)) n = `${name} (${k++})`;
        s.properties[pos] = n;
        s.componentIds.forEach((id) => { const vp = comps.get(id).variantProps; vp[n] = vp[old]; if (n !== old) delete vp[old]; });
      },
      variantComponents() { return s.componentIds.map((id) => compView(comps.get(id))); },
      addVariant() {
        const base = comps.get(s.componentIds[0]);
        const main = live(base.mainId);
        const m = cloneTree(main, live(main.parentId), {});
        const c = makeComponent(m, `${base.path} / ${base.name}`);
        c.variantSetId = s.id;
        c.variantProps = { ...base.variantProps };
        c.path = base.path;
        s.componentIds.push(c.id);
      },
      addProperty() { const p = `Property ${s.properties.length + 1}`; s.properties.push(p); s.componentIds.forEach((id) => { comps.get(id).variantProps[p] = ''; }); },
    };
  }

  const pageById = (id) => pages.find((p) => p.id === id);

  // ---------- tokens ----------
  const pendingTokens = [];
  // a layer that cannot take a property never gets it, and Penpot says nothing
  const takes = (rec, p) => (p === 'fontSize' ? rec.type === 'text'
    : /^(padding|rowGap|columnGap)/.test(p) ? !!(rec.flex || rec.grid)
      : !(rec.type === 'text' && p.startsWith('borderRadius')));
  const SIDES = ['strokeWidth', 'strokeWidthTop', 'strokeWidthRight', 'strokeWidthBottom', 'strokeWidthLeft'];
  function settleTokens() {
    for (const { rec, name, properties } of pendingTokens.splice(0)) {
      const tokens = { ...(rec.tokens ?? {}) };
      for (const p of properties.filter((x) => takes(rec, x))) {
        const off = tokens[p] === name;
        for (const key of p === 'strokeWidth' ? SIDES : [p]) { if (off) delete tokens[key]; else tokens[key] = name; }
        if (p === 'fontSize' && !off) delete tokens.typography;
      }
      // outside an undo block each layer is its own undo step
      if (!history.open) { history.loose += 1; if (options.undo) step(); }
      rec.tokens = tokens;
    }
  }
  function tokenView(set, t) {
    return {
      get id() { return t.id; },
      get name() { return t.name; },
      set name(n) { t.name = n; },
      get type() { return t.type; },
      get value() { return t.value; },
      set value(v) { t.value = v; },
      get description() { return t.description; },
      set description(d) { t.description = d; },
      get resolvedValueString() { return String(t.value); },
      get resolvedValue() { return Number.isFinite(Number(t.value)) ? Number(t.value) : String(t.value); },
      remove() { set.tokens = set.tokens.filter((x) => x !== t); },
      duplicate() { return tokenView(set, { ...t, id: nextId('token') }); },
      applyToShapes() {},
    };
  }
  function setView(set) {
    return {
      get id() { return set.id; },
      get name() { return set.name; },
      set name(n) { set.name = n; },
      get active() { return set.active; },
      set active(a) { set.active = !!a; },
      get tokens() { return set.tokens.map((t) => tokenView(set, t)); },
      toggleActive() { set.active = !set.active; },
      getTokenById(id) { const t = set.tokens.find((x) => x.id === id); return t ? tokenView(set, t) : undefined; },
      addToken({ type, name, value }) {
        if (!TOKEN_TYPES_17.includes(type)) throw new Error(`[PENPOT PLUGIN] Value not valid: ${type}. Code: :type`);
        if (!TOKEN_NAME_RE.test(name)) throw new Error(`[PENPOT PLUGIN] Value not valid: ${name}. Code: :name`);
        const t = { id: nextId('token'), type, name, value, description: '' };
        set.tokens.push(t);
        return tokenView(set, t);
      },
      duplicate() { const copy = { ...set, id: nextId('set'), name: `${set.name} (copy)`, tokens: set.tokens.map((t) => ({ ...t, id: nextId('token') })) }; tokenSets.push(copy); return setView(copy); },
      remove() { tokenSets.splice(tokenSets.indexOf(set), 1); themes.forEach((th) => { th.setIds = th.setIds.filter((s) => s !== set.id); }); },
    };
  }
  function themeView(th) {
    return {
      get id() { return th.id; },
      get externalId() { return undefined; },
      get group() { return th.group; },
      set group(g) { th.group = g; },
      get name() { return th.name; },
      set name(n) { th.name = n; },
      get active() { return th.active; },
      set active(a) { th.active = !!a; },
      toggleActive() { th.active = !th.active; },
      get activeSets() { return th.setIds.map((id) => tokenSets.find((s) => s.id === id)).filter(Boolean).map(setView); },
      addSet(s) { const id = typeof s === 'string' ? s : s.id; if (!th.setIds.includes(id)) th.setIds.push(id); },
      removeSet(s) { const id = typeof s === 'string' ? s : s.id; th.setIds = th.setIds.filter((x) => x !== id); },
      duplicate() { const c = { ...th, id: nextId('theme'), setIds: [...th.setIds] }; themes.push(c); return themeView(c); },
      remove() { themes.splice(themes.indexOf(th), 1); },
    };
  }
  const tokenCatalog = {
    get isEditableTokens() { return options.tokensEditable !== false; },
    get themes() { return themes.map(themeView); },
    get sets() { return tokenSets.map(setView); },
    addTheme({ group, name }) { const th = { id: nextId('theme'), group, name, active: false, setIds: [] }; themes.push(th); return themeView(th); },
    addSet({ name, active = false }) { const s = { id: nextId('set'), name, active, tokens: [] }; tokenSets.push(s); return setView(s); },
    getThemeById(id) { const th = themes.find((t) => t.id === id); return th ? themeView(th) : undefined; },
    getSetById(id) { const s = tokenSets.find((x) => x.id === id); return s ? setView(s) : undefined; },
  };

  const library = {
    get id() { return localLibId; },
    get name() { return 'Local file'; },
    get colors() { return colors.map(colorView); },
    get typographies() { return typographies.map((t) => typoView(t)); },
    get components() {
      const seen = new Set();
      const out = [];
      for (const c of comps.values()) {
        if (c.deleted) continue;
        if (c.variantSetId) { if (seen.has(c.variantSetId)) continue; seen.add(c.variantSetId); }
        out.push(compView(c));
      }
      return out;
    },
    get deletedComponents() { return [...comps.values()].filter((c) => c.deleted).map(compView); },
    get tokens() { return tokenCatalog; },
    createColor() { note('library.createColor'); const c = { id: nextId('color'), name: 'Color', path: '', color: '#000000', opacity: 1 }; colors.push(c); return colorView(c); },
    createTypography() {
      note('library.createTypography');
      const t = { id: nextId('typo'), name: 'Typography', path: '', fontId: 'gfont-roboto', fontFamily: 'Roboto', fontVariantId: 'regular', fontSize: '14', fontWeight: '400', fontStyle: 'normal', lineHeight: '1.2', letterSpacing: '0', textTransform: null };
      typographies.push(t);
      return typoView(t);
    },
    createComponent(shapes) {
      note('library.createComponent');
      const recs = shapes.map(recordOf);
      if (!recs.length || recs.some((r) => !r)) throw new Error('createComponent expects shapes');
      let main = recs[0];
      if (recs.length > 1 || main.type !== 'board') {
        main = newRecord('board', { name: recs[0].name, pageId: recs[0].pageId });
        attach(main, live(recs[0].parentId) ?? live(activePage().rootId));
        recs.forEach((r) => attach(r, main));
      }
      return compView(makeComponent(main, main.name));
    },
  };
  // the text styles of a connected library are given as plain values and get the methods of a style
  const connected = (options.connected ?? []).map((l) => (l.typographies?.length
    ? { ...l, typographies: l.typographies.map((t) => typoView(t, l.id)) } : l));
  const available = options.availableLibraries ?? [{ id: 'lib-shared', name: 'Shared UI', numColors: 3, numComponents: 5, numTypographies: 2 }];

  // ---------- versions ----------
  const versions = [];
  function versionView(v) {
    return {
      get label() { return v.label; },
      set label(l) { v.label = l; },
      get createdBy() { return hand(v.createdBy); },
      get createdAt() { return v.createdAt; },
      get isAutosave() { return v.isAutosave; },
      restore() { note('version.restore'); },
      remove() { note('version.remove'); versions.splice(versions.indexOf(v), 1); return Promise.resolve(); },
      pin() {
        note('version.pin');
        if (!v.isAutosave) return Promise.reject(new Error('Only auto-saved versions can be pinned'));
        v.isAutosave = false;
        return Promise.resolve(versionView(v));
      },
    };
  }
  const addVersion = (label, { autosave = false, by = user } = {}) => {
    const v = { label, createdBy: by, createdAt: new Date(clock += 60000), isAutosave: autosave };
    // unsorted, like findVersions: newest is put in the middle
    versions.splice(Math.floor(versions.length / 2), 0, v);
    return v;
  };

  // ---------- context ----------
  const viewport = { center: { x: 0, y: 0 }, zoom: 1, bounds: { x: 0, y: 0, width: 1000, height: 800 },
    zoomReset() { note('viewport.zoomReset'); viewport.zoom = 1; },
    zoomToFitAll() { note('viewport.zoomToFitAll'); },
    zoomIntoView() { note('viewport.zoomIntoView'); } };

  let selection = [];

  function walk(shapes, fn) {
    for (const s of shapes) {
      const r = recordOf(s);
      if (!r) continue;
      const go = (rec) => { fn(rec); rec.childIds.forEach((c) => { const cr = live(c); if (cr) go(cr); }); };
      go(r);
    }
  }

  const pluginData = new Map();
  // shapes and the file's plugin data; a write to a shape outside a block is not seen as a step of its own
  function step() {
    if (options.undo) history.stack.push({ shapes: new Map([...records].map(([id, r]) => [id, structuredClone(r)])), data: new Map(pluginData) });
  }
  function undo() {
    const was = history.stack.pop();
    if (!was) return false;
    for (const [id, rec] of records) {
      for (const key of Object.keys(rec)) delete rec[key];
      Object.assign(rec, was.shapes.get(id) ?? { id, removed: true, childIds: [] });
    }
    pluginData.clear();
    for (const [k, v] of was.data) pluginData.set(k, v);
    return true;
  }
  const file = {
    get id() { return localLibId; },
    get name() { return 'Test file'; },
    get revn() { return typeof options.revn === 'function' ? options.revn() : 1; },
    get pages() { return pages.filter((p) => !p.removed).map(pageView); },
    export() { note('file.export'); return Promise.reject(new Error('No matching clause: :penpot')); },
    findVersions() { note('file.findVersions'); return Promise.resolve(versions.map(versionView)); },
    saveVersion(label) {
      note('file.saveVersion');
      if (options.failSaveVersion) return Promise.reject(new Error('server error'));
      if (options.realGrid) layout(); // the file is at rest when it is saved
      return Promise.resolve(versionView(addVersion(label)));
    },
    validate() { note('file.validate'); return options.validationErrors ?? []; },
    // `readOnly`: the commit is refused without edit rights, and the value stays as it was
    getSharedPluginData(ns, k) { return pluginData.get(`${ns}/${k}`) ?? null; },
    setSharedPluginData(ns, k, v) { note('file.setSharedPluginData'); if (!history.open) step(); if (!options.readOnly) pluginData.set(`${ns}/${k}`, v); },
    getSharedPluginDataKeys(ns) { return [...pluginData.keys()].filter((k) => k.startsWith(`${ns}/`)).map((k) => k.slice(ns.length + 1)); },
  };

  const penpot = {
    version: '2.20.1-fake',
    get currentPage() { return pageView(activePage()); },
    get currentFile() { return file; },
    get currentUser() { return user; },
    get activeUsers() { return [{ ...user, position: { x: 1, y: 2 }, zoom: 1 }, { ...otherUser, position: { x: 3, y: 4 }, zoom: 2 }]; },
    get root() { return view(activePage().rootId); },
    get selection() { return selection.map(view).filter(Boolean); },
    set selection(list) { note('selection'); selection = (list ?? []).map(recordOf).filter(Boolean).map((r) => r.id); },
    viewport,
    flags,
    theme: 'light',
    history: {
      undoBlockBegin() { if (!history.open) step(); history.begun += 1; history.open += 1; return Symbol('undo'); },
      undoBlockFinish() { history.finished += 1; history.open = Math.max(0, history.open - 1); },
    },
    library: {
      get local() { return library; },
      // As real Penpot: the connected list can hold the open file, and the available one only
      // the libraries that are not connected (SRS-23, seen in 2.20).
      get connected() { return connected.some((c) => c.id === localLibId) ? [...connected] : [library, ...connected]; },
      tokensSource: library,
      availableLibraries() { return Promise.resolve(available.filter((a) => a.id !== localLibId && !connected.some((c) => c.id === a.id))); },
      connectLibrary(id) {
        note('library.connectLibrary');
        const a = available.find((l) => l.id === id);
        if (!a) return Promise.reject(new Error('Library not found'));
        const lib = { id: a.id, name: a.name, colors: [], typographies: [], components: [], deletedComponents: [], tokens: tokenCatalog };
        connected.push(lib);
        return Promise.resolve(lib);
      },
    },
    fonts: {
      get all() { return FONTS.map(fontView); },
      findById(id) { const f = FONTS.find((x) => x.fontId === id); return f ? fontView(f) : null; },
      findByName(n) { const f = FONTS.find((x) => x.name.toLowerCase().includes(String(n).toLowerCase())); return f ? fontView(f) : null; },
      findAllById(id) { return FONTS.filter((x) => x.fontId === id).map(fontView); },
      findAllByName(n) { return FONTS.filter((x) => x.name.toLowerCase().includes(String(n).toLowerCase())).map(fontView); },
    },
    ui: { open() {}, sendMessage(m) { messages.push(m); }, onMessage() {} },
    on(event, cb) {
      if (!listeners.has(event)) listeners.set(event, []);
      listeners.get(event).push(cb);
      const id = Symbol(event);
      listenerIds.set(id, { event, cb });
      return id;
    },
    off(id) {
      const l = listenerIds.get(id);
      if (!l) return;
      listeners.set(l.event, listeners.get(l.event).filter((cb) => cb !== l.cb));
      listenerIds.delete(id);
    },
    createPage() { note('createPage'); return pageView(newPage(`Page ${pages.length + 1}`)); },
    openPage(p) {
      note('openPage');
      const id = typeof p === 'string' ? p : p?.id;
      if (!pageById(id)) return Promise.reject(new Error('page not found'));
      activePageId = id;
      return Promise.resolve();
    },
    openViewer() { note('openViewer'); },
    createRectangle() { return create('rect'); },
    createEllipse() { return create('ellipse'); },
    createBoard() { return create('board'); },
    createPath() { return create('path'); },
    createText(text) { const v = create('text'); recordOf(v).characters = String(text); return v; },
    createShapeFromSvg(svg) { note('createShapeFromSvg'); return typeof svg === 'string' && svg.includes('<svg') ? create('group') : null; },
    createShapeFromSvgWithImages() { throw new Error('not allowed in tests'); },
    group(shapes) {
      const recs = shapes.map(recordOf);
      if (!recs.length || recs.some((r) => !r)) return null;
      const g = newRecord('group', { pageId: recs[0].pageId });
      attach(g, live(recs[0].parentId) ?? live(activePage().rootId));
      recs.forEach((r) => attach(r, g));
      return view(g.id);
    },
    ungroup(g) { const r = recordOf(g); if (!r) return; const parent = live(r.parentId); [...r.childIds].forEach((c) => attach(live(c), parent)); removeRec(r); },
    flatten(shapes) {
      note('flatten');
      return shapes.map(recordOf).filter(Boolean).map((r) => {
        const p = newRecord('path', { name: r.name, pageId: r.pageId, x: r.x, y: r.y });
        attach(p, live(r.parentId));
        removeRec(r);
        return view(p.id);
      });
    },
    createVariantFromComponents(boards) {
      note('createVariantFromComponents');
      const recs = (boards ?? []).map(recordOf);
      if (recs.length < 2 || recs.some((r) => !r || !r.isMain || !r.componentId)) return null;
      if (new Set(recs.map((r) => r.pageId)).size > 1) return null;
      const list = recs.map((r) => comps.get(r.componentId));
      if (list.some((c) => c.variantSetId)) return null;
      const s = createSet(list);
      return view(s.containerId);
    },
    shapesColors(shapes) {
      const map = new Map();
      // as real Penpot: grouped by the raw values (an unset opacity is not 1), and without the link of a library
      // that is not connected
      const known = (file) => !file || file === localLibId || connected.some((c) => c.id === file);
      walk(shapes, (r) => {
        // as real Penpot: the fills of a text are "content", once for each stretch, numbered inside it
        const stretches = r.charFills
          ? r.charFills.filter((f, i) => JSON.stringify(f) !== JSON.stringify(r.charFills[i - 1]))
          : [Array.isArray(r.fills) ? r.fills : []];
        const property = r.type === 'text' ? 'content' : 'fill';
        stretches.flatMap((fills) => fills.map((f, index) => [f, index])).forEach(([f, index]) => {
          if (f.fillColorGradient) {
            const key = JSON.stringify(f.fillColorGradient);
            if (!map.has(key)) map.set(key, { gradient: f.fillColorGradient, opacity: f.fillOpacity ?? 1, shapesInfo: [] });
            map.get(key).shapesInfo.push({ property, index, shapeId: r.id });
          }
          if (!f.fillColor) return;
          const ref = known(f.fillColorRefFile) ? f.fillColorRefId : undefined;
          const key = `${f.fillColor.toUpperCase()}|${f.fillOpacity}|${ref ?? ''}`;
          if (!map.has(key)) map.set(key, { color: f.fillColor, opacity: f.fillOpacity ?? 1, ...(ref ? { id: ref, fileId: f.fillColorRefFile } : {}), shapesInfo: [] });
          map.get(key).shapesInfo.push({ property, index, shapeId: r.id });
        });
        (r.strokes ?? []).forEach((s, index) => {
          if (!s.strokeColor) return;
          const ref = known(s.strokeColorRefFile) ? s.strokeColorRefId : undefined;
          const key = `${s.strokeColor.toUpperCase()}|${s.strokeOpacity}|${ref ?? ''}`;
          if (!map.has(key)) map.set(key, { color: s.strokeColor, opacity: s.strokeOpacity ?? 1, ...(ref ? { id: ref, fileId: s.strokeColorRefFile } : {}), shapesInfo: [] });
          map.get(key).shapesInfo.push({ property: 'stroke', index, shapeId: r.id });
        });
      });
      return hand([...map.values()]);
    },
    replaceColor(shapes, oldColor, newColor) {
      note('replaceColor');
      if (newColor?.id || newColor?.refId) return; // S-6: library colour target does nothing
      const from = String(oldColor?.color ?? '').toUpperCase();
      walk(shapes, (r) => {
        if (!writable(r)) return;
        r.fills = (r.fills ?? []).map((f) => (String(f.fillColor ?? '').toUpperCase() === from ? { ...f, fillColor: newColor.color, fillOpacity: newColor.opacity ?? f.fillOpacity } : f));
        r.strokes = (r.strokes ?? []).map((s) => (String(s.strokeColor ?? '').toUpperCase() === from ? { ...s, strokeColor: newColor.color } : s));
      });
    },
    generateMarkup(shapes, o = {}) { note('generateMarkup'); return o.type === 'svg' ? '<svg></svg>' : shapes.map((s) => `<div class="${s.name}"></div>`).join(''); },
    generateStyle() { note('generateStyle'); return options.bigCss ? 'a{}'.repeat(20000) : '.x { color: red; }'; },
    generateFontFaces() { note('generateFontFaces'); return Promise.resolve('@font-face { font-family: Inter; }'); },
    waitForLayoutUpdate() { if (options.realGrid) layout(); return Promise.resolve(); },
    waitForSave() { return Promise.resolve(); },
    alignHorizontal() {},
    alignVertical() {},
    distributeHorizontal() {},
    distributeVertical() {},
  };

  function fontView(f) {
    const variants = f.weights.flatMap((w) => ['normal', 'italic'].map((style) => ({ name: `${w} ${style}`, fontVariantId: `${w}${style === 'italic' ? 'italic' : ''}`, fontWeight: w, fontStyle: style })));
    return { name: f.name, fontId: f.fontId, fontFamily: f.fontFamily, fontStyle: 'normal', fontVariantId: '400', fontWeight: '400', variants,
      applyToText(text, variant) { const r = recordOf(text); if (r && writable(r)) { r.fontFamily = f.fontFamily; r.fontId = f.fontId; if (variant) { r.fontWeight = variant.fontWeight; r.fontStyle = variant.fontStyle; } } },
      applyToRange() {} };
  }

  function create(type) {
    note(`create:${type}`);
    const rec = newRecord(type, { pageId: activePageId });
    attach(rec, live(activePage().rootId));
    return view(rec.id);
  }

  // initial state: two pages, first one active
  const p1 = newPage('Page 1');
  activePageId = p1.id;
  newPage('Page 2');

  return {
    penpot,
    calls,
    control,
    layout,
    undo,
    history,
    messages,
    flags,
    user,
    otherUser,
    emit(event, arg) { (listeners.get(event) ?? []).forEach((cb) => cb(arg)); },
    pages: () => pages.filter((p) => !p.removed).map((p) => ({ id: p.id, name: p.name })),
    activePageId: () => activePageId,
    setActivePage(id) { activePageId = id; },
    record: (id) => live(id),
    components: () => [...comps.values()],
    variantSets: () => [...sets.values()],
    colorsRaw: colors,
    typographiesRaw: typographies,
    tokenSetsRaw: tokenSets,
    themesRaw: themes,
    versionsRaw: versions,
    addVersion,
    addForeignThread(pageId, content, extra = {}) { return addThread(pageById(pageId), content, { x: 0, y: 0 }, otherUser, extra); },
    commentReads,
    threads: (pageId) => pageById(pageId).threads,
    /** SRS-19 test setup: a record under any parent on any page (use extra for hidden, name, ...) */
    childOf(parentId, type = 'rect', extra = {}) {
      const parent = live(parentId);
      const rec = newRecord(type, { pageId: parent.pageId, ...extra });
      attach(rec, parent);
      return rec.id;
    },
    /** create a shape on a given page without switching (test setup only) */
    shapeOn(pageId, type = 'rect', extra = {}) {
      const rec = newRecord(type, { pageId, ...extra });
      attach(rec, live(pageById(pageId).rootId));
      return rec.id;
    },
  };
}
