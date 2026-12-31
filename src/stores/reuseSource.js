// SRS-26 FR-1.10: the connected libraries' colours come from the SRS-23 index when it can read, else from the lint read.
import { projectIndex, privacyShown } from '@/stores/projectIndexStore';
import { projectSearchOn } from '@/projectSearch/switch';
import { WORDS } from '@/projectSearch/status';

/** The index as reuseAssets takes it, or null when the lint read must give the libraries itself. */
export function indexForReuse() {
  if (!projectSearchOn() || !privacyShown()) return null;
  const view = projectIndex.view();
  const { lists, sources: states = {} } = view.state ?? {};
  if (lists?.phase !== 'done') return null;
  const own = view.sources.find((s) => s.kind === 'file')?.id;
  const sources = lists.connected.filter((l) => l.id !== own).map(({ id, name }) => {
    const snapshot = view.sources.find((s) => s.kind === 'library' && s.id === id);
    const state = states[`lib:${id}`];
    let word = null;
    if (!snapshot || !state?.indexed) word = state?.phase === 'failed' ? WORDS.commentsFailed : WORDS.indexing;
    else if (state.dirty || state.unchecked) word = WORDS.stale;
    return { id, name, state: word, colours: snapshot?.assets?.colors ?? [] };
  });
  return { usable: true, sources, notConnected: lists.notConnected.filter((l) => l.id !== own).map(({ name }) => ({ name })) };
}

/** What the lint client needs to compare with: the index, or a read of the libraries by the plugin. */
export function reuseDeps() {
  const index = indexForReuse();
  return { index, needsLibraries: index === null };
}
