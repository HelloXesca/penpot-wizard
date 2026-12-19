/**
 * SRS-8 FR-1.1: the small YAML subset used in SKILL.md frontmatter.
 *
 * Supported: one `key: value` per line; plain, "double" or 'single' quoted values; `>` and `|`
 * block values (with optional `-` or `+`); blank lines and `#` comment lines.
 * Refused, with the line number: lists, nested maps, flow collections, anchors and aliases, tab
 * indentation, duplicate keys, lines that are not `key: value`.
 */

const KEY_RE = /^([A-Za-z0-9_-]+):(?:\s(.*)|)$/;

/** Normalise line ends and drop a leading BOM. */
export function normalizeText(text) {
  return String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

function unquoteDouble(raw, lineNo, errors) {
  // raw starts with " ; find the closing quote that is not escaped.
  let out = '';
  for (let i = 1; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === '\\') {
      const next = raw[i + 1];
      const map = { n: '\n', t: '\t', '"': '"', '\\': '\\', '/': '/' };
      if (next in map) {
        out += map[next];
        i += 1;
        continue;
      }
      errors.push({ line: lineNo, message: `unsupported escape "\\${next ?? ''}" in a quoted value` });
      return null;
    }
    if (ch === '"') {
      const rest = raw.slice(i + 1).trim();
      if (rest && !rest.startsWith('#')) {
        errors.push({ line: lineNo, message: 'unexpected text after a quoted value' });
        return null;
      }
      return out;
    }
    out += ch;
  }
  errors.push({ line: lineNo, message: 'a quoted value is not closed' });
  return null;
}

function unquoteSingle(raw, lineNo, errors) {
  let out = '';
  for (let i = 1; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === "'") {
      if (raw[i + 1] === "'") {
        out += "'";
        i += 1;
        continue;
      }
      const rest = raw.slice(i + 1).trim();
      if (rest && !rest.startsWith('#')) {
        errors.push({ line: lineNo, message: 'unexpected text after a quoted value' });
        return null;
      }
      return out;
    }
    out += ch;
  }
  errors.push({ line: lineNo, message: 'a quoted value is not closed' });
  return null;
}

function plainValue(raw, lineNo, errors) {
  const v = raw.trim();
  if (v.startsWith('[') || v.startsWith('{')) {
    errors.push({ line: lineNo, message: 'lists and maps are not supported here' });
    return null;
  }
  if (v.startsWith('&') || v.startsWith('*')) {
    errors.push({ line: lineNo, message: 'anchors and aliases are not supported here' });
    return null;
  }
  if (v.startsWith('- ') || v === '-') {
    errors.push({ line: lineNo, message: 'lists are not supported here' });
    return null;
  }
  // Strip a trailing comment ("value # note"), as YAML does for plain scalars.
  const hash = v.search(/\s#/);
  return hash >= 0 ? v.slice(0, hash).trimEnd() : v;
}

/** Joins block lines for `>` (folded) or `|` (literal), then applies chomping. */
function blockValue(style, chomp, lines) {
  let text;
  if (style === '|') {
    text = lines.join('\n');
  } else {
    // Folded: single newlines become spaces; blank lines stay as newlines.
    text = '';
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (line === '') {
        text += '\n';
      } else {
        const prev = i > 0 ? lines[i - 1] : null;
        text += (prev !== null && prev !== '' ? ' ' : '') + line;
      }
    }
  }
  if (chomp === '-') return text.replace(/\n+$/, '');
  if (chomp === '+') return text + '\n';
  return text.replace(/\n+$/, '') + '\n';
}

/**
 * Splits a SKILL.md into frontmatter fields and body.
 * @returns {{ ok: boolean, data: Record<string,string>, body: string, errors: {line:number,message:string}[], hasFrontmatter: boolean }}
 *   `line` is 1-based in the SKILL.md as given (after line-end normalisation).
 */
export function parseFrontmatter(rawText) {
  const text = normalizeText(rawText);
  const lines = text.split('\n');
  const errors = [];
  const data = {};

  if (lines[0] !== '---') {
    return { ok: false, data, body: text, errors: [{ line: 1, message: 'SKILL.md must start with a "---" line (frontmatter)' }], hasFrontmatter: false };
  }
  const end = lines.findIndex((l, i) => i > 0 && (l === '---' || l === '...'));
  if (end < 0) {
    return { ok: false, data, body: '', errors: [{ line: 1, message: 'the frontmatter is not closed with a "---" line' }], hasFrontmatter: true };
  }

  let i = 1;
  while (i < end) {
    const lineNo = i + 1;
    const line = lines[i];
    if (line.trim() === '' || line.trimStart().startsWith('#')) {
      i += 1;
      continue;
    }
    if (/^\t/.test(line) || /^ *\t/.test(line)) {
      errors.push({ line: lineNo, message: 'tabs used for indentation are not supported here' });
      i += 1;
      continue;
    }
    if (/^\s/.test(line)) {
      errors.push({ line: lineNo, message: 'nested maps are not supported here' });
      i += 1;
      continue;
    }
    if (/^-(\s|$)/.test(line)) {
      errors.push({ line: lineNo, message: 'lists are not supported here' });
      i += 1;
      continue;
    }
    const m = line.match(KEY_RE);
    if (!m) {
      errors.push({ line: lineNo, message: 'expected "key: value"' });
      i += 1;
      continue;
    }
    const key = m[1];
    const rawValue = m[2] ?? '';
    if (Object.prototype.hasOwnProperty.call(data, key)) {
      errors.push({ line: lineNo, message: `"${key}" appears twice` });
    }
    const trimmed = rawValue.trim();
    const block = trimmed.match(/^([>|])([+-]?)\s*(#.*)?$/);
    if (block) {
      const collected = [];
      let j = i + 1;
      let indent = null;
      while (j < end) {
        const l = lines[j];
        if (l.trim() === '') {
          collected.push('');
          j += 1;
          continue;
        }
        if (/^\t/.test(l)) {
          errors.push({ line: j + 1, message: 'tabs used for indentation are not supported here' });
          j += 1;
          continue;
        }
        const lead = l.match(/^ */)[0].length;
        if (lead === 0) break;
        if (indent === null) indent = lead;
        if (lead < indent) break;
        collected.push(l.slice(indent));
        j += 1;
      }
      // Trailing blank lines belong to the chomping, not to the next key.
      data[key] = blockValue(block[1], block[2], collected);
      i = j;
      continue;
    }
    if (trimmed === '') {
      // `key:` with nothing after it: a nested map or list would follow on indented lines.
      const next = lines[i + 1];
      if (i + 1 < end && next !== undefined && /^\s+\S/.test(next)) {
        const isList = /^\s+-(\s|$)/.test(next);
        errors.push({ line: i + 2, message: isList ? 'lists are not supported here' : 'nested maps are not supported here' });
        // Skip the indented lines that belong to it.
        let j = i + 1;
        while (j < end && (/^\s/.test(lines[j]) || lines[j] === '')) j += 1;
        i = j;
        continue;
      }
      data[key] = '';
      i += 1;
      continue;
    }
    let value;
    if (trimmed.startsWith('"')) value = unquoteDouble(trimmed, lineNo, errors);
    else if (trimmed.startsWith("'")) value = unquoteSingle(trimmed, lineNo, errors);
    else value = plainValue(trimmed, lineNo, errors);
    if (value !== null) data[key] = value;
    i += 1;
  }

  const body = lines.slice(end + 1).join('\n');
  return { ok: errors.length === 0, data, body, errors, hasFrontmatter: true };
}
