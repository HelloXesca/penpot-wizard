/**
 * SRS-23 FR-2.8, D-11: the check of the connected libraries, payload.part check of
 * READ_PROJECT_ASSETS. For each one it reads every indexed field and hashes what a read would send;
 * the content goes back only when the hash is not the one the panel holds. Read only. Plugin realm
 * (SES): no global timers.
 */
import { pause } from './lintPause.js';
import { readHead, readLibraryParts } from './projectAssets.js';

// Once a reply holds this many characters of content, the libraries left are sent by another check.
export const MAX_REPLY_CHARS = 1500000;

const errText = (e) => (e instanceof Error ? e.message : String(e));

/** 32-bit FNV-1a. */
function fnv(text, seed) {
  let h = seed;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

/** Two passes with different seeds and the length, over the JSON: 64 bits make a wrong "same" negligible. */
export function hashOf(value) {
  const text = JSON.stringify(value);
  return { hash: `${fnv(text, 0x811c9dc5)}${fnv(text, 0x050c5d1f)}-${text.length}`, chars: text.length };
}

/**
 * @param {{ known?: Record<string, string> }} payload library id to the hash the panel holds
 * @returns `connected` (without the open file, which Penpot may list: FR-2.8) and, per id, `{ same }`,
 *   `{ source }`, `{ error }` or `{ later }`. A list that cannot be read fails the whole check.
 */
export async function handleLibraryCheck(payload, pp = globalThis.penpot) {
  const { known = {} } = payload ?? {};
  const head = readHead(pp);
  let libs;
  try {
    const own = pp.library.local.id;
    if (own === null || own === undefined) throw new Error('the open file has no id, so it cannot be told apart from its libraries');
    const all = pp.library.connected;
    if (all === null || all === undefined) throw new Error('Penpot returned no list of connected libraries');
    libs = Array.from(all, (lib) => ({ lib, id: lib.id, name: String(lib.name ?? '') })).filter((l) => l.id !== own);
  } catch (e) {
    return { success: false, message: errText(e) };
  }
  const libraries = {};
  let chars = 0;
  for (const [index, { lib, id, name }] of libs.entries()) {
    if (index) await pause();
    try {
      const { parts, truncated } = readLibraryParts(lib);
      const { hash, chars: size } = hashOf({ name, parts, truncated });
      if (known[id] === hash) libraries[id] = { same: true };
      else if (chars > MAX_REPLY_CHARS) libraries[id] = { later: true };
      else {
        chars += size;
        libraries[id] = { source: { key: `lib:${id}`, kind: 'library', id, name, hash, parts, truncated } };
      }
    } catch (e) {
      libraries[id] = { error: errText(e) };
    }
  }
  const connected = libs.map(({ id, name }) => ({ id, name }));
  return { success: true, message: 'Libraries checked', payload: { ...head, connected, libraries } };
}
