// The wait for Penpot's layout, shared by LINT_DESIGN and LOOK_AT (SRS-15 FR-1.6, FR-21.2).
// Plugin realm: hardening deletes the global setTimeout (SRS-3 FR-4.7), so plugin.js passes the
// private refs it captured before.

let refs = {};

export function configureLayoutWait(deps) {
  refs = deps.refs;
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
