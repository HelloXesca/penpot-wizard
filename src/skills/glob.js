/**
 * Glob patterns for the skill file system (SRS-8 FR-6.3): `*`, `**`, `?` and `{a,b}`.
 * `*` and `?` never match `/`; `**` matches any number of folders (including none).
 */

const MAX_PATTERN = 200;

function escapeRe(ch) {
  return /[\\^$.*+?()[\]{}|/]/.test(ch) ? `\\${ch}` : ch;
}

/** Expands `{a,b}` (nested allowed) into a regex alternation. */
function translate(p) {
  let out = '';
  let depth = 0;
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === '*') {
      if (p[i + 1] === '*') {
        // `**/` → zero or more folders; a trailing `**` → anything
        if (p[i + 2] === '/') {
          out += '(?:[^/]+/)*';
          i += 2;
        } else {
          out += '.*';
          i += 1;
        }
      } else out += '[^/]*';
    } else if (c === '?') out += '[^/]';
    else if (c === '{') {
      depth++;
      out += '(?:';
    } else if (c === '}' && depth > 0) {
      depth--;
      out += ')';
    } else if (c === ',' && depth > 0) out += '|';
    else out += escapeRe(c);
  }
  if (depth !== 0) throw new Error('Unbalanced { } in the pattern');
  return out;
}

/**
 * @param {string} pattern
 * @returns {RegExp} anchored regex for a full path
 * @throws on an invalid or too long pattern
 */
export function globToRegExp(pattern) {
  const p = String(pattern ?? '');
  if (!p) throw new Error('The pattern is empty');
  if (p.length > MAX_PATTERN) throw new Error(`The pattern may have at most ${MAX_PATTERN} characters`);
  return new RegExp(`^${translate(p)}$`);
}

/** Makes a pattern absolute: patterns not starting with `/` are relative to `/skills/`. */
export function absolutePattern(pattern) {
  const p = String(pattern ?? '').trim();
  return p.startsWith('/') ? p : `/skills/${p}`;
}
