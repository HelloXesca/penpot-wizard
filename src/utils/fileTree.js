// SRS-19: pure helpers for the File hierarchy panel and its store. The tree is the payload of
// GET_FILE_TREE: pages (level 1) holding layer nodes (level 2 and deeper).

/** Page (A-6): always a toggle. Layer: only with children or when its children were cut off. */
export function isExpandable(entry) {
  if (!entry) return false;
  if (entry.kind === 'page') return true;
  return (entry.node.children?.length ?? 0) > 0 || !!entry.node.childrenTruncated;
}

/** id -> { node, kind: 'page' | 'layer', pageId, parentId, level } for every page and layer. */
export function indexTree(tree) {
  const index = new Map();
  const add = (node, kind, pageId, parentId, level) => {
    index.set(node.id, { node, kind, pageId, parentId, level });
    for (const child of node.children ?? []) add(child, 'layer', pageId, node.id, level + 1);
  };
  for (const page of tree?.pages ?? []) add(page, 'page', page.id, null, 1);
  return index;
}

/** Ids of every node that has a toggle. */
export function expandableIds(tree) {
  const ids = new Set();
  for (const [id, entry] of indexTree(tree)) if (isExpandable(entry)) ids.add(id);
  return ids;
}

/** Flat, ordered list of the rows to show given the expanded set (FR-4.1, FR-4.5). */
export function visibleRows(tree, expanded) {
  const rows = [];
  const walk = (node, kind, level, parentId) => {
    const expandable = isExpandable({ node, kind });
    const isOpen = expandable && expanded.has(node.id);
    rows.push({ id: node.id, node, kind, level, parentId, expandable, expanded: isOpen });
    if (isOpen) for (const child of node.children ?? []) walk(child, 'layer', level + 1, node.id);
  };
  for (const page of tree?.pages ?? []) walk(page, 'page', 1, null);
  return rows;
}

/** FR-4.3: previous ids that still exist and are still expandable, plus the current page. */
export function nextExpanded(tree, previous) {
  const next = new Set();
  if (previous) {
    const alive = expandableIds(tree);
    for (const id of previous) if (alive.has(id)) next.add(id);
  }
  if (tree?.currentPageId) next.add(tree.currentPageId);
  return next;
}

/** FR-4.4: 'page' | 'board' | 'group' | 'component' | 'text' | 'other'. */
export function typeKind(entry) {
  if (entry.kind === 'page') return 'page';
  const { node } = entry;
  if (node.component || node.isMainComponent) return 'component';
  if (node.type === 'board' || node.type === 'group' || node.type === 'text') return node.type;
  return 'other';
}

/** FR-6.4 */
export function readAgoLabel(loadedAt, now) {
  if (loadedAt == null) return '';
  const seconds = Math.max(0, Math.floor((now - loadedAt) / 1000));
  if (seconds < 60) return 'Read just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `Read ${minutes} min ago`;
  return `Read ${Math.floor(minutes / 60)} h ago`;
}

/** FR-7.4: what was cut and where to see the rest; null when the tree is complete. */
export function truncatedNote(tree) {
  if (!tree?.truncated) return null;
  const n = tree.nodeCount ?? 0;
  switch (tree.truncatedReason) {
    case 'maxNodes':
      return `Showing the first ${n} layers. The file has more; open a board in Penpot's layers panel to see the rest.`;
    case 'maxDepth':
      return `Showing layers up to ${tree.caps?.maxDepth ?? 'a fixed number of'} levels deep. Deeper layers are not shown; use Penpot's layers panel to see them.`;
    case 'time':
      return `The file took too long to read. Showing the first ${n} layers; Refresh to try again.`;
    default:
      return `Showing the first ${n} layers. Some layers are not shown.`;
  }
}

/** FR-5.4 */
export function goToFailedNotice(name) {
  return `Couldn't go to "${name}". It may have been deleted or moved. Refresh to update the tree.`;
}

/** A-6: the muted row under an expanded node whose children were cut off. */
export function notShownText(node) {
  const more = typeof node.childCount === 'number' ? node.childCount - (node.children?.length ?? 0) : 0;
  return more > 0 ? `${more} more ${more === 1 ? 'layer' : 'layers'} not shown` : 'More layers not shown';
}
