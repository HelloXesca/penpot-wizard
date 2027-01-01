// SRS-38: what an agent deletes only after asking. No imports (the guard uses it), no tokens SES rejects.

const LIMIT = 2000;
const TOOLS = { layer: 'delete-shape', component: 'delete-component', 'token set': 'remove-tokens-set', 'token theme': 'delete-token-theme', token: 'modify-tokens-set', page: 'delete-page' };
let refused = [];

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

/** Notes a refused deletion and gives its message (FR-2.1). */
export function refusal(kind, name, why = '') {
  const tool = TOOLS[kind];
  if (!refused.some((r) => r.kind === kind && r.name === name)) refused.push({ kind, name, tool: tool ?? null });
  return `The ${kind} "${name}" was not deleted${why}. ${tool ? `Only ${tool} can do it, and the user is asked first.` : 'No tool can do this; the user can do it in Penpot.'}`;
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
    const s = globalThis.penpot?.currentPage?.getShapeById(p.shapeId);
    const found = s && originalsIn(s);
    return found && (found.over || found.list.length) ? refusal('layer', s.name, holds(found)) : null;
  }
  if (type === 'MODIFY_TOKENS_SET' && p?.tokensToRemove?.length) {
    return p.tokensToRemove.map((name) => refusal('token', name)).join(' ');
  }
  return null;
}
