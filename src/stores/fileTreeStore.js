// SRS-19 FR-3, FR-5, FR-6, FR-7: the file hierarchy the panel shows, loaded from the plugin on demand.
// Must not import the panel stores (headerPanels keeps those apart).
import { atom, computed } from 'nanostores';
import { ClientQueryType } from '@/types/types';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { expandableIds, goToFailedNotice, indexTree, nextExpanded } from '@/utils/fileTree';
import { buildSurfaceView, filterFlagged, focusIdsOf, mergeFlags, reuseFlags } from '@/utils/surfaceTree';

/** status: 'idle' | 'loading' | 'ready' | 'error' */
export const $fileTree = atom({ status: 'idle', tree: null, error: null, notice: null, requestId: 0, loadedAt: null });

// SRS-25 FR-4.8: 'system' is the design system view, which shows no tree
export const FILE_TREE_VIEWS = ['layers', 'surface', 'system'];
/** SRS-21 FR-1.3: the view. Session only, not persisted, not touched by loadFileTree. */
export const $fileTreeView = atom('layers');
/** SRS-21 FR-6.6: show only flagged layers and their ancestors. Session only. */
export const $fileTreeFlagsOnly = atom(false);
/** SRS-21 FR-1.4: expanded ids, one set per view. Always replaced, never mutated. */
export const $fileTreeExpandedByView = atom({ layers: new Set(), surface: new Set() });
/** Ids of the expanded pages and layers of the current view (read-only). */
const NO_IDS = new Set();
export const $fileTreeExpanded = computed([$fileTreeExpandedByView, $fileTreeView], (by, view) => by[view] ?? NO_IDS);

/** SRS-26 FR-4.8: the user's choice to open or close the Reuse section, for the session; null: not chosen. */
export const $reuseSectionOpen = atom(null);

const EMPTY_SURFACE = { tree: null, flags: new Map() };
const surfaceMemo = new WeakMap();
const filterMemo = new WeakMap(); // base tree -> flags -> filtered tree
const reuseMemo = new WeakMap(); // findings -> surface flags -> merged flags

/** SRS-26 FR-4.1: `{ pageId, findings }` of the Reuse rules that the lint lists, or null. The panel sets it. */
export const $fileTreeReuse = atom(null);

function flagsWith(flags, reuse, pageId) {
  if (!reuse || reuse.pageId !== pageId) return flags; // D-7: the open page only
  let byFlags = reuseMemo.get(reuse.findings);
  if (!byFlags) reuseMemo.set(reuse.findings, (byFlags = new WeakMap()));
  let merged = byFlags.get(flags);
  if (!merged) byFlags.set(flags, (merged = mergeFlags(flags, reuseFlags(reuse.findings))));
  return merged;
}

/** A-27: buildSurfaceView once per tree object. */
export function surfaceViewOf(tree) {
  if (tree == null) return EMPTY_SURFACE;
  let v = surfaceMemo.get(tree);
  if (!v) {
    v = buildSurfaceView(tree);
    surfaceMemo.set(tree, v);
  }
  return v;
}

/** The tree the panel renders for a view and the flags choice, plus the flags of every layer. */
export function shownFileTree(tree, view, flagsOnly, reuse = null) {
  if (tree == null) return { tree: null, flags: EMPTY_SURFACE.flags };
  const sv = surfaceViewOf(tree);
  const base = view === 'surface' ? sv.tree : tree;
  const flags = flagsWith(sv.flags, reuse, tree.currentPageId);
  if (!flagsOnly) return { tree: base, flags };
  let byFlags = filterMemo.get(base);
  if (!byFlags) filterMemo.set(base, (byFlags = new WeakMap()));
  let filtered = byFlags.get(flags);
  if (!filtered) byFlags.set(flags, (filtered = filterFlagged(base, flags)));
  return { tree: filtered, flags };
}

const shownNow = () => shownFileTree($fileTree.get().tree, $fileTreeView.get(), $fileTreeFlagsOnly.get(), $fileTreeReuse.get());

function setExpanded(view, set) {
  $fileTreeExpandedByView.set({ ...$fileTreeExpandedByView.get(), [view]: set });
}

/** A-25: every expandable id of the shown tree opens in the current view, so flagged rows are visible. */
function revealFlagged() {
  const shown = shownNow().tree;
  const view = $fileTreeView.get();
  if (!shown || view === 'system') return;
  setExpanded(view, new Set([...$fileTreeExpandedByView.get()[view], ...expandableIds(shown)]));
}

export function setFileTreeFlagsOnly(on) {
  $fileTreeFlagsOnly.set(!!on);
  if (on) revealFlagged();
}
export const toggleFileTreeFlagsOnly = () => setFileTreeFlagsOnly(!$fileTreeFlagsOnly.get());

export function setFileTreeReuse(reuse) {
  const first = !$fileTreeReuse.get() && !!reuse;
  $fileTreeReuse.set(reuse);
  // flags that arrive after "Flags only" was chosen are shown; later checks keep what the user closed
  if (first && $fileTreeFlagsOnly.get()) revealFlagged();
}

/** FR-1.3, D-17: switching views reads nothing; every read already carries geometry. */
export function setFileTreeView(view) {
  if (!FILE_TREE_VIEWS.includes(view) || view === $fileTreeView.get()) return;
  $fileTreeView.set(view);
  if ($fileTreeFlagsOnly.get()) revealFlagged();
}

let transport = null;
let clock = () => Date.now();
const send = (type, payload) => (transport ?? sendMessageToPlugin)(type, payload);

/** The panel's transport, shared with fileTreeThumbsStore so tests inject one fake. */
export const fileTreeSend = (type, payload) => send(type, payload);

export function __setFileTreeTransport(fn) {
  transport = fn;
}
export function __setFileTreeClock(fn) {
  clock = fn ?? (() => Date.now());
}
export function resetFileTreeStoreForTests() {
  transport = null;
  clock = () => Date.now();
  $fileTree.set({ status: 'idle', tree: null, error: null, notice: null, requestId: 0, loadedAt: null });
  $fileTreeView.set('layers');
  $fileTreeFlagsOnly.set(false);
  $fileTreeReuse.set(null);
  $fileTreeExpandedByView.set({ layers: new Set(), surface: new Set() });
}

const patch = (p) => $fileTree.set({ ...$fileTree.get(), ...p });
const failed = (res) => !res?.success || !!res.payload?.pluginUnavailable;

/**
 * FR-6.1, FR-6.2, FR-6.3. `reset` (the panel opens): drop the old tree and expand only the current
 * page. Without it (Refresh, Retry): keep the old tree on screen while loading and keep the expanded ids.
 * Only the latest request is applied.
 */
export async function loadFileTree({ reset = false } = {}) {
  const requestId = $fileTree.get().requestId + 1;
  patch({ requestId, status: 'loading', error: null, notice: null, ...(reset ? { tree: null, loadedAt: null } : {}) });
  if (reset) $fileTreeExpandedByView.set({ layers: new Set(), surface: new Set() });
  let res;
  let thrown = null;
  try {
    res = await send(ClientQueryType.GET_FILE_TREE, { fromPanel: true, geometry: true });
  } catch (err) {
    thrown = err;
  }
  if ($fileTree.get().requestId !== requestId) return;
  if (thrown || failed(res) || !Array.isArray(res.payload?.pages)) {
    const error = thrown
      ? thrown instanceof Error ? thrown.message : String(thrown)
      : res?.payload?.pluginUnavailable ? 'Penpot is not connected.' : res?.message || 'Unknown error.';
    patch({ status: 'error', error });
    return;
  }
  const tree = res.payload;
  patch({ status: 'ready', tree, error: null, loadedAt: clock() });
  const prev = $fileTreeExpandedByView.get();
  $fileTreeExpandedByView.set({
    layers: nextExpanded(tree, reset ? null : prev.layers),
    surface: nextExpanded(surfaceViewOf(tree).tree, reset ? null : prev.surface),
  });
  if ($fileTreeFlagsOnly.get()) revealFlagged();
}

export const refreshFileTree = () => loadFileTree();

export function expandNode(id) {
  if (!expandableIds(shownNow().tree).has(id)) return;
  const view = $fileTreeView.get();
  setExpanded(view, new Set($fileTreeExpandedByView.get()[view]).add(id));
}

export function collapseNode(id) {
  const view = $fileTreeView.get();
  const next = new Set($fileTreeExpandedByView.get()[view]);
  if (next.delete(id)) setExpanded(view, next);
}

export function toggleNode(id) {
  if ($fileTreeExpanded.get().has(id)) collapseNode(id);
  else expandNode(id);
}

/** FR-4.6 */
export function expandAll() {
  const { tree } = shownNow();
  if (tree) setExpanded($fileTreeView.get(), expandableIds(tree));
}

export function collapseAll() {
  setExpanded($fileTreeView.get(), new Set());
}

export function dismissNotice() {
  patch({ notice: null });
}

/**
 * FR-5: select and zoom to a layer, or open a page. The panel stays open and the tree is not re-read.
 * Only a go-to that opened another page updates which page is current (A-9). Returns true on success.
 */
export async function goToNode(id) {
  const { tree } = $fileTree.get();
  const entry = indexTree(tree).get(id);
  if (!entry) return false;
  const name = entry.node.name;
  // FR-3.9: in By surface a stack row selects every member.
  const shapeIds = $fileTreeView.get() === 'surface'
    ? focusIdsOf(indexTree(surfaceViewOf(tree).tree).get(id)?.node ?? { id })
    : [id];
  let res;
  try {
    res = entry.kind === 'page'
      ? await send(ClientQueryType.OPEN_PAGE, { pageId: id, fromPanel: true })
      : await send(ClientQueryType.FOCUS_SHAPES, { shapeIds, select: true, zoom: true, fromPanel: true });
  } catch {
    res = null;
  }
  const newPageId = entry.kind === 'page' ? id : res?.payload?.openedPage?.id;
  const failedCall = failed(res);
  // A-9: a page that was opened counts even when the later select failed (FOCUS_SHAPES reports openedPage).
  const opened = newPageId && (!failedCall || entry.kind !== 'page');
  const current = $fileTree.get();
  let nextTree = current.tree;
  if (opened && nextTree && nextTree.currentPageId !== newPageId) {
    nextTree = {
      ...nextTree,
      currentPageId: newPageId,
      pages: nextTree.pages.map((p) => ({ ...p, isCurrent: p.id === newPageId })),
    };
  }
  if (failedCall) {
    patch({ notice: goToFailedNotice(name), tree: nextTree });
    return false;
  }
  patch({ notice: null, tree: nextTree });
  return true;
}
