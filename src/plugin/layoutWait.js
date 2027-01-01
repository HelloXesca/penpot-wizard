// The wait for Penpot's layout, shared by LINT_DESIGN and LOOK_AT (SRS-15 FR-1.6, FR-21.2).
// Plugin realm: hardening deletes the global setTimeout (SRS-3 FR-4.7), so plugin.js passes the
// private refs it captured before.

let refs = {};

export function configureLayoutWait(deps) {
  refs = deps.refs;
}

/** Waits for Penpot to save. False only when Penpot says it did not: the server can refuse a change and undo it. */
export async function savedByPenpot(ms = 5000, pp = globalThis.penpot) {
  if (typeof pp?.waitForSave !== 'function') return true;
  const set = refs.setTimeout ?? globalThis.setTimeout;
  const clear = refs.clearTimeout ?? globalThis.clearTimeout;
  let timer;
  try {
    const timeout = new Promise((resolve) => { timer = set(() => resolve(true), ms + 50); });
    return await Promise.race([Promise.resolve(pp.waitForSave(ms)).then(() => true), timeout]);
  } catch (e) {
    return !/rolled back/i.test(String(e?.message ?? e));
  } finally {
    clear(timer);
  }
}

/** SRS-36 FR-1.2: as `savedByPenpot`, but only 'ok' is a save. 'ok' | 'timeout' | 'rolled' | 'error' | 'missing'. */
export async function savedRaw(ms = 5000, pp = globalThis.penpot) {
  if (typeof pp?.waitForSave !== 'function') return 'missing';
  const set = refs.setTimeout ?? globalThis.setTimeout;
  const clear = refs.clearTimeout ?? globalThis.clearTimeout;
  let timer;
  try {
    const timeout = new Promise((resolve) => { timer = set(() => resolve('timeout'), ms + 50); });
    return await Promise.race([Promise.resolve(pp.waitForSave(ms)).then(() => 'ok'), timeout]);
  } catch (e) {
    const message = String(e?.message ?? e);
    return (/rolled back/i.test(message) && 'rolled') || (/time/i.test(message) && 'timeout') || 'error';
  } finally {
    clear(timer);
  }
}

/** Looks every few ms, yielding to the tab, until `done` is true. False after `ms`, or where there is no timer. */
export async function waitUntil(done, ms, every = 5) {
  const set = refs.setTimeout ?? globalThis.setTimeout;
  for (const end = Date.now() + ms; !done();) {
    if (!set || Date.now() >= end) return false;
    await new Promise((resolve) => { set(resolve, every); });
  }
  return true;
}

/** FR-1.6: waits for Penpot's layout. Never throws. 'ok' | 'timeout' | 'missing'. */
export async function waitForLayout(ms = 500, pp = globalThis.penpot) {
  if (typeof pp?.waitForLayoutUpdate !== 'function') return 'missing';
  const set = refs.setTimeout ?? globalThis.setTimeout;
  const clear = refs.clearTimeout ?? globalThis.clearTimeout;
  let timer;
  try {
    const timeout = new Promise((resolve) => { timer = set(() => resolve('timeout'), ms + 50); });
    return await Promise.race([Promise.resolve(pp.waitForLayoutUpdate(ms)).then(() => 'ok'), timeout]);
  } catch {
    return 'timeout';
  } finally {
    clear(timer);
  }
}
