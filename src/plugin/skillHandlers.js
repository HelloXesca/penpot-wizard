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
const KEY_RE = /^skill\.[A-Za-z0-9_-]{1,80}$/;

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
  for (const key of file.getSharedPluginDataKeys(SKILLS_NAMESPACE) ?? []) {
    if (!key.startsWith(SKILL_KEY_PREFIX)) continue;
    const value = file.getSharedPluginData(SKILLS_NAMESPACE, key);
    if (typeof value === 'string' && value !== '') entries.push({ key, value });
  }
  return {
    success: true,
    message: `Read ${entries.length} file skills`,
    payload: { fileId: file.id, fileName: file.name ?? '', userName: p.currentUser?.name ?? '', entries },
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

  const current = file.getSharedPluginData(SKILLS_NAMESPACE, key) ?? '';
  if (current !== expected) return fail('The skill was changed in this file since it was read.', { conflict: true });

  try {
    file.setSharedPluginData(SKILLS_NAMESPACE, key, value);
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e));
  }
  const after = file.getSharedPluginData(SKILLS_NAMESPACE, key) ?? '';
  if (after !== value) {
    return fail("The file didn't keep the change. You may not have permission to edit this file.", { readBack: true });
  }
  return { success: true, message: value === '' ? 'Skill removed from the file' : 'Skill saved to the file', payload: { key } };
}

export function handleDeleteFileSkill(payload, pp) {
  return handleWriteFileSkill({ ...payload, value: '' }, pp);
}
