/**
 * The open file's skills as last read (SRS-8 FR-5.2, FR-5.4, FR-7.1).
 *
 * Reads go through the plugin (GET_FILE_SKILLS). A failed or slow read keeps the last good read of
 * the same file, so a turn can fall back to it (FR-7.1). Opening another file clears it.
 */
import { atom } from 'nanostores';
import { ClientQueryType, PluginMessageType } from '@/types/types';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { decodeFileSkills } from '@/skills/fileSkills';
import { isFromPluginHost } from '@/utils/messageSource';

export const FILE_READ_TIMEOUT_MS = 3000;
export const FILE_WRITE_TIMEOUT_MS = 10000;

const EMPTY = { fileId: null, fileName: '', userName: '', skills: [], readAt: null, status: 'unknown', error: null };

/** `status`: 'unknown' (not read yet), 'ready', 'no-file' (no file open, or no plugin). */
export const $fileSkills = atom(EMPTY);

let send = sendMessageToPlugin;
/** Tests replace the plugin transport. */
export function __setFileSkillsTransport(fn) {
  send = fn ?? sendMessageToPlugin;
}
export function __resetFileSkills() {
  $fileSkills.set(EMPTY);
  $reviewNoticeDismissed.set([]);
  seq = 0;
}

/** Sends a query; resolves to the plugin's response or rejects on timeout. */
export function fileSkillsQuery(type, payload, timeoutMs) {
  // SRS-10 FR-12.3: also the read that follows a rollback must leave its notice to the agent
  return send(type, { ...payload, fromPanel: true }, { timeoutMs });
}

let seq = 0;

/**
 * Reads the open file's skills. Never throws.
 * @returns {Promise<{ok:true}|{ok:false, error:string}>}
 */
export async function readFileSkills({ timeoutMs = FILE_READ_TIMEOUT_MS } = {}) {
  const mine = ++seq;
  try {
    const res = await fileSkillsQuery(ClientQueryType.GET_FILE_SKILLS, {}, timeoutMs);
    if (res?.payload?.pluginUnavailable) {
      if (mine === seq) $fileSkills.set({ ...EMPTY, status: 'no-file', readAt: Date.now() });
      return { ok: true };
    }
    if (!res?.success) throw new Error(res?.payload?.error || res?.message || 'The plugin did not answer');
    const { fileId = null, fileName = '', userName = '', entries = [] } = res.payload ?? {};
    const skills = fileId ? await decodeFileSkills(entries) : [];
    if (mine === seq) {
      $fileSkills.set({ fileId, fileName, userName, skills, readAt: Date.now(), status: fileId ? 'ready' : 'no-file', error: null });
    }
    return { ok: true };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    if (mine === seq) $fileSkills.set({ ...$fileSkills.get(), error });
    return { ok: false, error };
  }
}

/** File skills found in this file, by id. */
export function fileSkillById(id) {
  return $fileSkills.get().skills.find((s) => s.id === id) ?? null;
}

// FR-5.4: the "skills you haven't reviewed" notice is shown once per file per session.
export const $reviewNoticeDismissed = atom([]);
export function dismissReviewNotice(fileId) {
  if (fileId && !$reviewNoticeDismissed.get().includes(fileId)) $reviewNoticeDismissed.set([...$reviewNoticeDismissed.get(), fileId]);
}

// FR-5.2: re-read when the plugin reports another file or a rollback.
if (typeof window !== 'undefined') {
  window.addEventListener('message', (event) => {
    if (!isFromPluginHost(event)) return; // PYA VULN-010
    const { type, payload } = event.data ?? {};
    if (type !== PluginMessageType.FILE_CHANGE) return;
    if (payload?.event === 'filechange') $fileSkills.set(EMPTY);
    readFileSkills();
  });
}

/** FR-5.4: "Review" in the chat notice asks the sidebar to open the Skills tab. */
export const $skillsTabRequest = atom(0);
export function requestSkillsTab() {
  $skillsTabRequest.set($skillsTabRequest.get() + 1);
}
