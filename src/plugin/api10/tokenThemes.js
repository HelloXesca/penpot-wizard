// SRS-10 FR-5.4 to FR-5.7: token themes, set duplication, tokens source.
// Quint: G_THEME_EXCLUSIVE, inv_oneThemePerGroup, inv_activeThemesExist.
import { asMade } from './ownShapes';
import { API10_QUERY_TYPES as Q } from './queryTypes';
import { connectedLibraries, fail, notApplied, ok, pp } from './common';
import { tokensNotEditable } from '../drawHandlers/tokenHandlers';

const catalog = () => pp()?.library?.local?.tokens ?? null;

const themeOut = (th) => ({
  id: th.id,
  group: th.group,
  name: th.name,
  active: !!th.active,
  setIds: Array.from(th.activeSets ?? []).map((s) => s.id),
});

/** Common start: the catalog, or a refusal (no tokens API, tokens not editable). */
export function editableCatalog() {
  const c = catalog();
  if (!c) return { error: fail('Tokens API not available.') };
  const locked = tokensNotEditable();
  if (locked) return { error: fail(locked, { notEditable: true }) };
  return { c };
}

// Penpot's own theme, which holds the sets that are on while no theme is: nothing here reads or changes it by id
const HIDDEN_THEME_ID = '00000000-0000-0000-0000-000000000000';

export function findTheme(c, themeId) {
  if (themeId === HIDDEN_THEME_ID) return null;
  return c.getThemeById?.(themeId) ?? Array.from(c.themes ?? []).find((t) => t.id === themeId) ?? null;
}

export const setById = (c, id) => c.getSetById?.(id) ?? Array.from(c.sets ?? []).find((s) => s.id === id) ?? null;

/**
 * FR-5.4: activating a theme turns off the other themes of its group, as Penpot's Tokens panel
 * does. Returns the names of the themes turned off.
 */
function activateInGroup(c, theme) {
  const off = [];
  for (const other of Array.from(c.themes ?? [])) {
    if (other.id !== theme.id && other.group === theme.group && other.active) {
      other.active = false;
      off.push(other.name);
    }
  }
  theme.active = true;
  return off;
}

function groupMismatch(c, theme) {
  const fresh = findTheme(c, theme.id);
  if (!fresh?.active) return `activating theme "${theme.name}"`;
  const still = Array.from(c.themes ?? []).filter((t) => t.id !== theme.id && t.group === theme.group && t.active);
  return still.length ? `turning off theme "${still[0].name}" in group "${theme.group}"` : null;
}

export function handleCreateTokenTheme(payload) {
  const { group = '', name, setIds = [], activate = false } = payload ?? {};
  const { c, error } = editableCatalog();
  if (error) return error;
  const problems = [];
  if (!name) problems.push('A theme name is required.');
  const missing = setIds.filter((id) => !setById(c, id));
  if (missing.length) problems.push(`Token sets not found: ${missing.join(', ')}. Use get-tokens-sets.`);
  if (Array.from(c.themes ?? []).some((t) => t.group === group && t.name === name)) {
    problems.push(`Group "${group}" already has a theme named "${name}".`);
  }
  if (problems.length) return fail(problems.join(' '), { problems });

  const theme = c.addTheme({ group, name });
  for (const id of setIds) theme.addSet(setById(c, id));
  const off = activate ? activateInGroup(c, theme) : [];

  const after = findTheme(c, theme.id);
  if (!after) return notApplied(`the theme "${name}"`);
  const out = themeOut(after);
  const lost = setIds.filter((id) => !out.setIds.includes(id));
  if (lost.length) return notApplied(`adding sets ${lost.join(', ')} to theme "${name}"`, { theme: out });
  if (activate) {
    const m = groupMismatch(c, after);
    if (m) return notApplied(m, { theme: out });
  }
  return ok(`Theme "${name}" created${activate ? ' and activated' : ''}.${off.length ? ` Turned off: ${off.join(', ')}.` : ''}`, { theme: out, deactivated: off, ...asMade([theme.id]) });
}

export function handleModifyTokenTheme(payload) {
  const { themeId, name, group, addSetIds = [], removeSetIds = [] } = payload ?? {};
  const { c, error } = editableCatalog();
  if (error) return error;
  const theme = findTheme(c, themeId);
  if (!theme) return fail(`Theme ${themeId} not found. Use get-tokens-sets to list themes.`);
  const missing = addSetIds.filter((id) => !setById(c, id));
  if (missing.length) return fail(`Token sets not found: ${missing.join(', ')}. Use get-tokens-sets.`);

  if (name !== undefined) theme.name = name;
  if (group !== undefined) theme.group = group;
  for (const id of addSetIds) theme.addSet(setById(c, id));
  for (const id of removeSetIds) theme.removeSet(id);

  const out = themeOut(findTheme(c, themeId));
  if (name !== undefined && out.name !== name) return notApplied(`the theme name "${name}"`, { theme: out });
  if (group !== undefined && out.group !== group) return notApplied(`the theme group "${group}"`, { theme: out });
  if (addSetIds.some((id) => !out.setIds.includes(id)) || removeSetIds.some((id) => out.setIds.includes(id))) {
    return notApplied('the theme\'s set changes', { theme: out });
  }
  return ok(`Theme "${out.name}" updated.`, { theme: out });
}

export function handleActivateTokenTheme(payload) {
  const { themeId, active = true } = payload ?? {};
  const { c, error } = editableCatalog();
  if (error) return error;
  const theme = findTheme(c, themeId);
  if (!theme) return fail(`Theme ${themeId} not found. Use get-tokens-sets to list themes.`);
  let off = [];
  if (active) off = activateInGroup(c, theme);
  else theme.active = false;
  const after = findTheme(c, themeId);
  if (active) {
    const m = groupMismatch(c, after);
    if (m) return notApplied(m, { theme: themeOut(after) });
  } else if (after.active) {
    return notApplied(`turning off theme "${theme.name}"`);
  }
  return ok(`Theme "${theme.name}" ${active ? 'activated' : 'turned off'}.${off.length ? ` Turned off: ${off.join(', ')}.` : ''}`, {
    theme: themeOut(after),
    deactivated: off,
  });
}

export function handleDeleteTokenTheme(payload) {
  const { themeId } = payload ?? {};
  const { c, error } = editableCatalog();
  if (error) return error;
  const theme = findTheme(c, themeId);
  if (!theme) return fail(`Theme ${themeId} not found. Use get-tokens-sets to list themes.`);
  const name = theme.name;
  theme.remove();
  if (findTheme(c, themeId)) return notApplied(`deleting theme "${name}"`);
  return ok(`Theme "${name}" deleted. Its token sets were kept.`, { themeId, name });
}

export function handleDuplicateTokensSet(payload) {
  const { setId, name } = payload ?? {};
  const { c, error } = editableCatalog();
  if (error) return error;
  const set = setById(c, setId);
  if (!set) return fail(`Token set ${setId} not found. Use get-tokens-sets.`);
  if (name && Array.from(c.sets ?? []).some((s) => s.name === name)) return fail(`A token set named "${name}" already exists.`);
  const copy = set.duplicate();
  if (!copy) return notApplied(`duplicating set "${set.name}"`);
  if (name) copy.name = name;
  const after = setById(c, copy.id);
  if (!after) return notApplied(`duplicating set "${set.name}"`);
  if (name && after.name !== name) return notApplied(`the set name "${name}"`, { setId: copy.id });
  return ok(`Set "${set.name}" duplicated as "${after.name}".`, {
    setId: after.id,
    name: after.name,
    tokens: Array.from(after.tokens ?? []).length,
    ...asMade([after.id, ...Array.from(after.tokens ?? [], (x) => x.id)]),
  });
}

/** FR-5.7: which library the file's tokens come from (the file itself or a connected library). */
export function handleSetTokensSource(payload) {
  const { libraryId } = payload ?? {};
  const lib = pp()?.library;
  if (!lib) return fail('Library API not available.');
  const candidates = [lib.local, ...connectedLibraries()].filter(Boolean);
  const target = candidates.find((l) => l.id === libraryId);
  if (!target) {
    return fail(`Library ${libraryId} is not this file or a connected library. Connect it first with connect-library.`);
  }
  lib.tokensSource = target;
  if (lib.tokensSource?.id !== libraryId) return notApplied(`using "${target.name}" as the tokens source`);
  return ok(`Tokens now come from "${target.name}".`, { libraryId, name: target.name, isLocal: target.id === lib.local?.id });
}

export const tokenThemeHandlers = {
  [Q.CREATE_TOKEN_THEME]: { run: handleCreateTokenTheme, gate: { undo: true } },
  [Q.MODIFY_TOKEN_THEME]: { run: handleModifyTokenTheme, gate: { undo: true } },
  [Q.ACTIVATE_TOKEN_THEME]: { run: handleActivateTokenTheme, gate: { undo: true } },
  [Q.DELETE_TOKEN_THEME]: { run: handleDeleteTokenTheme, gate: { undo: true, destructive: true, operation: 'delete-token-theme' } },
  [Q.DUPLICATE_TOKENS_SET]: { run: handleDuplicateTokensSet, gate: { undo: true } },
  [Q.SET_TOKENS_SOURCE]: { run: handleSetTokensSource, gate: { undo: true } },
};
