// SRS-36 FR-1.1, FR-1.5: the second lock of a run, in this browser, per file. Nothing here throws: the lock in the
// file is there without it (D-1).
import { parseLock } from './moveLock';

const ENDED = 'ds_move_ended';
const KEPT = 20;
const keyOf = (fileId) => `ds_move_lock_${fileId}`;
const tabName = (fileId) => `ds-move-${fileId}`;

export function readBrowserLock(fileId) {
  try {
    return parseLock(localStorage.getItem(keyOf(fileId)));
  } catch {
    return null;
  }
}

/** On a full storage it is tried once more without the places of the other layers. False when it is not stored. */
export function writeBrowserLock(fileId, lock, rest) {
  for (const value of [{ ...lock, rest }, { ...lock, rest: undefined }]) {
    try {
      localStorage.setItem(keyOf(fileId), JSON.stringify(value));
      return true;
    } catch {
      // full, or storage is not allowed
    }
  }
  return false;
}

export function clearBrowserLock(fileId) {
  try {
    localStorage.removeItem(keyOf(fileId));
  } catch {
    // nothing was stored either
  }
}

/** The ids of the last runs that ended, so that a lock that undo brings back is removed without a question. */
export function endedRuns() {
  try {
    const list = JSON.parse(localStorage.getItem(ENDED));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function pushEnded(run) {
  try {
    localStorage.setItem(ENDED, JSON.stringify([...endedRuns().filter((r) => r !== run), run].slice(-KEPT)));
  } catch {
    // the lock is then judged by the design
  }
}

/** Holds a Web Lock while a run goes on; the browser frees it on a reload. Returns the release. */
export function holdTab(fileId) {
  let release;
  let done = false;
  try {
    navigator.locks?.request(tabName(fileId), () => (done ? undefined : new Promise((r) => { release = r; })))?.catch(() => {});
  } catch {
    // without Web Locks the age of the lock decides
  }
  return () => {
    done = true;
    release?.();
  };
}

/** False only when no tab of this browser holds the run of this file. */
export async function tabLive(fileId) {
  try {
    const { held } = await navigator.locks.query();
    return held.some((l) => l.name === tabName(fileId));
  } catch {
    return true;
  }
}
