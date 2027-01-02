import { asMade } from '../api10/ownShapes';
import { keepOwn } from '../script/protected';
import { TOKEN_TYPES } from '../../types/tokensTypes';
import { fail } from '../api10/common';

// SRS-10 FR-1.3: apply-tokens waits for Penpot to apply, so its undo block holds the change.
const APPLY_POLL_MS = 10;
const APPLY_LIMIT_MS = 3000; // a slow file can take seconds, for one layer too
const MAX_UNCONFIRMED = 20;
let refs = {};

/** plugin.js passes its private setTimeout: hardening deletes the global one. */
export function configureTokenHandlers(deps) {
  refs = deps.refs;
}

// Where shape.tokens uses another name than the tool's attr or its camelCase form
// (Penpot 2.20.2, plugins/tokens.cljs).
const PENPOT_ATTR_NAMES = {
  r1: 'borderRadiusTopLeft', r2: 'borderRadiusTopRight', r3: 'borderRadiusBottomRight', r4: 'borderRadiusBottomLeft',
  p1: 'paddingTop', p2: 'paddingRight', p3: 'paddingBottom', p4: 'paddingLeft',
  m1: 'marginTop', m2: 'marginRight', m3: 'marginBottom', m4: 'marginLeft',
  'font-family': 'fontFamilies',
};

const camelCase = (attr) => String(attr).replace(/-(\w)/g, (_, c) => c.toUpperCase());

/** The token name Penpot reports on a shape for the tool's attr. */
export function appliedTokenName(shape, attr) {
  try {
    const tokens = shape.tokens;
    return tokens?.[attr] ?? tokens?.[PENPOT_ATTR_NAMES[attr] ?? camelCase(attr)];
  } catch {
    return undefined;
  }
}

/**
 * SRS-10 FR-1.8: applyToken removes a token that is already applied, so check first.
 * `sent` is a token sent earlier in the same call that the shape may not show yet.
 */
function applyTokenOnce(shape, token, attr, sent) {
  if ((sent ?? appliedTokenName(shape, attr)) === token.name) return 'already';
  shape.applyToken(token, [attr]);
  return 'applied';
}

/**
 * Polls until every { shape, attr, tokenName } reads back, or the limit passes. Returns the ones
 * that did not, and the time waited. Returns at once when there is no timer.
 */
async function waitForTokens(pairs) {
  const timer = refs.setTimeout ?? globalThis.setTimeout;
  const start = Date.now();
  const missing = (list) => list.filter((p) => appliedTokenName(p.shape, p.attr) !== p.tokenName);
  let pending = missing(pairs);
  while (pending.length && typeof timer === 'function' && Date.now() - start < APPLY_LIMIT_MS) {
    await new Promise((resolve) => { timer(resolve, APPLY_POLL_MS); });
    pending = missing(pending);
  }
  return { pending, waited: Date.now() - start };
}

/** Penpot token names: [a-zA-Z0-9_-][a-zA-Z0-9$_-]*(.[a-zA-Z0-9$_-]+)*. Sanitize spaces and invalid chars. */
function toPenpotTokenName(name) {
  let s = String(name ?? '').trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9_$.-]/g, '')
    .replace(/^-+|-+$/g, '');
  if (!s || !/^[a-zA-Z0-9_-]/.test(s)) return null;
  return s;
}

/**
 * Penpot plugin API 1.7 takes objects: tokens.addSet({ name, active }) and set.addToken({ type, name, value }).
 * Older builds took positional arguments; fall back to those only on a TypeError so a real validation error
 * from Penpot is never masked.
 */
export function addSetCompat(catalog, name, active = true) {
  try {
    return catalog.addSet({ name, active });
  } catch (err) {
    if (!(err instanceof TypeError)) throw err;
    const set = catalog.addSet(name);
    if (active && set && !set.active && typeof set.toggleActive === 'function') set.toggleActive();
    return set;
  }
}

const str = (v) => (v === undefined || v === null ? undefined : String(v));
const dropUndefined = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

/**
 * SRS-10 FR-5.1: the value Penpot's addToken takes (TokenValueString). Strings stay strings
 * (references such as "{brand.primary}" included); numbers become strings; shadows become a list
 * of string-valued layers; typography becomes a string-valued object (API key `fontWeight`);
 * fontFamilies lists stay lists.
 */
export function toTokenValue(type, value) {
  if (typeof value === 'string') return value;
  if (type === 'shadow' && value && typeof value === 'object') {
    const layers = Array.isArray(value) ? value : [value];
    return layers.map((l) => ({
      color: String(l.color ?? ''),
      offsetX: str(l.offsetX ?? 0),
      offsetY: str(l.offsetY ?? 0),
      blur: str(l.blur ?? 0),
      spread: str(l.spread ?? 0),
      inset: String(!!l.inset),
    }));
  }
  if (type === 'typography' && value && typeof value === 'object' && !Array.isArray(value)) {
    return dropUndefined({
      fontFamilies: Array.isArray(value.fontFamilies) ? value.fontFamilies.map(String) : str(value.fontFamilies),
      fontSizes: str(value.fontSizes),
      fontWeight: str(value.fontWeight ?? value.fontWeights),
      lineHeight: str(value.lineHeight),
      letterSpacing: str(value.letterSpacing),
      textCase: str(value.textCase),
      textDecoration: str(value.textDecoration),
    });
  }
  if (Array.isArray(value)) return value.map(String);
  return String(value);
}

export function addTokenCompat(set, type, name, value) {
  const v = toTokenValue(type, value);
  try {
    return set.addToken({ type, name, value: v });
  } catch (err) {
    if (!(err instanceof TypeError)) throw err;
    return set.addToken(type, name, value);
  }
}

/**
 * SRS-10 FR-5.6: token write tools refuse when the file's tokens come from another library.
 * Returns the refusal message, or null when tokens can be edited.
 */
export function tokensNotEditable() {
  const lib = penpot.library;
  const catalog = lib?.local?.tokens;
  if (!catalog || catalog.isEditableTokens !== false) return null;
  const source = lib.tokensSource;
  const name = source && source.id !== lib.local?.id ? source.name : 'another library';
  return `Tokens in this file come from the library "${name}". Edit them there.`;
}

const refuse = (message) => ({ success: false, message, payload: { error: message, notEditable: true } });

function setDescription(tokenProxy, description) {
  if (description === undefined || !tokenProxy) return;
  try {
    tokenProxy.description = description;
  } catch {
    // older Penpot builds have no description: keep the token
  }
}

export function handleCreateTokensSet(payload) {
  const { name, tokens: tokenList } = payload || {};

  try {
    const tokens = penpot.library?.local?.tokens;
    if (!tokens) {
      throw new Error('Tokens API not available. Design tokens may be disabled in this Penpot instance.');
    }

    const setName = typeof name === 'string' ? name : String(name ?? '');
    if (!setName) {
      throw new Error('Set name is required');
    }
    const locked = tokensNotEditable();
    if (locked) return refuse(locked);

    const nameTaken = Array.from(tokens.sets ?? []).some((s) => s.name === setName);
    // Inactive sets do not affect shapes or references, so new sets are active unless activate === false.
    const setProxy = addSetCompat(tokens, setName, payload?.activate !== false);
    const tokenErrors = [];
    let tokensCreated = 0;

    for (const token of tokenList) {
      const type = String(token.type ?? '').trim();
      if (!Object.values(TOKEN_TYPES).includes(type)) {
        tokenErrors.push({ token: token.name, reason: `Type "${token.type}" is not supported` });
        continue;
      }
      const penpotName = toPenpotTokenName(token.name);
      if (!penpotName) {
        tokenErrors.push({ token: token.name, reason: 'Token name must be alphanumeric with optional hyphens, underscores and dots (e.g. brand.primary)' });
        continue;
      }
      try {
        setDescription(addTokenCompat(setProxy, type, penpotName, token.value), token.description);
        tokensCreated += 1;
      } catch (err) {
        tokenErrors.push({ token: token.name, reason: err?.message || String(err) });
      }
    }

    // FR-1.8: read back what Penpot kept
    const kept = tokens.getSetById?.(setProxy.id) ?? setProxy;
    const keptList = kept?.tokens;
    const keptCount = keptList ? Array.from(keptList).length : tokensCreated; // no list: cannot read back
    const made = asMade(nameTaken ? [] : [setProxy.id, ...Array.from(keptList ?? [], (t) => t.id)]); // SRS-38
    if (keptCount < tokensCreated) {
      return {
        success: false,
        message: `Penpot did not apply ${tokensCreated - keptCount} of the ${tokensCreated} tokens in set "${setName}".`,
        payload: { error: 'read-back mismatch', readBack: true, setId: setProxy.id, tokensKept: keptCount, ...made },
      };
    }

    const message = tokenErrors.length > 0
      ? `Set "${setName}" created with ${tokensCreated} token(s). ${tokenErrors.length} skipped.`
      : `Set "${setName}" created with ${tokensCreated} token(s).`;

    return {
      success: true,
      message,
      payload: {
        setId: setProxy.id,
        setName,
        tokensCreated,
        ...(tokenErrors.length > 0 && { tokenErrors }),
        ...made,
      },
    };
  } catch (error) {
    return {
      success: false,
      message: `createTokensSet failed: ${error instanceof Error ? error.message : String(error)}`,
      payload: {
        error: error instanceof Error ? error.message : String(error),
      },
    };
  }
}

/**
 * Applies design token assignments to a single shape.
 * Resolves token names across all sets (active first). Skips assignments for tokens not found.
 *
 * @param {object} shape - Penpot shape (proxy)
 * @param {Array<{ tokenName: string, attr: string }>} assignments - Token assignments
 * @returns {{ applied: number, errors: Array<{ tokenName?: string, attr?: string, reason: string }> }}
 */
export function applyTokensToShape(shape, assignments) {
  const result = { applied: 0, errors: [] };

  if (!shape || !Array.isArray(assignments) || assignments.length === 0) {
    return result;
  }

  const tokensCatalog = penpot.library?.local?.tokens;
  if (!tokensCatalog) {
    result.errors.push({ reason: 'Tokens API not available.' });
    return result;
  }

  const allSets = Array.from(tokensCatalog.sets);
  const activeSets = allSets.filter(s => s.active);
  const inactiveSets = allSets.filter(s => !s.active);
  const orderedSets = [...activeSets, ...inactiveSets];

  const tokenCache = new Map();
  function findToken(tokenName) {
    if (tokenCache.has(tokenName)) return tokenCache.get(tokenName);
    for (const set of orderedSets) {
      const tokens = Array.from(set.tokens);
      const match = tokens.find(t => t.name === tokenName);
      if (match) {
        tokenCache.set(tokenName, match);
        return match;
      }
    }
    tokenCache.set(tokenName, null);
    return null;
  }

  for (const { tokenName, attr } of assignments) {
    const tokenProxy = findToken(tokenName);
    if (!tokenProxy) {
      result.errors.push({ tokenName, attr, reason: `Token "${tokenName}" not found in any set` });
      continue;
    }
    try {
      applyTokenOnce(shape, tokenProxy, attr);
      result.applied += 1;
    } catch (err) {
      result.errors.push({ tokenName, attr, reason: err?.message || String(err) });
    }
  }

  return result;
}

export async function handleApplyTokens(payload) {
  const { shapeIds, assignments } = payload || {};

  try {
    const tokensCatalog = penpot.library?.local?.tokens;
    if (!tokensCatalog) {
      throw new Error('Tokens API not available.');
    }

    const allSets = Array.from(tokensCatalog.sets);
    const activeSets = allSets.filter(s => s.active);
    const inactiveSets = allSets.filter(s => !s.active);
    const orderedSets = [...activeSets, ...inactiveSets];

    const page = penpot.currentPage;
    const shapeProxies = [...new Set(shapeIds)]
      .map(id => page.getShapeById(id))
      .filter(Boolean);

    if (shapeProxies.length === 0) {
      throw new Error('None of the provided shapeIds were found on the current page.');
    }

    const tokenCache = new Map();
    function findToken(tokenName) {
      if (tokenCache.has(tokenName)) return tokenCache.get(tokenName);
      for (const set of orderedSets) {
        const tokens = Array.from(set.tokens);
        const match = tokens.find(t => t.name === tokenName);
        if (match) {
          tokenCache.set(tokenName, match);
          return match;
        }
      }
      tokenCache.set(tokenName, null);
      return null;
    }

    // The same assignment twice in one call could remove what the first one applied.
    const unique = [...new Map(assignments.map((a) => [JSON.stringify([a.tokenName, a.attr]), a])).values()];

    const results = [];
    const sent = new Map(); // shape and attr to what was last sent, for the wait below
    let alreadyApplied = 0;
    for (const { tokenName, attr } of unique) {
      const tokenProxy = findToken(tokenName);
      if (!tokenProxy) {
        results.push({ tokenName, attr, applied: false, reason: `Token "${tokenName}" not found in any set` });
        continue;
      }
      try {
        for (const shape of shapeProxies) {
          const key = JSON.stringify([shape.id, attr]);
          if (applyTokenOnce(shape, tokenProxy, attr, sent.get(key)?.tokenName) === 'already') alreadyApplied += 1;
          else sent.set(key, { shape, attr, tokenName: tokenProxy.name });
        }
        results.push({ tokenName, attr, applied: true });
      } catch (err) {
        results.push({ tokenName, attr, applied: false, reason: err?.message || String(err) });
      }
    }

    const { pending, waited } = await waitForTokens([...sent.values()]);

    // FR-1.8: an assignment counts only when every layer it was sent to reads it back.
    const notConfirmed = new Set(pending.map((p) => JSON.stringify([p.tokenName, p.attr])));
    const applied = results.filter(r => r.applied && !notConfirmed.has(JSON.stringify([r.tokenName, r.attr]))).length;
    const failed = results.filter(r => !r.applied);
    const confirmed = sent.size - pending.length;
    const details = {
      applied,
      total: unique.length,
      shapesFound: shapeProxies.length,
      alreadyApplied,
      confirmed,
      ...(pending.length > 0 && {
        unconfirmed: pending.slice(0, MAX_UNCONFIRMED).map((p) => ({ shapeId: p.shape.id, tokenName: p.tokenName, attr: p.attr })),
      }),
      ...(failed.length > 0 && { errors: failed }),
    };
    if (pending.length && !confirmed && !alreadyApplied) {
      const unknown = `Penpot had not confirmed the tokens after ${waited} ms (0 of ${sent.size}). They may still be applied: check with get-current-page before trying again.`;
      return fail(unknown, { readBack: true, ...details });
    }

    let message = `Applied ${applied}/${unique.length} token(s) to ${shapeProxies.length} shape(s).`;
    if (alreadyApplied) message += ` ${alreadyApplied} ${alreadyApplied === 1 ? 'was' : 'were'} already applied.`;
    if (pending.length) message += ` Penpot had not confirmed ${pending.length} of ${sent.size} after ${waited} ms. ${pending.length === 1 ? 'It' : 'They'} may still be applied: check with get-current-page before trying again.`;

    return { success: true, message, payload: details };
  } catch (error) {
    return {
      success: false,
      message: `applyTokens failed: ${error instanceof Error ? error.message : String(error)}`,
      payload: { error: error instanceof Error ? error.message : String(error) },
    };
  }
}

export function handleGetTokensSets(library = penpot.library?.local) {
  try {
    const tokensCatalog = library?.tokens;
    if (!tokensCatalog) {
      throw new Error('Tokens API not available.');
    }

    const allSets = Array.from(tokensCatalog.sets);
    const sets = allSets.map(set => {
      const tokens = Array.from(set.tokens).map(t => ({
        id: t.id,
        name: t.name,
        type: t.type,
        value: t.value,
        ...(t.description ? { description: t.description } : {}),
        // SRS-10 FR-5.3: the value after references are resolved
        ...(t.resolvedValueString !== undefined && t.resolvedValueString !== t.value ? { resolvedValue: t.resolvedValueString } : {}),
      }));
      return {
        setId: set.id,
        name: set.name,
        active: !!set.active,
        tokens,
      };
    });
    // SRS-10 FR-5.3: themes and whether tokens can be edited here
    const themes = Array.from(tokensCatalog.themes ?? []).map((th) => ({
      id: th.id,
      group: th.group,
      name: th.name,
      active: !!th.active,
      setIds: Array.from(th.activeSets ?? []).map((s) => s.id),
    }));
    const isEditable = tokensCatalog.isEditableTokens !== false;

    return {
      success: true,
      message: `Found ${sets.length} token set(s) and ${themes.length} theme(s).${isEditable ? '' : ' ' + tokensNotEditable()}`,
      payload: { sets, themes, isEditable },
    };
  } catch (error) {
    return {
      success: false,
      message: `getTokensSets failed: ${error instanceof Error ? error.message : String(error)}`,
      payload: { error: error instanceof Error ? error.message : String(error) },
    };
  }
}

export function handleRemoveTokensSet(payload) {
  const { setId } = payload || {};

  try {
    const tokensCatalog = penpot.library?.local?.tokens;
    if (!tokensCatalog) {
      throw new Error('Tokens API not available.');
    }

    const locked = tokensNotEditable();
    if (locked) return refuse(locked);

    const allSets = Array.from(tokensCatalog.sets);
    const targetSet = allSets.find(s => s.id === setId);
    if (!targetSet) {
      throw new Error(`Token set not found (setId: ${setId || 'n/a'}).`);
    }

    const setName = targetSet.name;
    targetSet.remove();
    if (Array.from(tokensCatalog.sets).some((s) => s.id === setId)) {
      return { success: false, message: `Penpot did not apply removing set "${setName}".`, payload: { error: 'read-back mismatch', readBack: true } };
    }

    return {
      success: true,
      message: `Set "${setName}" removed.`,
      payload: { setId, setName },
    };
  } catch (error) {
    return {
      success: false,
      message: `removeTokensSet failed: ${error instanceof Error ? error.message : String(error)}`,
      payload: { error: error instanceof Error ? error.message : String(error) },
    };
  }
}

export function handleModifyTokensSet(payload) {
  const { setId, tokensToModify = [], tokensToRemove = [] } = payload || {};

  try {
    const tokensCatalog = penpot.library?.local?.tokens;
    if (!tokensCatalog) {
      throw new Error('Tokens API not available.');
    }

    const locked = tokensNotEditable();
    if (locked) return refuse(locked);

    const allSets = Array.from(tokensCatalog.sets);
    const targetSet = allSets.find(s => s.id === setId);
    if (!targetSet) {
      throw new Error(`Token set not found (setId: ${setId || 'n/a'}).`);
    }

    const getTokens = () => Array.from(targetSet.tokens);
    const results = { modified: [], removed: [], created: [], errors: [] };
    const made = []; // SRS-38: ids of the tokens that are new under a name that was not there

    for (const tokenName of tokensToRemove) {
      const tokens = getTokens();
      const tokenProxy = tokens.find(t => t.name === tokenName);
      if (!tokenProxy) {
        results.errors.push({ tokenName, action: 'remove', reason: `Token "${tokenName}" not found` });
        continue;
      }
      try {
        tokenProxy.remove();
        results.removed.push(tokenName);
      } catch (err) {
        results.errors.push({ tokenName, action: 'remove', reason: err?.message || String(err) });
      }
    }

    for (const mod of tokensToModify) {
      const { name, newName, type, value, description } = mod;
      const tokens = getTokens();
      const existing = tokens.find(t => t.name === name);

      if (!existing) {
        if (!type || value === undefined) {
          results.errors.push({ tokenName: name, action: 'create', reason: 'type and value are required to create a new token' });
          continue;
        }
        try {
          const nameTaken = tokens.some((t) => t.name === (newName || name));
          const token = addTokenCompat(targetSet, type, newName || name, value);
          if (!nameTaken) made.push(token?.id);
          setDescription(token, description);
          results.created.push(newName || name);
        } catch (err) {
          results.errors.push({ tokenName: name, action: 'create', reason: err?.message || String(err) });
        }
        continue;
      }

      const needsRecreate = value !== undefined || type !== undefined;
      if (needsRecreate) {
        const finalType = type || existing.type;
        const finalValue = value !== undefined ? value : existing.value;
        const finalName = newName || existing.name;
        const finalDescription = description !== undefined ? description : (existing.description || undefined);
        // a token that already has the new name stays, so its presence says nothing about this one
        const taken = finalName !== existing.name && tokens.some((t) => t.name === finalName);
        let old;
        try {
          const kept = { id: existing.id, type: existing.type, name: existing.name, value: existing.value, description: existing.description || undefined };
          existing.remove();
          old = kept;
          const token = addTokenCompat(targetSet, finalType, finalName, finalValue);
          keepOwn(kept.id, token);
          setDescription(token, finalDescription);
          results.modified.push(finalName);
        } catch (err) {
          let reason = err?.message || String(err);
          // SRS-38 FR-3.5: a value that cannot be set must not cost the token
          if (old && (taken || !getTokens().some((t) => t.name === finalName))) {
            try {
              const token = addTokenCompat(targetSet, old.type, old.name, old.value);
              keepOwn(old.id, token);
              setDescription(token, old.description);
              reason += '. The token keeps its old value';
            } catch {
              reason += '. The token is gone; undo brings it back';
            }
          }
          results.errors.push({ tokenName: name, action: 'modify', reason });
        }
      } else if (newName || description !== undefined) {
        try {
          if (newName) existing.name = newName;
          setDescription(existing, description);
          results.modified.push(newName || name);
        } catch (err) {
          results.errors.push({ tokenName: name, action: 'rename', reason: err?.message || String(err) });
        }
      } else {
        results.errors.push({ tokenName: name, action: 'modify', reason: 'No changes specified' });
      }
    }

    const summary = [
      results.modified.length > 0 && `${results.modified.length} modified`,
      results.created.length > 0 && `${results.created.length} created`,
      results.removed.length > 0 && `${results.removed.length} removed`,
      results.errors.length > 0 && `${results.errors.length} error(s)`,
    ].filter(Boolean).join(', ');

    return {
      success: true,
      message: `Set "${targetSet.name}": ${summary || 'no changes'}.`,
      payload: {
        setId,
        setName: targetSet.name,
        ...results,
        ...asMade(made.filter(Boolean)),
      },
    };
  } catch (error) {
    return {
      success: false,
      message: `modifyTokensSet failed: ${error instanceof Error ? error.message : String(error)}`,
      payload: { error: error instanceof Error ? error.message : String(error) },
    };
  }
}

export function handleActivateTokensSet(payload) {
  const { setId, setName, exclusive = false } = payload || {};

  try {
    const tokens = penpot.library?.local?.tokens;
    if (!tokens) {
      throw new Error('Tokens API not available.');
    }
    const locked = tokensNotEditable();
    if (locked) return refuse(locked);

    const allSets = Array.from(tokens.sets);
    const targetSet = setId
      ? allSets.find(s => s.id === setId)
      : allSets.find(s => s.name === setName);

    if (!targetSet) {
      throw new Error(`Token set not found (setId: ${setId || 'n/a'}, setName: ${setName || 'n/a'}).`);
    }

    const deactivated = [];
    if (exclusive) {
      for (const s of allSets) {
        if (s.id !== targetSet.id && s.active) {
          s.active = false;
          deactivated.push(s.name);
        }
      }
    }

    targetSet.active = true;

    const exclusiveNote = deactivated.length > 0
      ? ` Deactivated ${deactivated.length} other set(s): ${deactivated.join(', ')}.`
      : '';

    return {
      success: true,
      message: `Set "${targetSet.name}" activated.${exclusiveNote}`,
      payload: { setName: targetSet.name, setId: targetSet.id, active: true, deactivated },
    };
  } catch (error) {
    return {
      success: false,
      message: `activateTokensSet failed: ${error instanceof Error ? error.message : String(error)}`,
      payload: { error: error instanceof Error ? error.message : String(error) },
    };
  }
}
