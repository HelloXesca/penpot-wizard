// SRS-10 FR-9: versions and file health. Versions have no id in the API: createdAt plus label
// identify one (FR-9.2). Quint: G_CHECKPOINT (restore-version is destructive).
import { API10_QUERY_TYPES as Q } from './queryTypes';
import { capList, errorText, fail, notApplied, ok, pp } from './common';
import { CHECKPOINT_PREFIX, markPageContextChanged } from './turnState';
import { PluginMessageType } from '../../types/types';

const AUTOSAVE_RE = /^internal\/snapshot\/\d+$/;

const iso = (d) => {
  if (!d) return null;
  const date = d instanceof Date ? d : new Date(d);
  return Number.isNaN(date.getTime()) ? String(d) : date.toISOString();
};

// The API flag wins; the label pattern is only a fallback for builds without it.
const isAutosave = (v) => (typeof v.isAutosave === 'boolean' ? v.isAutosave : AUTOSAVE_RE.test(String(v.label ?? '')));

export const versionOut = (v) => ({
  label: isAutosave(v) ? 'Autosave' : v.label,
  createdAt: iso(v.createdAt),
  createdBy: v.createdBy?.name ?? null,
  isAutosave: isAutosave(v),
});

async function allVersions() {
  const file = pp()?.currentFile;
  if (!file?.findVersions) throw new Error('Versions are not available in this Penpot version.');
  return Array.from((await file.findVersions()) ?? []);
}

/** The version with this createdAt; the label must match too ("Autosave" matches any autosave). */
export async function findVersion(createdAt, label) {
  const want = iso(createdAt);
  const list = await allVersions();
  const atTime = list.filter((v) => iso(v.createdAt) === want);
  if (!atTime.length) return { error: `No version saved at ${createdAt}. Use list-versions.` };
  const match = atTime.find((v) => v.label === label || (label === 'Autosave' && isAutosave(v)));
  if (!match) return { error: `The version saved at ${createdAt} is labelled "${versionOut(atTime[0]).label}", not "${label}".` };
  return { version: match };
}

// The checkpoint prefix is reserved for ensureCheckpoint: pruneCheckpoints trusts it, so a
// version saved with it by the agent could push a real checkpoint out (PYA VULN-006).
const usesCheckpointPrefix = (label) =>
  String(label ?? '').trim().toLowerCase().startsWith(CHECKPOINT_PREFIX.trim().toLowerCase());

export async function handleSaveVersion(payload) {
  const { label } = payload ?? {};
  if (usesCheckpointPrefix(label)) {
    return fail(`Labels starting with "${CHECKPOINT_PREFIX.trim()}" are reserved for automatic checkpoints. Choose another label.`);
  }
  const v = await pp().currentFile.saveVersion(label);
  if (!v) return notApplied(`saving version "${label}"`);
  const createdAt = iso(v.createdAt);
  const list = await allVersions();
  if (!list.some((x) => x.label === label && iso(x.createdAt) === createdAt)) return notApplied(`saving version "${label}"`);
  return ok(`Version "${label}" saved.`, { label, createdAt });
}

export async function handleListVersions(payload) {
  const { mine = false, includeAutosaves = false, limit = 20 } = payload ?? {};
  const me = pp()?.currentUser?.id;
  const list = (await allVersions())
    .filter((v) => includeAutosaves || !isAutosave(v))
    .filter((v) => !mine || v.createdBy?.id === me)
    // findVersions is not sorted (Spike: versions)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const capped = capList(list, limit);
  return ok(`Found ${capped.total} version(s)${capped.truncated ? `, showing the newest ${capped.items.length}` : ''}.`, {
    versions: capped.items.map(versionOut),
    ...(capped.truncated ? { truncated: true, total: capped.total } : {}),
  });
}

export async function handleRestoreVersion(payload) {
  const { createdAt, label } = payload ?? {};
  const { version, error } = await findVersion(createdAt, label);
  if (error) return fail(error);
  const restoring = version.restore();
  // the panel says "restored" only once it is so (SRS-36 FR-3.4)
  if (payload.wait) {
    try {
      await restoring;
    } catch (err) {
      return fail(`The version could not be restored: ${errorText(err)}`);
    }
  }
  // FR-9.3: the page may have changed under the agent, and so may the file's skills (SRS-8)
  markPageContextChanged();
  const tellPanel = () => {
    try {
      pp()?.ui?.sendMessage?.({ type: PluginMessageType.FILE_CHANGE, payload: { event: 'restore' } }); // SRS-45: maybe closed
    } catch (err) {
      console.warn('[versions] could not tell the panel about the restore: ' + errorText(err));
    }
  };
  tellPanel();
  // SRS-23 FR-2.4: a restore that answers later is told again when it is done. It is not awaited.
  if (typeof restoring?.then === 'function') restoring.then(tellPanel, () => {});
  return ok(`Version "${versionOut(version).label}" (${iso(version.createdAt)}) restored. Read the page again before you change anything.`, {
    restored: versionOut(version),
  });
}

export async function handlePinVersion(payload) {
  const { createdAt, label } = payload ?? {};
  const { version, error } = await findVersion(createdAt, label);
  if (error) return fail(error);
  if (!isAutosave(version)) {
    return fail(`Only autosaves can be pinned; "${version.label}" is already a kept version.`);
  }
  const pinned = await version.pin();
  const still = (await allVersions()).find((v) => iso(v.createdAt) === iso(version.createdAt));
  if (!pinned || (still && still.isAutosave)) return notApplied('pinning the autosave');
  return ok('Autosave pinned: it is now a kept version.', { version: versionOut(pinned ?? still) });
}

export function handleValidateFile(payload) {
  const { limit = 100 } = payload ?? {};
  const errors = Array.from(pp().currentFile.validate() ?? []).map((e) => ({
    code: e.code,
    hint: e.hint,
    shapeId: e.shapeId ?? null,
    pageId: e.pageId ?? null,
  }));
  const capped = capList(errors, limit);
  return ok(capped.total ? `The file has ${capped.total} validation error(s).` : 'The file is valid.', {
    errors: capped.items,
    ...(capped.truncated ? { truncated: true, total: capped.total } : {}),
  });
}

export const versionHandlers = {
  [Q.SAVE_VERSION]: { run: handleSaveVersion, gate: {} },
  [Q.LIST_VERSIONS]: { run: handleListVersions, gate: {} },
  [Q.RESTORE_VERSION]: { run: handleRestoreVersion, gate: { destructive: true, operation: 'restore-version' } },
  [Q.PIN_VERSION]: { run: handlePinVersion, gate: {} },
  [Q.VALIDATE_FILE]: { run: handleValidateFile, gate: {} },
};
