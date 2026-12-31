/**
 * File skills in the open Penpot file (SRS-8 FR-5.1, FR-5.6).
 *
 * Layout: one shared plugin data key per skill, `skill.<id>`, in the `penpot-ai-wizard` namespace,
 * holding the whole skill as JSON. The panel encodes, decodes, hashes and checks skills; this side
 * only lists, reads and writes raw values, so the plugin bundle stays small (NFR-5).
 *
 * Penpot facts this relies on (read from Penpot's source, SRS-8 §8.1):
 * - keys and values are any non-empty string; there is no size limit in the schema;
 * - the plugin API cannot remove a key: a value of '' counts as missing;
 * - a commit without edit rights is refused and the local state stays unchanged, so the
 *   read-back after a write tells whether the write was applied.
 */
export const SKILLS_NAMESPACE = 'penpot-ai-wizard';
export const SKILL_KEY_PREFIX = 'skill.';
/** SRS-25 FR-1.5: the home of the design system, beside the file skills and not listed with them. */
export const DS_HOME_KEY = 'ds.home';
export const DS_MOVE_KEY = 'ds.move'; // SRS-36 FR-1: the lock of a run
export const DS_MOVE_REST_KEY = 'ds.move.rest'; // the places of the layers around its components
const KEY_RE = /^skill\.[A-Za-z0-9_-]{1,80}$/;

// PYA VULN-015: the panel caps skills at 30 and 512,000 characters per file when it saves, but
// another client can write more. Reads stop at these bounds (twice the write caps, kept here as
// numbers so the plugin bundle does not import the panel's modules).
export const READ_MAX_ENTRIES = 60;
export const READ_MAX_VALUE_CHARS = 512000;
export const READ_MAX_TOTAL_CHARS = 1024000;

const fail = (message, payload = {}) => ({ success: false, message, payload: { error: message, ...payload } });

function api(pp) {
  return pp ?? globalThis.penpot;
}

/** GET_FILE_SKILLS: every non-empty `skill.*` value in the open file. */
export function handleGetFileSkills(_payload, pp) {
  const p = api(pp);
  const file = p?.currentFile;
  if (!file) return { success: true, message: 'No file is open', payload: { fileId: null, entries: [] } };
  const entries = [];
  let total = 0;
  let skipped = 0;
  for (const key of file.getSharedPluginDataKeys(SKILLS_NAMESPACE) ?? []) {
    if (!key.startsWith(SKILL_KEY_PREFIX)) continue;
    if (entries.length >= READ_MAX_ENTRIES) {
      skipped += 1;
      continue;
    }
    const value = file.getSharedPluginData(SKILLS_NAMESPACE, key);
    if (typeof value !== 'string' || value === '') continue;
    if (value.length > READ_MAX_VALUE_CHARS || total + value.length > READ_MAX_TOTAL_CHARS) {
      skipped += 1;
      continue;
    }
    total += value.length;
    entries.push({ key, value });
  }
  return {
    success: true,
    message: `Read ${entries.length} file skills${skipped ? `; skipped ${skipped} over the size limits` : ''}`,
    payload: { fileId: file.id, fileName: file.name ?? '', userName: p.currentUser?.name ?? '', entries, skipped },
  };
}

/**
 * SAVE_FILE_SKILL and DELETE_FILE_SKILL (a delete writes ''). The write happens only when the key
 * still holds `expected` (what the panel last read; '' for a new skill), and is read back.
 * @param {{fileId:string, key:string, value:string, expected?:string}} payload
 */
export function handleWriteFileSkill(payload, pp) {
  const p = api(pp);
  const { fileId, key, value, expected = '' } = payload ?? {};
  const file = p?.currentFile;
  if (!file) return fail('No file is open.');
  if (file.id !== fileId) return fail('A different file is open now.', { fileChanged: true });
  if (typeof key !== 'string' || !KEY_RE.test(key)) return fail(`Not a skill key: ${key}`);
  if (typeof value !== 'string') return fail('The skill data must be text.');

  return compareAndWrite(file, key, value, expected, 'The skill',
    value === '' ? 'Skill removed from the file' : 'Skill saved to the file');
}

/** Writes `value` only over `expected`, and reads it back: a write without edit rights changes nothing. */
function compareAndWrite(file, key, value, expected, what, done) {
  const read = () => file.getSharedPluginData(SKILLS_NAMESPACE, key) ?? '';
  if (read() !== expected) return fail(`${what} was changed in this file since it was read.`, { conflict: true });
  try {
    file.setSharedPluginData(SKILLS_NAMESPACE, key, value);
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e));
  }
  if (read() !== value) {
    return fail("The file didn't keep the change. You may not have permission to edit this file.", { readBack: true });
  }
  return { success: true, message: done, payload: { key } };
}

/**
 * SAVE_DS_HOME (SRS-25 FR-1.5): the user's choice of home, which only the panel sends.
 * @param {{fileId:string, value:string, expected?:string}} payload
 */
export function handleSaveDsHome({ fileId, value, expected = '' }, pp) {
  const file = api(pp)?.currentFile;
  if (file?.id !== fileId) return fail('A different file is open now.', { fileChanged: true });
  if (value?.length > 300 || !value?.startsWith?.('{"v":1,')) return fail('Bad choice.');
  return compareAndWrite(file, DS_HOME_KEY, value, expected, 'The choice', '');
}

export function handleDeleteFileSkill(payload, pp) {
  return handleWriteFileSkill({ ...payload, value: '' }, pp);
}
