// SRS-15 NFR-2: the pause between two slices of the lint read, so that Penpot can draw and take input.
// Plugin realm: hardening deletes the global setTimeout (SRS-3 FR-4.7), so plugin.js passes the private refs.
let refs = {};

export function configureLintPause(deps) {
  refs = deps.refs;
}

/** Resolves on the next turn of the timer queue; at once where there is no timer. */
export function pause() {
  const set = refs.setTimeout ?? globalThis.setTimeout;
  if (!set) return Promise.resolve();
  return new Promise((resolve) => set(resolve, 0));
}
