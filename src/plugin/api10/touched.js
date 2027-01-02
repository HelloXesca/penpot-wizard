// SRS-15 FR-21.2, S-7, AC-24: which shapes the agent created or changed in this turn. Every write
// request that passes the gate (panel tools and script api.* calls) is recorded here, and the
// raw `penpot` writes of a script come through guardedPenpot's onWrite hook. A change the user
// makes by hand is never recorded: it does not pass the gate.
//
// The panel reads the result with GET_TURN_CHANGES (handleTurnChanges) to decide which beauty
// findings may go to the agent. Dependency-free except pp(); plugin realm (SES): no forbidden
// tokens, Date.now() only.
import { resetDsBaseline, takeDsBaseline } from '../dsReads';
import { pp } from './common';
import { noteDetach } from './detached';

const CAP = 3000; // ids per set
const MAX_TARGETS = 100;
const MAX_CHILDREN = 300;
const MAX_LOOKUPS = 200;
const MAX_REASONS = 8;

const fresh = () => ({
  active: false,
  turnId: null,
  rootTurnId: null, // the turn of the user's message; its review turn keeps it
  changed: new Set(), // ids a request changed
  created: new Set(), // ids a request created (and their new descendants)
  parents: new Set(), // direct parents of changed, created and removed shapes
  seen: new Set(), // ids the raw-script hook has looked at
  global: false, // an imprecise path ran (component main, tokens, library, restore, page)
  reasons: [],
  overflow: false,
  health: false, // SRS-25 FR-6.7: a health rule is wanted, so a baseline is taken before the first asset write
  baselined: false,
});

let t = fresh();

// One space-separated list of query types per kind. c creates, x removes or unwraps, m modifies,
// g changes something outside one shape (flag only, not widened, A-5), n changes no shape, or is the user's own
// move (SRS-25): the panel sends it, so it is never the agent's.
const KINDS = {
  c: 'DRAW_SHAPE ADD_IMAGE CREATE_SHAPE_FROM_SVG IMPORT_SVG CREATE_GROUP CONVERT_SHAPES_TO_BOARD CONVERT_SHAPES_TO_COMPONENT CREATE_COMPONENT CLONE_SHAPE PLACE_COMPONENT DUPLICATE_COMPONENT RESTORE_COMPONENT CREATE_VARIANT_SET CREATE_MASK',
  cx: 'CREATE_BOOLEAN FLATTEN_SHAPES SCREEN_BOARDS',
  x: 'DELETE_SHAPE UNGROUP_SHAPE REMOVE_MASK',
  m: 'APPLY_FIX PLAN_WRITE MODIFY_SHAPE MODIFY_BOARD MODIFY_TEXT_RANGE ROTATE_SHAPE ALIGN_SHAPES DISTRIBUTE_SHAPES BRING_TO_FRONT_SHAPE BRING_FORWARD_SHAPE SEND_TO_BACK_SHAPE SEND_BACKWARD_SHAPE APPLY_TOKENS APPLY_TYPOGRAPHY REPLACE_COLOR PROMOTE_TO_LIBRARY SWITCH_VARIANT MANAGE_INSTANCE ADD_INTERACTION REMOVE_INTERACTION MODIFY_INTERACTION CREATE_FLOW REMOVE_FLOW MODIFY_FLOW',
  g: 'MODIFY_COMPONENT MODIFY_VARIANT_SET DELETE_COMPONENT CREATE_TOKENS_SET MODIFY_TOKENS_SET ACTIVATE_TOKENS_SET REMOVE_TOKENS_SET DUPLICATE_TOKENS_SET SET_TOKENS_SOURCE CREATE_TOKEN_THEME MODIFY_TOKEN_THEME ACTIVATE_TOKEN_THEME DELETE_TOKEN_THEME MODIFY_LIBRARY_COLOR MODIFY_LIBRARY_TYPOGRAPHY CREATE_DESIGN_SYSTEM RESTORE_VERSION MODIFY_PAGE',
  n: 'CREATE_PAGE DELETE_PAGE SET_RULER_GUIDES COMMENT_ISSUES CONNECT_LIBRARY CREATE_LIBRARY_COLORS CREATE_LIBRARY_TYPOGRAPHIES SAVE_DS_HOME MOVE_BOARD MOVE_UNIT MOVE_MEND MOVE_BACK',
};
const KIND_OF = {};
for (const [k, list] of Object.entries(KINDS)) for (const ty of list.split(' ')) KIND_OF[ty] = k;

/** The kind letters of a query type, or undefined when it is not classified. */
export const kindOf = (type) => KIND_OF[type];

// the writes of a component, variant set, library colour or text style, token, token set, theme or design system
const ASSET_WRITE = /^(CREATE|MODIFY|DELETE|RESTORE|DUPLICATE|REMOVE|ACTIVATE)_(COMPONENT|VARIANT_SET|LIBRARY_|TOKEN|DESIGN_)|^(PROMOTE_TO_LIBRARY|SET_TOKENS_SOURCE|CONVERT_SHAPES_TO_COMPONENT)$/;
// the same for a raw write of a script: what is in this file's library, and the calls that make a component
const SCRIPT_ASSET_PATH = /^penpot\.library\.local\b/;
const SCRIPT_ASSET_CALL = /^(createComponent|createVariantFromComponents|combineAsVariants|transformInVariant)$/;

function takeBaseline() {
  if (!t.health || t.baselined) return;
  t.baselined = true; // once: a second read would hold what the turn wrote
  takeDsBaseline();
}

const ID_KEYS = ['shapeId', 'parentId', 'boardId', 'groupId'];
const ID_LIST_KEYS = ['shapeIds'];
// Result payload keys that name shapes the request created or changed. Never parentId.
const RESULT_ID_KEYS = ['id', 'shapeId', 'groupId', 'boardId'];
const RESULT_LIST_KEYS = ['shapeIds', 'changedShapeIds', 'createdShapeIds'];

/** Shape ids a write payload targets (top level and `params`). */
function targetsOf(payload, skipParent = false) {
  const ids = [];
  for (const src of [payload, payload?.params]) {
    if (!src || typeof src !== 'object') continue;
    for (const k of ID_KEYS) if (typeof src[k] === 'string' && src[k] && !(skipParent && k === 'parentId')) ids.push(src[k]);
    for (const k of ID_LIST_KEYS) if (Array.isArray(src[k])) ids.push(...src[k].filter((x) => typeof x === 'string' && x));
  }
  return [...new Set(ids)].slice(0, MAX_TARGETS);
}

/** Ids named in a result payload: objects and arrays to depth 4, at most 500 nodes. */
export function collectIds(payload) {
  const out = new Set();
  let nodes = 0;
  const walk = (v, depth) => {
    if (nodes >= 500 || depth > 4 || v === null || typeof v !== 'object') return;
    nodes += 1;
    if (Array.isArray(v)) {
      for (const x of v) walk(x, depth + 1);
      return;
    }
    for (const k of RESULT_ID_KEYS) if (typeof v[k] === 'string' && v[k]) out.add(v[k]);
    for (const k of RESULT_LIST_KEYS) {
      if (Array.isArray(v[k])) for (const x of v[k]) if (typeof x === 'string' && x) out.add(x);
    }
    for (const x of Object.values(v)) walk(x, depth + 1);
  };
  walk(payload, 0);
  return [...out];
}

function add(set, id) {
  if (typeof id !== 'string' || !id || set.has(id)) return;
  if (set.size >= CAP) {
    t.overflow = true;
    return;
  }
  set.add(id);
}

function reason(why) {
  t.global = true;
  if (t.reasons.length < MAX_REASONS && !t.reasons.includes(why)) t.reasons.push(why);
}

const shapeOf = (id) => {
  try {
    return pp()?.currentPage?.getShapeById(id) ?? null;
  } catch {
    return null;
  }
};

const childIdsOf = (shape) => {
  try {
    return Array.from(shape?.children ?? []).map((c) => c?.id).filter((x) => typeof x === 'string').slice(0, MAX_CHILDREN);
  } catch {
    return [];
  }
};

function parentIdOf(shape) {
  try {
    return shape?.parent?.id ?? null;
  } catch {
    return null;
  }
}

/** Breadth first, at most MAX_CHILDREN descendants; skips ids in `skip`. */
function descendantIds(shape, skip) {
  const out = [];
  const queue = [shape];
  while (queue.length && out.length < MAX_CHILDREN) {
    const s = queue.shift();
    let kids = [];
    try {
      kids = Array.from(s?.children ?? []);
    } catch {
      kids = [];
    }
    for (const c of kids) {
      if (!c || typeof c.id !== 'string' || skip.has(c.id)) continue;
      out.push(c.id);
      queue.push(c);
      if (out.length >= MAX_CHILDREN) break;
    }
  }
  return out;
}

// ---------------------------------------------------------------- turn lifecycle

/**
 * TURN_BEGIN. A review turn (`review: true` and the same rootTurnId) keeps what the user's turn
 * recorded. The panel makes rootTurnId unique per session, so a reloaded panel never inherits old ids.
 */
export function beginTouched({ turnId = null, rootTurnId = null, review = false, health = false } = {}) {
  if (review === true && rootTurnId != null && rootTurnId === t.rootTurnId) {
    t.active = true;
    t.turnId = turnId;
    t.health = health;
    return;
  }
  t = fresh();
  resetDsBaseline();
  t.health = health;
  t.active = true;
  t.turnId = turnId;
  t.rootTurnId = rootTurnId ?? turnId;
}

/** TURN_END. The sets stay readable until the next turn begins. */
export function endTouched() {
  t.active = false;
}

/** Tests only. */
export function resetTouched() {
  t = fresh();
}

// ---------------------------------------------------------------- the gate hooks

/**
 * Called by the gate before the handler. Returns null when nothing is to be recorded, otherwise
 * what must be read before the request changes the page (parents, children).
 */
export function beforeRequest(type, payload, meta = {}) {
  if (!t.active || payload?.fromPanel === true) return null;
  if (ASSET_WRITE.test(type)) takeBaseline();
  let kind = KIND_OF[type];
  if (kind === 'n') return null;
  if (!kind) {
    // not classified: still tracked when the gate says it writes (the AC-24 test keeps the table complete)
    if (!(meta.pageWrite || meta.undo || meta.destructive)) return null;
    kind = 'm';
  }
  const pre = { kind, parents: [], children: [] };
  for (const id of targetsOf(payload, kind.includes('c'))) {
    const s = shapeOf(id);
    if (!s) continue;
    const p = parentIdOf(s);
    if (p) pre.parents.push(p);
    if (kind.includes('x')) pre.children.push(...childIdsOf(s));
  }
  return pre;
}

/** Called after the handler and the undo block. Never throws. */
export function afterRequest(type, payload, result, pre) {
  try {
    if (!pre || !t.active) return;
    const targets = targetsOf(payload, pre.kind.includes('c'));
    for (const id of targets) add(t.changed, id);
    for (const id of pre.parents) add(t.parents, id);
    for (const id of pre.children) add(t.changed, id);
    if (pre.kind.includes('g')) reason(type);
    if (!result?.success) return;
    const own = new Set(targets);
    let looked = 0;
    for (const id of collectIds(result.payload)) {
      if (looked >= MAX_LOOKUPS) break;
      looked += 1;
      const s = shapeOf(id);
      if (!s) continue;
      if (pre.kind.includes('c') && !own.has(id)) {
        add(t.created, id);
        add(t.parents, parentIdOf(s));
        for (const d of descendantIds(s, own)) add(t.created, d);
      } else {
        add(t.changed, id);
      }
    }
  } catch {
    // tracking must never break a tool call
  }
}

// ---------------------------------------------------------------- raw script writes

const NOT_PAGE = /^penpot\.(selection|viewport|flags|ui)\b/;

/** guardedPenpot's onWrite hook: a raw `penpot` write by a script. Never throws. */
export function noteScriptWrite(info) {
  try {
    const { owner, key, args, path } = info ?? {};
    if (key === 'detach' && owner) noteDetach(owner);
    if (!t.active) return;
    // as(Fill) and apply(ToText) use an asset and write none
    if ((SCRIPT_ASSET_PATH.test(path) && !/^(as|apply)/.test(key)) || SCRIPT_ASSET_CALL.test(key)) takeBaseline();
    const mark = (shape) => {
      const id = shape?.id;
      if (typeof id !== 'string' || !id) return;
      add(t.changed, id);
      if (t.seen.has(id)) return;
      if (t.seen.size < CAP) t.seen.add(id);
      add(t.parents, parentIdOf(shape));
      try {
        if (shape.isComponentMainInstance?.()) reason('script:main');
      } catch {
        // ignore
      }
    };
    if (owner && typeof owner.id === 'string') mark(owner);
    const unwraps = key === 'ungroup' || key === 'flatten' || key === 'createBoolean';
    const visit = (v, depth) => {
      if (!v || typeof v !== 'object' || depth > 2) return;
      if (Array.isArray(v)) {
        for (const x of v.slice(0, MAX_TARGETS)) visit(x, depth + 1);
        return;
      }
      if (typeof v.id === 'string' && typeof v.type === 'string') {
        mark(v);
        if (unwraps) for (const c of childIdsOf(v)) add(t.changed, c);
      }
    };
    for (const a of args ?? []) visit(a, 0);
    if (!owner && typeof path === 'string' && path.includes('.') && !NOT_PAGE.test(path)) {
      // a write that belongs to no shape (library, tokens, page): flag only
      reason('script:' + path.split('.')[1]);
    }
  } catch {
    // tracking must never break a script
  }
}

/** A script's created shapes (ledger plus the before/after diff). */
export function noteScriptCreated(ids) {
  try {
    if (!t.active) return;
    for (const id of ids ?? []) add(t.created, id);
  } catch {
    // ignore
  }
}

/** SRS-42 FR-1.6: what tools and scripts of this turn made. */
export const turnCreated = () => t.created;

// ---------------------------------------------------------------- GET_TURN_CHANGES

export function handleTurnChanges() {
  const payload = {
    rootTurnId: t.rootTurnId,
    active: t.active,
    pageId: pp()?.currentPage?.id ?? null,
    changedIds: [...t.changed],
    createdIds: [...t.created],
    parentIds: [...t.parents],
    global: t.global,
    reasons: [...t.reasons],
    overflow: t.overflow,
  };
  return { success: true, message: `${payload.changedIds.length} changed, ${payload.createdIds.length} created`, payload };
}
