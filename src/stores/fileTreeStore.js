// SRS-19 FR-3, FR-5, FR-6, FR-7: the file hierarchy the panel shows, loaded from the plugin on demand.
// Must not import the panel stores (headerPanels keeps those apart).
import { atom } from 'nanostores';
import { ClientQueryType } from '@/types/types';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { expandableIds, goToFailedNotice, indexTree, nextExpanded } from '@/utils/fileTree';

/** status: 'idle' | 'loading' | 'ready' | 'error' */
export const $fileTree = atom({ status: 'idle', tree: null, error: null, notice: null, requestId: 0, loadedAt: null });
/** Ids of the expanded pages and layers; always replaced, never mutated. */
export const $fileTreeExpanded = atom(new Set());

let transport = null;
let clock = () => Date.now();
const send = (type, payload) => (transport ?? sendMessageToPlugin)(type, payload);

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
  $fileTreeExpanded.set(new Set());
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
  if (reset) $fileTreeExpanded.set(new Set());
  let res;
  let thrown = null;
  try {
    res = await send(ClientQueryType.GET_FILE_TREE, { fromPanel: true });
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
  $fileTreeExpanded.set(nextExpanded(tree, reset ? null : $fileTreeExpanded.get()));
}

export const refreshFileTree = () => loadFileTree();

const expandableInTree = (id) => expandableIds($fileTree.get().tree).has(id);

export function expandNode(id) {
  if (!expandableInTree(id)) return;
  $fileTreeExpanded.set(new Set($fileTreeExpanded.get()).add(id));
}

export function collapseNode(id) {
  const next = new Set($fileTreeExpanded.get());
  if (next.delete(id)) $fileTreeExpanded.set(next);
}

export function toggleNode(id) {
  if ($fileTreeExpanded.get().has(id)) collapseNode(id);
  else expandNode(id);
}

/** FR-4.6 */
export function expandAll() {
  const { tree } = $fileTree.get();
  if (tree) $fileTreeExpanded.set(expandableIds(tree));
}

export function collapseAll() {
  $fileTreeExpanded.set(new Set());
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
  let res;
  try {
    res = entry.kind === 'page'
      ? await send(ClientQueryType.OPEN_PAGE, { pageId: id, fromPanel: true })
      : await send(ClientQueryType.FOCUS_SHAPES, { shapeIds: [id], select: true, zoom: true, fromPanel: true });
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
