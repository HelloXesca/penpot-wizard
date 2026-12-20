import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '@nanostores/react';
import {
  ArrowPathIcon,
  Bars3BottomLeftIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  DocumentIcon,
  FolderIcon,
  PuzzlePieceIcon,
  RectangleGroupIcon,
  Square2StackIcon,
  ViewfinderCircleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { $penpotTheme } from '@/stores/penpotStore';
import { $isFileTreePanelClosing } from '@/stores/fileTreePanelStore';
import {
  $fileTree,
  $fileTreeExpanded,
  collapseAll,
  collapseNode,
  dismissNotice,
  expandAll,
  expandNode,
  goToNode,
  loadFileTree,
  refreshFileTree,
  toggleNode,
} from '@/stores/fileTreeStore';
import { notShownText, readAgoLabel, truncatedNote, typeKind, visibleRows } from '@/utils/fileTree';
import styles from './FileTreePanel.module.css';

const KIND_ICON = {
  page: DocumentIcon,
  board: RectangleGroupIcon,
  group: FolderIcon,
  component: PuzzlePieceIcon,
  text: Bars3BottomLeftIcon,
  other: Square2StackIcon,
};
const KIND_LABEL = { page: 'Page', board: 'Board', group: 'Group', component: 'Component', text: 'Text', other: 'Layer' };

function TreeNode({ node, kind, level, ctx }) {
  const { expanded, focusId, currentPageId, setItem, onFocusNode } = ctx;
  const children = node.children ?? [];
  const expandable = kind === 'page' || children.length > 0 || !!node.childrenTruncated;
  const isOpen = expandable && expanded.has(node.id);
  const entry = { kind, node };
  const type = typeKind(entry);
  const Icon = KIND_ICON[type];
  const Chevron = isOpen ? ChevronDownIcon : ChevronRightIcon;
  const showComponentName = node.component?.name && node.component.name !== node.name;
  const isCurrentPage = kind === 'page' && node.id === currentPageId;

  const activate = () => {
    onFocusNode(node.id);
    if (expandable) toggleNode(node.id);
  };

  return (
    <li
      role="treeitem"
      aria-level={level}
      aria-expanded={expandable ? isOpen : undefined}
      aria-selected={false}
      aria-labelledby={`ft-${node.id}-kind ft-${node.id}-name`}
      tabIndex={node.id === focusId ? 0 : -1}
      data-node-id={node.id}
      ref={(el) => setItem(node.id, el)}
      className={styles.item}
    >
      <div className={`${styles.row} ${node.hidden ? styles.hidden : ''}`} style={{ '--level': level - 1 }}>
        <span className={styles.chevronSlot} onClick={activate}>
          {expandable ? <Chevron className={styles.chevron} aria-hidden="true" /> : null}
        </span>
        <Icon className={styles.typeIcon} aria-hidden="true" />
        <span id={`ft-${node.id}-kind`} className={styles.srOnly}>{KIND_LABEL[type]}</span>
        <span id={`ft-${node.id}-name`} className={styles.name} title={node.name} onClick={activate}>
          {node.name}
        </span>
        {showComponentName && <span className={styles.muted}>{node.component.name}</span>}
        {isCurrentPage && <span className={styles.muted}>current</span>}
        {node.hidden && <span className={styles.muted}>hidden</span>}
        <button
          type="button"
          tabIndex={-1}
          className={styles.goBtn}
          aria-label={`Go to ${node.name}`}
          title="Go to"
          onClick={(e) => {
            e.stopPropagation();
            goToNode(node.id);
          }}
        >
          <ViewfinderCircleIcon className={styles.goIcon} aria-hidden="true" />
        </button>
      </div>
      {isOpen && (
        <ul role="group" className={styles.group}>
          {children.map((child) => (
            <TreeNode key={child.id} node={child} kind="layer" level={level + 1} ctx={ctx} />
          ))}
          {kind === 'page' && children.length === 0 && !node.childrenTruncated && (
            <li className={styles.note} role="none" style={{ '--level': level }}>
              No layers on this page.
            </li>
          )}
          {node.childrenTruncated && (
            <li className={styles.note} role="none" style={{ '--level': level }}>
              {notShownText(node)}
            </li>
          )}
        </ul>
      )}
    </li>
  );
}

function FileTreePanel({ isOpen, onClose }) {
  const penpotTheme = useStore($penpotTheme);
  const isClosing = useStore($isFileTreePanelClosing);
  const { status, tree, error, notice, loadedAt } = useStore($fileTree);
  const expanded = useStore($fileTreeExpanded);
  const [focusedId, setFocusedId] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const items = useRef(new Map());

  useEffect(() => {
    if (isOpen) loadFileTree({ reset: true });
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [isOpen]);

  const rows = useMemo(() => (tree ? visibleRows(tree, expanded) : []), [tree, expanded]);
  const focusId = rows.some((r) => r.id === focusedId)
    ? focusedId
    : (rows.find((r) => r.id === tree?.currentPageId)?.id ?? rows[0]?.id ?? null);

  const shouldRender = isOpen || isClosing;
  if (!shouldRender) return null;

  const handleAnimationEnd = () => {
    if (isClosing) onClose();
  };

  const moveFocus = (id) => {
    setFocusedId(id);
    items.current.get(id)?.focus();
  };

  const onKeyDown = (e) => {
    if (e.target.getAttribute?.('role') !== 'treeitem') return; // A-12: buttons keep their own keys
    const id = e.target.getAttribute('data-node-id');
    const index = rows.findIndex((r) => r.id === id);
    const row = rows[index];
    if (!row) return;
    let handled = true;
    switch (e.key) {
      case 'ArrowDown':
        if (rows[index + 1]) moveFocus(rows[index + 1].id);
        break;
      case 'ArrowUp':
        if (rows[index - 1]) moveFocus(rows[index - 1].id);
        break;
      case 'Home':
        moveFocus(rows[0].id);
        break;
      case 'End':
        moveFocus(rows[rows.length - 1].id);
        break;
      case 'ArrowRight':
        if (row.expandable && !row.expanded) expandNode(id);
        else if (row.expanded && rows[index + 1]?.parentId === id) moveFocus(rows[index + 1].id);
        break;
      case 'ArrowLeft':
        if (row.expanded) collapseNode(id);
        else if (row.parentId) moveFocus(row.parentId);
        break;
      case 'Enter':
        goToNode(id);
        break;
      default:
        handled = false;
    }
    if (handled) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const ctx = {
    expanded,
    focusId,
    currentPageId: tree?.currentPageId ?? null,
    setItem: (id, el) => {
      if (el) items.current.set(id, el);
      else items.current.delete(id);
    },
    onFocusNode: moveFocus,
  };
  const note = truncatedNote(tree);
  const loading = status === 'loading';

  return createPortal(
    <div data-theme={penpotTheme} className={styles.themeWrapper}>
      <div
        className={`${styles.panel} ${isClosing ? styles.closing : ''}`}
        role="dialog"
        aria-label="File hierarchy"
        onAnimationEnd={handleAnimationEnd}
      >
        <div className={styles.toolbar}>
          <span className={styles.readAgo}>{readAgoLabel(loadedAt, now)}</span>
          <button type="button" className={styles.textBtn} onClick={expandAll} disabled={!tree}>
            Expand all
          </button>
          <button type="button" className={styles.textBtn} onClick={collapseAll} disabled={!tree}>
            Collapse all
          </button>
          <button
            type="button"
            className={styles.refreshBtn}
            aria-label="Refresh"
            title="Refresh"
            aria-busy={loading}
            disabled={loading}
            onClick={refreshFileTree}
          >
            <ArrowPathIcon className={`${styles.goIcon} ${loading ? styles.spin : ''}`} aria-hidden="true" />
          </button>
        </div>

        <div className={styles.body}>
          {loading && !tree && (
            <p className={styles.state} role="status">
              <span className={styles.spinner} aria-hidden="true" />
              Reading the file…
            </p>
          )}
          {status === 'error' && (
            <div className={styles.error} role="alert">
              <span>Couldn&apos;t read the file. {error}</span>
              <button type="button" className={styles.textBtn} onClick={() => loadFileTree()}>
                Retry
              </button>
            </div>
          )}
          {notice && (
            <div className={styles.notice} role="status">
              <span>{notice}</span>
              <button type="button" className={styles.dismiss} aria-label="Dismiss" onClick={dismissNotice}>
                <XMarkIcon className={styles.goIcon} aria-hidden="true" />
              </button>
            </div>
          )}
          {note && <p className={styles.truncated}>{note}</p>}
          {tree && (
            <ul role="tree" aria-label="Pages and layers" className={styles.tree} onKeyDown={onKeyDown}>
              {tree.pages.map((page) => (
                <TreeNode key={page.id} node={page} kind="page" level={1} ctx={ctx} />
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

export default FileTreePanel;
