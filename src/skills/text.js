/**
 * SRS-8 FR-8.3 to FR-8.5: checks and escaping for skill text.
 */

// Zero-width, bidi controls and other format characters that are invisible when rendered.
// \p{Cf} covers every format character, including the Tag block (U+E0000-U+E007F) used for
// "ASCII smuggling": text that renders as nothing but that models read as instructions.
// Also listed: line/paragraph separators, the combining grapheme joiner, Hangul fillers,
// text variation selectors (U+FE00-U+FE0E) and the supplementary selectors
// (U+E0100-U+E01EF), which can carry hidden bytes after a visible character.
// U+FE0F (emoji presentation) is handled apart: one after an emoji is normal.
const INVISIBLE_CHARS = [
  '\\p{Cf}', '\\u00AD', '\\u034F', '\\u061C', '\\u115F', '\\u1160', '\\u180E', '\\u200B-\\u200F',
  '\\u2028', '\\u2029', '\\u202A-\\u202E', '\\u2060-\\u2064', '\\u2066-\\u2069', '\\u3164', '\\uFEFF',
  '\\uFFA0', '\\uFE00-\\uFE0E', '\\u{E0000}-\\u{E007F}', '\\u{E0100}-\\u{E01EF}',
].join('');
// Two or more variation selectors in a row (including U+FE0F) carry data, not presentation.
const SELECTOR_RUN = '[\\uFE00-\\uFE0F\\u{E0100}-\\u{E01EF}]{2,}';
// Control characters other than tab, line feed and carriage return.
const CONTROL_CHARS = '\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F';

// The class lists variation selectors on purpose: finding them is the point (PYA VULN-002).
// eslint-disable-next-line no-misleading-character-class
const INVISIBLE_RE = new RegExp(`${SELECTOR_RUN}|[${INVISIBLE_CHARS}]`, 'gu');
const CONTROL_RE = new RegExp(`[${CONTROL_CHARS}]`, 'g');
// The class lists variation selectors on purpose: finding them is the point (PYA VULN-002).
// eslint-disable-next-line no-misleading-character-class
const INVISIBLE_OR_CONTROL_TEST = new RegExp(`${SELECTOR_RUN}|[${INVISIBLE_CHARS}${CONTROL_CHARS}]`, 'u');

/**
 * Removes invisible and control characters (keeping tab, line feed and carriage return,
 * and a single U+FE0F after an emoji) before skill text is placed in a prompt (FR-8.4).
 */
export function stripInvisible(text) {
  return String(text ?? '').replace(INVISIBLE_RE, '').replace(CONTROL_RE, '');
}

/** True when `text` has a control or invisible character (FR-8.4). */
export function hasInvisibleOrControl(text) {
  return INVISIBLE_OR_CONTROL_TEST.test(String(text ?? ''));
}

const codePoint = (s) =>
  Array.from(s, (ch) => 'U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')).join(' ');

/** Every invisible or control character, with its 1-based line and column (FR-8.3). */
export function findInvisible(text) {
  const out = [];
  const lines = String(text ?? '').split('\n');
  lines.forEach((line, i) => {
    for (const re of [INVISIBLE_RE, CONTROL_RE]) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(line)) !== null) {
        out.push({ line: i + 1, column: m.index + 1, code: codePoint(m[0]) });
      }
    }
  });
  return out.sort((a, b) => a.line - b.line || a.column - b.column);
}

/** Replaces invisible and control characters with visible markers such as ⟨U+200B⟩ (FR-8.3). */
export function markInvisible(text) {
  return String(text ?? '')
    .replace(INVISIBLE_RE, (ch) => `⟨${codePoint(ch)}⟩`)
    .replace(CONTROL_RE, (ch) => `⟨${codePoint(ch)}⟩`);
}

/** Counts of the things the review screen highlights (FR-8.3). */
export function reviewHighlights(text) {
  const t = String(text ?? '');
  const lines = t.split('\n');
  const lineOf = (index) => t.slice(0, index).split('\n').length;
  const collect = (re) => {
    const found = [];
    let m;
    re.lastIndex = 0;
    while ((m = re.exec(t)) !== null) found.push({ line: lineOf(m.index), text: m[0].slice(0, 120) });
    return found;
  };
  return {
    htmlComments: collect(/<!--[\s\S]*?(?:-->|$)/g),
    htmlTags: collect(/<\/?[A-Za-z][\w:-]*(?:\s[^<>]*)?\/?>/g),
    urls: collect(/\b(?:https?|ftp|data|javascript):[^\s)>\]"']*/gi),
    invisible: findInvisible(t),
    lineCount: lines.length,
  };
}

// <skill, </skill, <skills, </skills, <loaded_skills, </loaded_skills, and <project-content,
// </project-content around design text (SRS-23 FR-3.3). Any case.
const DELIMITER_RE = /<(\/?)(loaded_skills|skills|skill|project-content)(?![A-Za-z0-9_])/gi;

/** Escapes the block delimiters so skill text cannot close or open a block (FR-8.5). */
export function escapeSkillDelimiters(text) {
  return String(text ?? '').replace(DELIMITER_RE, (_m, slash, word) => `&lt;${slash}${word}`);
}
