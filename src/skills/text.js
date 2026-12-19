/**
 * SRS-8 FR-8.3 to FR-8.5: checks and escaping for skill text.
 */

// Zero-width, bidi controls and other format characters that are invisible when rendered.
const INVISIBLE_CHARS = '\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF';
// Control characters other than tab, line feed and carriage return.
const CONTROL_CHARS = '\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F';

const INVISIBLE_RE = new RegExp(`[${INVISIBLE_CHARS}]`, 'g');
const CONTROL_RE = new RegExp(`[${CONTROL_CHARS}]`, 'g');
const INVISIBLE_OR_CONTROL_TEST = new RegExp(`[${INVISIBLE_CHARS}${CONTROL_CHARS}]`);

/** True when `text` has a control or invisible character (FR-8.4). */
export function hasInvisibleOrControl(text) {
  return INVISIBLE_OR_CONTROL_TEST.test(String(text ?? ''));
}

const codePoint = (ch) => 'U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');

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

// <skill, </skill, <skills, </skills, <loaded_skills, </loaded_skills (any case).
const DELIMITER_RE = /<(\/?)(loaded_skills|skills|skill)(?![A-Za-z0-9_])/gi;

/** Escapes the block delimiters so skill text cannot close or open a block (FR-8.5). */
export function escapeSkillDelimiters(text) {
  return String(text ?? '').replace(DELIMITER_RE, (_m, slash, word) => `&lt;${slash}${word}`);
}
