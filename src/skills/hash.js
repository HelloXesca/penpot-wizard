/**
 * SRS-8 §4 content hash: SHA-256 over the skill's files, each path and its content, sorted by
 * path, as UTF-8 with `\n` line ends. Always computed from the content held (FR-5.3).
 */
import { normalizeText } from './frontmatter';

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The exact bytes that are hashed, exported for tests. */
export function hashInput(files) {
  const paths = Object.keys(files).sort();
  // A NUL separates fields; it cannot appear in a valid path and is normalised away in text.
  return paths.map((p) => `${p}\u0000${normalizeText(files[p])}\u0000`).join('');
}

/**
 * @param {Record<string,string>} files path -> text
 * @returns {Promise<string>} `sha256-<hex>`
 */
export async function computeSkillHash(files) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('SHA-256 is not available (crypto.subtle needs a secure context)');
  const bytes = new TextEncoder().encode(hashInput(files));
  const digest = await subtle.digest('SHA-256', bytes);
  return `sha256-${toHex(digest)}`;
}
