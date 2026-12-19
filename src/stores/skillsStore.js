/**
 * Personal skill data in this browser (SRS-8 FR-9, FR-10.2, FR-3.4 to FR-3.6, FR-4.1, FR-4.2, FR-5.4).
 *
 * Every change is written to localStorage first and applied to the store only if the write
 * succeeds, so a full storage never leaves the panel showing data that was not saved (FR-9.3).
 * This module never touches conversations.
 */
import { atom } from 'nanostores';
import { parseSkill, MAX_NAME } from '@/skills/parseSkill';
import { computeSkillHash } from '@/skills/hash';
import { builtinSkillHeaders, ensureBuiltinsLoaded, getLoadedBuiltin } from '@/skills/builtinSkills';
import { buildTurnSnapshot } from '@/skills/turnSnapshot';
import { resolveSkills } from '@/skills/resolve';
import { ClientQueryType } from '@/types/types';
import { encodeFileSkill, fileSkillKey, fileSpaceUsed, newFileSkillId, FILE_LIMIT, FILE_MAX_SKILLS } from '@/skills/fileSkills';
import {
  $fileSkills,
  readFileSkills,
  fileSkillsQuery,
  FILE_READ_TIMEOUT_MS,
  FILE_WRITE_TIMEOUT_MS,
} from '@/stores/fileSkillsStore';

export const PERSONAL_LIMIT = 200000;

export const MESSAGES = {
  storageFull: 'Your browser storage is full. Delete old conversations or skills, or save the skill to this file.',
  noSpace: (used) =>
    `Not enough space for personal skills (${used.toLocaleString('en-US')} of ${PERSONAL_LIMIT.toLocaleString('en-US')} characters). Save it to this file, or shorten or delete a skill.`,
  nameTaken: (name) => `You already have a personal skill named \`${name}\`.`,
  notReviewed: 'The skill changed after it was reviewed. Review it again before saving.',
  notFound: (id) => `No skill with id ${id}.`,
  // FR-5
  noFile: 'Open a Penpot file to save skills to it.',
  fileNameTaken: (name) => `This file already has a skill named \`${name}\`.`,
  changedWhileEditing: (name) => `\`${name}\` was changed in this file while you were editing. Review the new version first.`,
  deletedWhileEditing: (name) => `\`${name}\` was deleted from this file while you were editing.`,
  fileSaveFailed: (reason) => `Couldn't save to this file: ${reason}. Save it as personal instead?`,
  fileChangeFailed: (reason) => `Couldn't change this file: ${reason}.`,
  fileTooMany: `This file already has ${FILE_MAX_SKILLS} skills. Delete one first.`,
  fileNoSpace: (used) =>
    `Not enough space in this file for skills (${used.toLocaleString('en-US')} of ${FILE_LIMIT.toLocaleString('en-US')} characters). Shorten or delete a skill, or save it as personal.`,
  fileFallback: (time) => `Couldn't read this file's skills just now. Using the ones read at ${time}.`,
};

const isFileId = (id) => typeof id === 'string' && id.startsWith('f-');

function readJson(key, fallback) {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/** An atom backed by one localStorage key, written before the atom changes. */
function storedAtom(key, fallback) {
  const $a = atom(readJson(key, fallback));
  $a.commit = (next) => {
    try {
      globalThis.localStorage.setItem(key, JSON.stringify(next));
    } catch (e) {
      const full = e?.name === 'QuotaExceededError' || e?.code === 22 || e?.code === 1014;
      return { ok: false, error: full ? MESSAGES.storageFull : `Couldn't save: ${e?.message || e}` };
    }
    $a.set(next);
    return { ok: true };
  };
  $a.reload = () => $a.set(readJson(key, fallback));
  return $a;
}

export const $userSkills = storedAtom('userSkills', []);
export const $skillOn = storedAtom('skillOn', {});
export const $skillAgents = storedAtom('skillAgents', {});
export const $fileSkillApprovals = storedAtom('fileSkillApprovals', {});

const filesSize = (files) => Object.values(files).reduce((n, t) => n + t.length, 0);

/** Characters used by all personal skills, optionally without one of them (FR-9.2). */
export function personalSpaceUsed(exceptId = null) {
  return $userSkills.get().reduce((n, s) => (s.id === exceptId ? n : n + filesSize(s.files)), 0);
}

function newId() {
  const uuid = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `p-${uuid}`;
}

/**
 * Parses and hashes a draft for the review screen. Nothing is saved.
 * @returns {Promise<{ok:boolean, parsed:object, hash:string|null}>}
 */
export async function prepareSkill(files, { scope = 'personal' } = {}) {
  const parsed = parseSkill(files, { scope });
  const hash = parsed.ok ? await computeSkillHash(parsed.skill.files) : null;
  return { ok: parsed.ok, parsed, hash };
}

/** Personal skills in the shape the resolver uses. Parsing failures are skipped (and reported). */
export function personalSkillsForResolver(list = $userSkills.get()) {
  const out = [];
  for (const s of list) {
    const p = parseSkill(s.files, { scope: 'personal' });
    if (!p.ok) continue;
    out.push({ ...p.skill, id: s.id, scope: 'personal', hash: s.hash, source: s.source });
  }
  return out;
}

function personalNameOf(s) {
  const p = parseSkill(s.files, { scope: 'personal' });
  return p.ok ? p.skill.name : null;
}

/**
 * The only way to add a skill (FR-10.2). `reviewedHash` is the hash the review screen showed;
 * if the files no longer hash to it, nothing is saved (FR-8.3).
 * @param {Record<string,string>} files
 * @param {{scope?:'personal'|'file', source?:string, agents?:string[], reviewedHash:string}} opts
 * @returns {Promise<{ok:true, id:string}|{ok:false, error:string, errors?:string[]}>}
 */
export async function addSkill(files, { scope = 'personal', source = 'user', agents = [], reviewedHash } = {}) {
  if (scope === 'file') return saveToFile(null, files, { agents, reviewedHash });
  return savePersonal(null, files, { source, agents, reviewedHash });
}

/**
 * Edit (FR-3.4): the same checks as adding; the id never changes. For a file skill, `expectedRaw`
 * is the stored value the editor was opened with (FR-5.2).
 */
export async function updateSkill(id, files, { reviewedHash, expectedRaw } = {}) {
  if (isFileId(id)) return saveToFile({ id, expectedRaw }, files, { reviewedHash });
  const current = $userSkills.get().find((s) => s.id === id);
  if (!current) return { ok: false, error: MESSAGES.notFound(id) };
  return savePersonal(current, files, { source: current.source, reviewedHash });
}

async function savePersonal(current, files, { source, agents, reviewedHash }) {
  const { ok, parsed, hash } = await prepareSkill(files, { scope: 'personal' });
  if (!ok) return { ok: false, error: parsed.errors[0], errors: parsed.errors };
  if (!reviewedHash || reviewedHash !== hash) return { ok: false, error: MESSAGES.notReviewed };

  const list = $userSkills.get();
  const name = parsed.skill.name;
  if (list.some((s) => s.id !== current?.id && personalNameOf(s) === name)) {
    return { ok: false, error: MESSAGES.nameTaken(name) };
  }
  const size = filesSize(parsed.skill.files);
  const used = personalSpaceUsed(current?.id);
  if (used + size > PERSONAL_LIMIT) return { ok: false, error: MESSAGES.noSpace(used + size) };

  const now = new Date().toISOString();
  const record = current
    ? { ...current, files: parsed.skill.files, hash, updatedAt: now }
    : { id: newId(), files: parsed.skill.files, hash, createdAt: now, updatedAt: now, source };
  const next = current ? list.map((s) => (s.id === current.id ? record : s)) : [...list, record];
  const saved = $userSkills.commit(next);
  if (!saved.ok) return saved;
  if (!current) {
    const a = $skillAgents.commit({ ...$skillAgents.get(), [record.id]: [...new Set(agents)] });
    if (!a.ok) return { ok: true, id: record.id, warning: a.error };
  }
  return { ok: true, id: record.id };
}

// ---------------------------------------------------------------------------------------------
// File skills (FR-5)

const errorOf = (res) => res?.payload?.error || res?.message || 'no answer from the plugin';

async function sendWrite(type, payload) {
  try {
    return await fileSkillsQuery(type, payload, FILE_WRITE_TIMEOUT_MS);
  } catch (e) {
    return { success: false, payload: { error: e instanceof Error ? e.message : String(e) } };
  }
}

/** FR-5.1, FR-5.2, FR-5.6, FR-5.7: save a new or edited skill to the open file. */
async function saveToFile(current, files, { agents = [], reviewedHash }) {
  const { ok, parsed, hash } = await prepareSkill(files, { scope: 'file' });
  if (!ok) return { ok: false, error: parsed.errors[0], errors: parsed.errors };
  if (!reviewedHash || reviewedHash !== hash) return { ok: false, error: MESSAGES.notReviewed };
  const name = parsed.skill.name;

  // Read again just before writing (FR-5.2).
  const read = await readFileSkills({ timeoutMs: FILE_WRITE_TIMEOUT_MS });
  if (!read.ok) return { ok: false, error: MESSAGES.fileSaveFailed(read.error), offerPersonal: true };
  const state = $fileSkills.get();
  if (!state.fileId) return { ok: false, error: MESSAGES.noFile, offerPersonal: true };

  const existing = current ? state.skills.find((s) => s.id === current.id) : null;
  if (current && !existing) return { ok: false, error: MESSAGES.deletedWhileEditing(name) };
  if (current && existing.raw !== current.expectedRaw) return { ok: false, error: MESSAGES.changedWhileEditing(name), conflict: true };
  // FR-1.2: an incomplete copy keeps its name (from its SKILL.md or the stored hint), so it can't be
  // duplicated now and become a second usable skill of that name when repaired.
  if (state.skills.some((s) => s.id !== current?.id && s.name === name)) {
    return { ok: false, error: MESSAGES.fileNameTaken(name) };
  }

  const id = current?.id ?? newFileSkillId();
  const now = new Date().toISOString();
  const value = encodeFileSkill({
    id,
    name,
    files: parsed.skill.files,
    hash,
    suggestedAgents: parsed.skill.suggestedAgents ?? [],
    createdAt: existing?.hint?.createdAt ?? now,
    createdBy: existing?.hint?.createdBy ?? state.userName,
    updatedAt: now,
    updatedBy: state.userName,
  });
  const used = fileSpaceUsed(state.skills, id);
  if (!current && used.count + 1 > FILE_MAX_SKILLS) return { ok: false, error: MESSAGES.fileTooMany };
  if (used.chars + value.length > FILE_LIMIT) return { ok: false, error: MESSAGES.fileNoSpace(used.chars + value.length), offerPersonal: true };

  const res = await sendWrite(ClientQueryType.SAVE_FILE_SKILL, {
    fileId: state.fileId,
    key: fileSkillKey(id),
    value,
    expected: existing?.raw ?? '',
  });
  if (!res?.success) {
    await readFileSkills({ timeoutMs: FILE_READ_TIMEOUT_MS });
    if (res?.payload?.conflict) return { ok: false, error: MESSAGES.changedWhileEditing(name), conflict: true };
    return { ok: false, error: MESSAGES.fileSaveFailed(errorOf(res)), offerPersonal: true };
  }

  // The user approves what they saved (FR-5.4).
  const approved = approveFileSkill(state.fileId, id, hash);
  if (!current) {
    const a = $skillAgents.commit({ ...$skillAgents.get(), [id]: [...new Set(agents)] });
    if (!a.ok) return { ok: true, id, warning: a.error };
  }
  await readFileSkills({ timeoutMs: FILE_READ_TIMEOUT_MS });
  return approved.ok ? { ok: true, id } : { ok: true, id, warning: approved.error };
}

/** FR-3.5 for a file skill: removed from the file for everyone; this user's settings pruned. */
async function deleteFromFile(id) {
  const read = await readFileSkills({ timeoutMs: FILE_WRITE_TIMEOUT_MS });
  if (!read.ok) return { ok: false, error: MESSAGES.fileChangeFailed(read.error) };
  const state = $fileSkills.get();
  const existing = state.skills.find((s) => s.id === id);
  if (!existing) {
    pruneSettings((sid) => sid !== id);
    return { ok: true };
  }
  const res = await sendWrite(ClientQueryType.DELETE_FILE_SKILL, { fileId: state.fileId, key: fileSkillKey(id), expected: existing.raw });
  if (!res?.success) {
    await readFileSkills({ timeoutMs: FILE_READ_TIMEOUT_MS });
    if (res?.payload?.conflict) return { ok: false, error: MESSAGES.changedWhileEditing(existing.name), conflict: true };
    return { ok: false, error: MESSAGES.fileChangeFailed(errorOf(res)) };
  }
  pruneSettings((sid) => sid !== id);
  const all = $fileSkillApprovals.get();
  if (all[state.fileId]?.[id]) {
    const rest = { ...all[state.fileId] };
    delete rest[id];
    $fileSkillApprovals.commit({ ...all, [state.fileId]: rest });
  }
  await readFileSkills({ timeoutMs: FILE_READ_TIMEOUT_MS });
  return { ok: true };
}

/** The open file's skills in the shape the resolver uses, and this user's approvals for it. */
export function fileSkillsForResolver(state = $fileSkills.get()) {
  return { file: state.skills, approvals: approvalsForFile(state.fileId) };
}

/**
 * Deletes a skill and prunes this user's settings for it (FR-3.5). File skills are removed from
 * the file (async); personal skills are removed at once.
 */
export function deleteSkill(id) {
  if (isFileId(id)) return deleteFromFile(id);
  const list = $userSkills.get();
  if (!list.some((s) => s.id === id)) return { ok: false, error: MESSAGES.notFound(id) };
  const saved = $userSkills.commit(list.filter((s) => s.id !== id));
  if (!saved.ok) return saved;
  pruneSettings((sid) => sid !== id);
  return { ok: true };
}

/** Keeps only settings for which `keep(id)` is true. Best effort: failures leave old entries. */
function pruneSettings(keep) {
  const filter = (obj) => Object.fromEntries(Object.entries(obj).filter(([k]) => keep(k)));
  const on = $skillOn.get();
  const agents = $skillAgents.get();
  const fOn = filter(on);
  const fAgents = filter(agents);
  if (Object.keys(fOn).length !== Object.keys(on).length) $skillOn.commit(fOn);
  if (Object.keys(fAgents).length !== Object.keys(agents).length) $skillAgents.commit(fAgents);
}

/** FR-2.5: drops on/off and assignments of built-ins the plugin no longer ships. */
export function pruneRemovedBuiltins(builtinIds) {
  const known = new Set(builtinIds);
  pruneSettings((id) => !id.startsWith('builtin:') || known.has(id));
}

/** FR-4.1 */
export function setSkillOn(id, isOn) {
  const next = { ...$skillOn.get() };
  if (isOn) delete next[id];
  else next[id] = false;
  return $skillOn.commit(next);
}

/** FR-4.2: this user's agents for a skill, in any scope. */
export function setSkillAgents(id, agentIds) {
  return $skillAgents.commit({ ...$skillAgents.get(), [id]: [...new Set(agentIds)] });
}

/** FR-5.4: approves a file skill at the hash computed from what the review screen showed. */
export function approveFileSkill(fileId, skillId, hash) {
  const all = $fileSkillApprovals.get();
  return $fileSkillApprovals.commit({ ...all, [fileId]: { ...(all[fileId] ?? {}), [skillId]: hash } });
}

export function approvalsForFile(fileId) {
  return (fileId && $fileSkillApprovals.get()[fileId]) || {};
}

/**
 * FR-3.6: `<name>-copy`, then `-copy-2`, …, shortening the base so the result fits MAX_NAME.
 * @param {string} name
 * @param {Iterable<string>} taken
 */
export function copyName(name, taken) {
  const used = new Set(taken);
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? '-copy' : `-copy-${n}`;
    const base = name.slice(0, MAX_NAME - suffix.length).replace(/-+$/, '');
    const candidate = base + suffix;
    if (!used.has(candidate)) return candidate;
  }
}

/** Replaces `name:` in a SKILL.md's frontmatter (used by Duplicate). */
export function renameSkillMd(skillMd, newName) {
  const m = /^---\r?\n([\s\S]*?)(\r?\n---[ \t]*(?:\r?\n|$))/.exec(skillMd);
  if (!m) return skillMd;
  const front = m[1].replace(/^name:[^\r\n]*/m, `name: ${newName}`);
  return `---\n${front}${m[2]}${skillMd.slice(m[0].length)}`;
}

/** Test helper: reload every store from localStorage. */
export function __reloadSkillsStores() {
  for (const $a of [$userSkills, $skillOn, $skillAgents, $fileSkillApprovals]) $a.reload();
}

// ---------------------------------------------------------------------------------------------
// Per-turn snapshot (FR-7.1)

/** Built-ins whose chunk failed to load this session (shown in the Skills tab). */
export const $skillLoadFailures = atom([]);

/** FR-7.1: shown above the message box when the last turn used an older read of the file. */
export const $skillTurnNotice = atom(null);

let prunedBuiltins = false;

/**
 * Gathers this user's skill data and builds the turn snapshot. Never throws: on any error the
 * turn runs without skills.
 * @param {{ role:'user'|'system', text:string, activeAgentId:string, agentIds:string[],
 *           conversationId:string|null, sticky?:object[] }} turn
 */
export async function captureTurnSkills(
  { role, text, activeAgentId, agentIds, conversationId, sticky = [], fileTimeoutMs = FILE_READ_TIMEOUT_MS },
  // Tests (the model-based test) replace the built-ins and the cap; the app never passes these.
  { builtin: builtinOverride, loadBuiltins = ensureBuiltinsLoaded, getBuiltin = getLoadedBuiltin, maxListed } = {}
) {
  try {
    // FR-7.1: read the file's skills (3 s); on failure use the last read of this file, if any.
    const read = await readFileSkills({ timeoutMs: fileTimeoutMs });
    const fileState = $fileSkills.get();
    const fileNotice = !read.ok && fileState.readAt
      ? MESSAGES.fileFallback(new Date(fileState.readAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
      : null;
    $skillTurnNotice.set(fileNotice);
    const { file, approvals } = fileSkillsForResolver(fileState);

    const builtin = builtinOverride ?? builtinSkillHeaders();
    if (!prunedBuiltins && !builtinOverride) {
      prunedBuiltins = true;
      pruneRemovedBuiltins(builtin.map((b) => b.id));
    }
    const snapshot = await buildTurnSnapshot({
      agentIds,
      activeAgentId,
      role,
      text,
      conversationId,
      builtin,
      personal: personalSkillsForResolver(),
      file,
      on: $skillOn.get(),
      skillAgents: $skillAgents.get(),
      approvals,
      sticky,
      loadBuiltins,
      getBuiltin,
      maxListed,
    });
    if (snapshot.loadFailures.length) {
      const names = new Set($skillLoadFailures.get().map((f) => f.id));
      $skillLoadFailures.set([...$skillLoadFailures.get(), ...snapshot.loadFailures.filter((f) => !names.has(f.id))]);
    }
    return { ...snapshot, fileNotice, fileId: fileState.fileId };
  } catch (e) {
    console.error('Skills are not available for this turn:', e);
    return null;
  }
}

/**
 * FR-6.6: skills that `/name` can reach right now (usable winners, whatever they are assigned to).
 * The turn resolves again at send, so this list is only for the `/` menu.
 */
export function currentSkillWinners() {
  return resolveSkills({
    builtin: builtinSkillHeaders(),
    personal: personalSkillsForResolver(),
    ...fileSkillsForResolver(),
    on: $skillOn.get(),
    agentIds: [],
  }).winners.map((w) => ({ id: w.id, name: w.name, description: w.description, scope: w.scope }))
}

/** FR-6.6: the name being typed after a leading `/`, or null when the menu should be closed. */
export function slashQuery(message) {
  const m = /^\/([a-z0-9-]*)$/.exec(String(message ?? ''))
  return m ? m[1] : null
}
