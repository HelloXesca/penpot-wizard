// SRS-38: what an agent deletes only after asking. No imports (the guard uses it), no tokens SES rejects.

const LIMIT = 2000;
const TOOLS = {
  layer: ['delete-shape', 'shapeId'], component: ['delete-component', 'componentId'], 'token set': ['remove-tokens-set', 'setId'],
  'token theme': ['delete-token-theme', 'themeId'], token: ['modify-tokens-set', 'setId'], page: ['delete-page', 'pageId'],
};
let refused = [];
// FR-1.4: the ids of what this run made, by a raw call or by api.*
let own = new Set();

export const isOwn = (id) => own.has(id);
export const resetOwn = () => { own = new Set(); };

const localTokens = () => globalThis.penpot?.library?.local?.tokens;

// [id, what else names it, or null] of everything in the library that a run can make
function libraryItems() {
  const items = Array.from(globalThis.penpot?.library?.local?.components ?? [], (c) => [c.id, null]);
  for (const s of Array.from(localTokens()?.sets ?? [])) {
    items.push([s.id, `set ${s.name}`]);
    for (const t of Array.from(s.tokens ?? [])) items.push([t.id, `token ${s.id} ${t.name}`]);
  }
  for (const h of Array.from(localTokens()?.themes ?? [])) items.push([h.id, `theme ${h.group} ${h.name}`]);
  return items;
}

/**
 * Call before something that may make things; the function it gives back, called after, adds what is new to the
 * run's own. Not new: a name that stood for something of the user's. A component made from `layers` that are or
 * hold an original of the user's is not own either: removing its layer would cost that original.
 */
export function watchMade(layers = []) {
  try {
    const taken = layers.some((s) => {
      const found = s && originalsIn(s);
      return !!found && (found.over || found.list.some((c) => !own.has(c.id)));
    });
    const before = libraryItems();
    const ids = new Set(before.map(([id]) => id));
    const keys = new Map(before.filter(([, key]) => key).map(([id, key]) => [key, id]));
    return () => {
      try {
        for (const [id, key] of libraryItems()) {
          if (ids.has(id) || (key ? keys.has(key) && !own.has(keys.get(key)) : taken)) continue;
          own.add(id);
        }
      } catch {
        // what cannot be read is not own
      }
    };
  } catch {
    return () => {};
  }
}

/** The components whose original is `shape` or lies under it. Past LIMIT layers it counts as holding one (D-26-2). */
export function originalsIn(shape) {
  const list = [];
  const todo = [shape];
  let n = 0;
  while (todo.length && n < LIMIT) {
    const s = todo.pop();
    n += 1;
    if (s.isComponentHead?.()) {
      const c = s.component();
      if (c && c.mainInstance()?.id === s.id) list.push({ id: c.id, name: c.name });
    }
    todo.push(...(s.children ?? []));
  }
  return { list, over: todo.length > 0 };
}

/** FR-1.3: 'layer' and the other kinds a script may remove (true), a protected kind, or 'object' when unknown. */
export function kindOf(o) {
  if ('resize' in o) return 'layer';
  if ('rowGap' in o || 'trigger' in o || 'startingBoard' in o || ('orientation' in o && 'position' in o)) return true;
  if ('mainInstance' in o) return 'component';
  if ('addToken' in o) return 'token set';
  if ('activeSets' in o) return 'token theme';
  if ('applyToShapes' in o) return 'token';
  return 'findShapes' in o ? 'page' : 'object';
}

/** Notes a refused deletion and gives its message (FR-2.1): which tool to call, with which id. */
export function refusal(kind, id, name, why = '') {
  const [tool, param] = TOOLS[kind] ?? [];
  if (!refused.some((r) => r.kind === kind && r.id === id)) refused.push({ kind, id, name, tool: tool ?? null });
  const head = `The ${kind} "${name}" was not deleted${why}.`;
  if (!tool) return `${head} No tool can do this; the user can do it in Penpot.`;
  let args = `${param} "${id}"`;
  if (kind === 'token') {
    const set = Array.from(localTokens()?.sets ?? []).find((s) => Array.from(s.tokens ?? []).some((t) => t.id === id));
    args = `setId "${set?.id}" and tokensToRemove ["${name}"]`;
  }
  return `${head} Call the tool ${tool} itself, not in a script, with ${args}. The user is asked first. If you do not have this tool, say so in your answer.`;
}

export function takeRefused() {
  const list = refused;
  refused = [];
  return list;
}

export const holds = ({ list, over }) => (over ? ', as it has too many layers to check for originals'
  : `, as it holds the original of ${list.map((c) => `"${c.name}"`).join(', ')}`);

/** FR-3.1: the tool requests that wait for the card. Only the card adds `approved`. */
export function deletionRefusal(type, p) {
  if (p?.approved === true) return null;
  if (type === 'DELETE_SHAPE') {
    const shape = globalThis.penpot?.currentPage?.getShapeById(p.shapeId);
    const found = shape && originalsIn(shape);
    if (!found || (!found.over && found.list.every((c) => own.has(c.id)))) return null;
    return refusal('layer', shape.id, shape.name, holds(found));
  }
  if (type === 'MODIFY_TOKENS_SET' && p?.tokensToRemove?.length) {
    // only tokens that are there; the handler says "not found" for the others
    const here = Array.from(Array.from(localTokens()?.sets ?? []).find((s) => s.id === p.setId)?.tokens ?? []);
    const kept = p.tokensToRemove.map((name) => here.find((t) => t.name === name)).filter((t) => t && !own.has(t.id));
    return kept.length ? kept.map((t) => refusal('token', t.id, t.name)).join(' ') : null;
  }
  return null;
}
