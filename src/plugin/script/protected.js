// SRS-38: what an agent deletes only after asking. No imports (the guard uses it), no tokens SES rejects.

const LIMIT = 2000;
const TOOLS = {
  layer: ['delete-shape', 'shapeId'], component: ['delete-component', 'componentId'], 'token set': ['remove-tokens-set', 'setId'],
  'token theme': ['delete-token-theme', 'themeId'], token: ['modify-tokens-set', 'setId'], page: ['delete-page', 'pageId'],
};
let refused = [];
// FR-1.4: the ids of what the live run made, by a raw call or by api.*. Outside a run there is no list.
let own = null;

export const isOwn = (id) => !!own?.has(id);
export const beginOwn = () => { own = new Set(); };
export const endOwn = () => { own = null; };
/** Taken when a call starts: what it made is noted only while that run is still the live one. */
export const ownList = () => own;
export const addOwn = (ids, list = own) => {
  if (list && list === own) for (const id of ids ?? []) if (id) list.add(id);
};
/** A token made again is the run's own when the one it replaces was. */
export const keepOwn = (before, made) => { if (isOwn(before)) addOwn([made?.id]); };

const localTokens = () => globalThis.penpot?.library?.local?.tokens;

/** Do these layers hold an original of the user? A component made from them is not the run's own. */
export const holdsUsers = (layers) => layers.some((s) => {
  const found = s && usersIn(s);
  return !!found && (found.over || found.list.length > 0);
});

/** The originals the script did not make that would go with `shape`; `over` when not all can be checked. */
export function usersIn(shape) {
  try {
    const { list, over } = originalsIn(shape);
    return { list: list.filter((c) => !isOwn(c.id)), over };
  } catch {
    return { list: [], over: true };
  }
}

/** FR-1.2: Penpot takes a detach or flatten of an original, and then takes back all the script did. */
export function unmaking(done, shapes, below = false) {
  const why = shapes.flatMap((s) => {
    if (!s) return [];
    const { list, over } = originalsIn(s, below ? LIMIT : 1);
    for (const c of list) refusal('component', c.id, c.name);
    if (list.length) return [`"${s.name}" was not ${done}: it is or holds the original of the component ${list.map((c) => `"${c.name}"`).join(', ')}.`];
    return below && over ? [`"${s.name}" was not ${done}: it has too many layers to check for originals.`] : [];
  });
  return why.length ? `${why.join(' ')} Penpot would take such a change back. Use a copy of the component instead.` : null;
}

/**
 * A raw call that makes library items: call this before it, and what it gives back after it, with the result.
 * Own is only what that result names, and nothing under a name that was there.
 */
export function rawCall(key, self, args) {
  const named = (list, is) => Array.from(list ?? []).some(is);
  const mine = own;
  const note = (ids) => addOwn(ids, mine);
  if (key === 'createComponent') {
    const taken = holdsUsers([].concat(args[0] ?? []));
    return (made) => { if (!taken) note([made?.id]); };
  }
  if (key === 'addVariant') {
    // gives nothing back: what the set has more, right after the call
    const set = () => (self.variantComponents ? self : self.variants);
    if (!set()) return null; // a plain component: Penpot answers for itself
    const list = () => Array.from(set().variantComponents(), (c) => c.id);
    const before = list();
    return () => note(list().filter((id) => !before.includes(id)));
  }
  const arg = args[0];
  if (key === 'addSet' && named(localTokens()?.sets, (s) => s.name === (arg?.name ?? arg))) return null;
  if (key === 'addToken' && named(self.tokens, (t) => t.name === (arg?.name ?? args[1]))) return null;
  if (key === 'addTheme' && named(localTokens()?.themes, (h) => h.name === (arg?.name ?? args[1]) && h.group === (arg?.group ?? arg))) return null;
  if (!/^(addSet|addTheme|addToken|duplicate)$/.test(key)) return null;
  return (made) => note([made?.id, ...Array.from(made?.tokens ?? [], (t) => t.id)]);
}

/** The components whose original is `shape` or lies under it. Past LIMIT layers it counts as holding one (D-26-2). */
export function originalsIn(shape, limit = LIMIT) {
  const list = [];
  const todo = [shape];
  let n = 0;
  while (todo.length && n < limit) {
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
  return `${head} Call the tool ${tool} itself, not in a script, with ${args}. The user is asked first. If you do not have this tool, pass the job, with the name and the id, to an agent that has it, if you can call one; only otherwise say so in your answer.`;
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
  // no card helps here, so `approved` does not either
  if (type === 'FLATTEN_SHAPES') {
    return unmaking('flattened', [].concat(p?.shapeIds ?? []).map((id) => globalThis.penpot?.currentPage?.getShapeById(id)), true);
  }
  if (p?.approved === true) return null;
  if (type === 'DELETE_SHAPE') {
    const shape = globalThis.penpot?.currentPage?.getShapeById(p.shapeId);
    const found = shape && originalsIn(shape);
    if (!found || (!found.over && found.list.every((c) => isOwn(c.id)))) return null;
    return refusal('layer', shape.id, shape.name, holds(found));
  }
  if (type === 'MODIFY_TOKENS_SET' && p?.tokensToRemove?.length) {
    // only tokens that are there; the handler says "not found" for the others
    const here = Array.from(Array.from(localTokens()?.sets ?? []).find((s) => s.id === p.setId)?.tokens ?? []);
    const kept = here.filter((t) => p.tokensToRemove.includes(t.name) && !isOwn(t.id));
    return kept.length ? kept.map((t) => refusal('token', t.id, t.name)).join(' ') : null;
  }
  return null;
}
