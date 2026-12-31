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
  NoSymbolIcon,
  PhotoIcon,
  PuzzlePieceIcon,
  RectangleGroupIcon,
  Square2StackIcon,
  StopIcon,
  ViewfinderCircleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { $penpotTheme } from '@/stores/penpotStore';
import { $isFileTreePanelClosing } from '@/stores/fileTreePanelStore';
import {
  $fileTree,
  $fileTreeExpanded,
  $fileTreeFlagsOnly,
  $fileTreeView,
  FILE_TREE_VIEWS,
  collapseAll,
  collapseNode,
  dismissNotice,
  expandAll,
  expandNode,
  goToNode,
  loadFileTree,
  refreshFileTree,
  setFileTreeReuse,
  setFileTreeView,
  shownFileTree,
  toggleFileTreeFlagsOnly,
  toggleNode,
} from '@/stores/fileTreeStore';
import { $fileTreeThumbs, cropPlanOf, dropThumbnails, setVisibleThumbRows } from '@/stores/fileTreeThumbsStore';
import { $beautyLint, $beautyView } from '@/stores/beautyLintStore';
import { isReuseRule } from '@/utils/beautyRulesInfo';
import { observeVisibleRows } from '@/utils/rowVisibility';
import { THUMB_PX, previewSize, thumbSlotKind } from '@/utils/thumbnailQueue';
import { cropLayout, fitSize, rowThumb } from '@/utils/thumbnailCrop';
import { boxOf } from '@/utils/surfaceTree';
import { notShownText, readAgoLabel, truncatedNote, visibleRows } from '@/utils/fileTree';
import { flagsLabel, iconKind, roleLabel, rowFlags, stackedLabel, summaryParts, surfaceTruncatedNote, heldFlags } from '@/utils/surfaceTree';
import ReuseSection from './ReuseSection';
import DesignSystemView from './DesignSystemView';
import styles from './FileTreePanel.module.css';

const KIND_ICON = {
  page: DocumentIcon,
  board: RectangleGroupIcon,
  group: FolderIcon,
  component: PuzzlePieceIcon,
  text: Bars3BottomLeftIcon,
  shape: StopIcon,
  image: PhotoIcon,
  other: Square2StackIcon,
};
const KIND_LABEL = { page: 'Page', board: 'Board', group: 'Group', component: 'Component', text: 'Text', shape: 'Shape', image: 'Image', other: 'Layer' };
const VIEW_LABEL = { layers: 'Layers', surface: 'By surface', system: 'Design system' };

/** FR-8.7, FR-8.9: the preview of a row; a crop row previews its cropped box (D-22). */
function previewOf(node, rt, rect) {
  const box = rt.crop ? rt.crop.box : boxOf(node);
  return { id: node.id, key: rt.key, name: node.name, rect, size: previewSize(box), crop: rt.crop };
}

function TreeNode({ node, kind, level, ctx, pageId }) {
  const { expanded, focusId, currentPageId, setItem, onFocusNode } = ctx;
  const [brokenUrl, setBrokenUrl] = useState(null); // FR-8.4: an image that cannot be shown counts as failed
  const children = node.children ?? [];
  const expandable = kind === 'page' || children.length > 0 || !!node.childrenTruncated;
  const isOpen = expandable && expanded.has(node.id);
  const entry = { kind, node };
  const type = iconKind(entry);
  const Icon = KIND_ICON[type];
  const Chevron = isOpen ? ChevronDownIcon : ChevronRightIcon;
  const showComponentName = node.component?.name && node.component.name !== node.name;
  const isCurrentPage = kind === 'page' && node.id === currentPageId;
  const flagIds = kind === 'page' ? [] : rowFlags(node, ctx.flags);
  const flagText = flagsLabel(flagIds);
  const role = roleLabel(node.role);
  const stackText = stackedLabel(node);
  const summaryText = node.summary?.text ?? null;
  const labelledBy = [
    `ft-${node.id}-kind`,
    `ft-${node.id}-name`,
    role && `ft-${node.id}-role`,
    stackText && `ft-${node.id}-stack`,
    flagText && `ft-${node.id}-flags`,
  ].filter(Boolean).join(' ');
  const rt = rowThumb(ctx.thumbs, node, ctx.cropScreenOf(node.id));
  const slotKind = thumbSlotKind({ node, kind, pageId }, currentPageId);
  const slotState = kind === 'page' ? 'page' : slotKind === 'none' ? 'empty' : slotKind === 'other-page' ? 'other-page' : (brokenUrl != null && brokenUrl === rt.url && rt.status === 'ready' ? 'failed' : rt.status);
  const previewOpen = ctx.preview?.id === node.id;
  const describedBy = [summaryText && `ft-${node.id}-summary`, previewOpen && 'ft-preview'].filter(Boolean).join(' ') || undefined;
  const goLabel = stackText ? `Go to ${node.name} and ${node.stackedCount} stacked` : `Go to ${node.name}`;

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
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      tabIndex={node.id === focusId ? 0 : -1}
      data-node-id={node.id}
      ref={(el) => setItem(node.id, el)}
      className={styles.item}
      data-block={kind === 'page' ? 'page' : level === 2 && node.type === 'board' ? 'screen' : undefined}
    >
      <div
        className={`${styles.row} ${node.hidden ? styles.hidden : ''}`}
        style={{ '--level': level - 1 }}
        ref={(el) => ctx.setRow(node.id, el)}
      >
        <span className={styles.chevronSlot} onClick={activate}>
          {expandable ? <Chevron className={styles.chevron} aria-hidden="true" /> : null}
        </span>
        <span
          className={styles.thumb}
          data-thumb={slotState}
          data-thumb-id={node.id}
          {...(slotState === 'other-page'
            ? { role: 'img', 'aria-label': 'Open this page to see thumbnails', title: 'Open this page to see thumbnails' }
            : slotState === 'failed'
              ? { role: 'img', 'aria-label': 'No preview', title: 'No preview' }
              : { 'aria-hidden': 'true' })}
          onMouseEnter={
            slotState === 'ready' && rt.url
              ? (e) => {
                  if (rt.crop || boxOf(node)) ctx.onPreview(previewOf(node, rt, e.currentTarget.getBoundingClientRect()));
                }
              : undefined
          }
          onMouseLeave={slotState === 'ready' ? () => ctx.onPreview(null) : undefined}
        >
          {slotState === 'ready' && rt.url && !rt.crop && (
            <img className={styles.thumbImg} src={rt.url} alt={`Preview of ${node.name}`} draggable={false} onError={() => setBrokenUrl(rt.url)} />
          )}
          {slotState === 'ready' && rt.url && rt.crop && (() => {
            const L = cropLayout(rt.crop.frame, rt.crop.box, fitSize(rt.crop.box, THUMB_PX));
            return (
              <span className={styles.thumbCrop} data-thumb-crop="" style={{ width: L.width, height: L.height }}>
                <img
                  className={styles.thumbCropImg}
                  src={rt.url}
                  alt={`Preview of ${node.name}`}
                  draggable={false}
                  onError={() => setBrokenUrl(rt.url)}
                  style={{ width: L.imgWidth, height: L.imgHeight, left: L.left, top: L.top }}
                />
              </span>
            );
          })()}
          {slotState === 'loading' && <span className={styles.thumbSpin} data-thumb-spinner="" />}
          {slotState === 'page' && <DocumentIcon className={styles.thumbPage} aria-hidden="true" />}
          {slotState === 'failed' && <NoSymbolIcon className={styles.thumbFail} aria-hidden="true" />}
        </span>
        <Icon className={styles.typeIcon} data-kind={type} aria-hidden="true" />
        <span id={`ft-${node.id}-kind`} className={styles.srOnly}>{KIND_LABEL[type]}</span>
        <span id={`ft-${node.id}-name`} className={styles.name} title={node.name} onClick={activate}>
          {node.name}
        </span>
        {flagText && (
          <span
            id={`ft-${node.id}-flags`}
            className={styles.flagDot}
            role="img"
            aria-label={flagText}
            title={flagText}
            data-flags={flagIds.join(' ')}
          />
        )}
        <span className={styles.tags}>
          {role && (
            <span id={`ft-${node.id}-role`} className={styles.chip} data-tag="role" data-role={node.role} title={role}>{role}</span>
          )}
          {node.notGrouped && <span className={styles.chip} data-tag="not-grouped" title="not grouped">not grouped</span>}
          {stackText && (
            <span
              id={`ft-${node.id}-stack`}
              className={styles.chip}
              data-tag="stacked"
              title={(node.stackMembers ?? []).map((m) => m.name).join(', ')}
            >
              {stackText}
            </span>
          )}
          {showComponentName && <span className={styles.muted}>{node.component.name}</span>}
          {isCurrentPage && <span className={styles.muted}>current</span>}
          {node.hidden && <span className={styles.muted}>hidden</span>}
        </span>
        <button
          type="button"
          tabIndex={-1}
          className={styles.goBtn}
          aria-label={goLabel}
          title="Go to"
          onClick={(e) => {
            e.stopPropagation();
            goToNode(node.id);
          }}
        >
          <ViewfinderCircleIcon className={styles.goIcon} aria-hidden="true" />
        </button>
      </div>
      {summaryText && (
        <div id={`ft-${node.id}-summary`} className={styles.summary} style={{ '--level': level - 1 }}>
          {summaryParts(node.summary).map((p, i) => (
            <span key={i}>
              {i > 0 && ' \u00b7 '}
              <span className={styles.count} data-kind={p.kind ?? undefined}>{p.n}</span>
              {' ' + p.word}
            </span>
          ))}
        </div>
      )}
      {isOpen && (
        <ul
          role="group"
          className={styles.group}
          data-nesting={node.notGrouped ? 'surface' : 'real'}
          style={{ '--level': level }}
        >
          {children.map((child) => (
            <TreeNode key={child.id} node={child} kind="layer" level={level + 1} ctx={ctx} pageId={pageId} />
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
  const view = useStore($fileTreeView);
  const flagsOnly = useStore($fileTreeFlagsOnly);
  const [focusedId, setFocusedId] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const items = useRef(new Map());
  const thumbs = useStore($fileTreeThumbs);
  const rowEls = useRef(new Map());
  const bodyRef = useRef(null);
  const [previewState, setPreview] = useState(null);
  // FR-8.7: the preview exists only while its thumbnail is ready.
  const previewUrl = previewState && thumbs.get(previewState.key)?.status === 'ready' ? thumbs.get(previewState.key).url : null;
  const preview = previewUrl ? previewState : null;
  useEffect(() => {
    if (previewState && !previewUrl) setPreview(null);
  }, [previewState, previewUrl]);

  useEffect(() => {
    if (isOpen) loadFileTree({ reset: true });
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [isOpen]);

  const plan = tree && view === 'surface' ? cropPlanOf(tree) : null;
  const cropScreenOf = (id) => plan?.screenOfRow.get(id) ?? null;
  // SRS-26 FR-4.1, FR-4.9: what Page check lists of the Reuse rules flags its rows
  const lintView = useStore($beautyView);
  const lintScope = useStore($beautyLint).result?.scope ?? null;
  const lintPage = lintScope?.pageId ?? null;
  const checked = useMemo(
    () => (lintPage
      ? { pageId: lintPage, findings: [...lintView.warnings, ...lintView.hints].filter((f) => isReuseRule(f.rule)) }
      : null),
    [lintView, lintPage],
  );
  // the flags of the last check of the page stay while a selection is checked; adjusted while rendering
  const [held, setHeld] = useState({ of: null, reuse: null });
  if (held.of !== checked) {
    setHeld({ of: checked, reuse: checked && lintScope.kind === 'selection' ? heldFlags(held.reuse, checked, lintScope.shapeIds) : checked });
  }
  const { reuse } = held;
  useEffect(() => setFileTreeReuse(reuse), [reuse]);
  const shown = shownFileTree(tree, view, flagsOnly, reuse);
  const system = view === 'system';
  const shownTree = system ? null : shown.tree;
  const rows = useMemo(() => (shownTree ? visibleRows(shownTree, expanded) : []), [shownTree, expanded]);
  const focusId = rows.some((r) => r.id === focusedId)
    ? focusedId
    : (rows.find((r) => r.id === tree?.currentPageId)?.id ?? rows[0]?.id ?? null);

  // SRS-21 FR-8.3: report the rows on screen so only those are requested.
  useEffect(() => {
    if (!isOpen) {
      setVisibleThumbRows([]);
      return undefined;
    }
    const elements = new Map();
    for (const r of rows) {
      const el = r.kind === 'layer' ? rowEls.current.get(r.id) : null;
      if (el) elements.set(r.id, el);
    }
    return observeVisibleRows({ root: bodyRef.current, elements, onChange: setVisibleThumbRows });
  }, [isOpen, rows]);

  // FR-8.4: closing the panel drops every thumbnail.
  useEffect(() => {
    if (!isOpen) {
      setVisibleThumbRows([]);
      dropThumbnails();
      setPreview(null);
    }
  }, [isOpen]);
  useEffect(() => () => {
    setVisibleThumbRows([]);
    dropThumbnails();
  }, []);

  // FR-8.9: a crop preview belongs to one view; switching view closes it.
  useEffect(() => setPreview(null), [view]);

  // FR-8.7: Escape closes the preview first.
  useEffect(() => {
    if (!preview) return undefined;
    const onEsc = (e) => {
      if (e.key !== 'Escape') return;
      setPreview(null);
      e.preventDefault();
      e.stopPropagation();
    };
    document.addEventListener('keydown', onEsc, true);
    return () => document.removeEventListener('keydown', onEsc, true);
  }, [preview]);

  const shouldRender = isOpen || isClosing;
  if (!shouldRender) return null;

  const handleAnimationEnd = () => {
    if (isClosing) onClose();
  };

  const moveFocus = (id) => {
    setPreview(null);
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
      case ' ': {
        const rt = rowThumb(thumbs, row.node, cropScreenOf(id));
        const slot = rowEls.current.get(id)?.querySelector('[data-thumb="ready"]');
        if (preview?.id === id) setPreview(null);
        else if (rt.status === 'ready' && rt.url && (rt.crop || boxOf(row.node)) && slot) {
          setPreview(previewOf(row.node, rt, slot.getBoundingClientRect()));
        } else handled = false; // nothing to preview: Space keeps its default
        break;
      }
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
    flags: shown.flags,
    view,
    setItem: (id, el) => {
      if (el) items.current.set(id, el);
      else items.current.delete(id);
    },
    onFocusNode: moveFocus,
    thumbs,
    cropScreenOf,
    preview,
    onPreview: setPreview,
    setRow: (id, el) => {
      if (el) rowEls.current.set(id, el);
      else rowEls.current.delete(id);
    },
  };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
  const baseNote = truncatedNote(tree);
  const note = view === 'surface' ? surfaceTruncatedNote(baseNote) : baseNote;
  const noFlagged = !!shownTree && flagsOnly && shownTree.pages.length === 0;

  const onViewKeyDown = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const at = FILE_TREE_VIEWS.indexOf(view);
    const next = FILE_TREE_VIEWS[(at + step + FILE_TREE_VIEWS.length) % FILE_TREE_VIEWS.length];
    setFileTreeView(next);
    e.currentTarget.querySelector(`[data-view="${next}"]`)?.focus();
  };
  const loading = status === 'loading';

  return createPortal(
    <div data-theme={penpotTheme} className={styles.themeWrapper}>
      <div
        className={`${styles.panel} ${isClosing ? styles.closing : ''}`}
        role="dialog"
        aria-label="Diagnosis"
        onAnimationEnd={handleAnimationEnd}
      >
        <div className={styles.viewBar}>
          <div role="radiogroup" aria-label="View" className={styles.segmented} onKeyDown={onViewKeyDown}>
            {FILE_TREE_VIEWS.map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={view === v}
                tabIndex={view === v ? 0 : -1}
                data-view={v}
                onClick={() => setFileTreeView(v)}
              >
                {VIEW_LABEL[v]}
              </button>
            ))}
          </div>
          {!system && (
            <button
              type="button"
              className={styles.toggleBtn}
              aria-pressed={flagsOnly}
              disabled={!tree}
              onClick={toggleFileTreeFlagsOnly}
            >
              Flags only
            </button>
          )}
        </div>

        {!system && (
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
        )}

        <div className={styles.body} ref={bodyRef} onScroll={() => setPreview(null)}>
          {system ? <DesignSystemView /> : (
            <>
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
              {noFlagged && (
                <p className={styles.state} role="status">
                  No flagged layers. Turn off Flags only to see every layer.
                </p>
              )}
              <ReuseSection />
              {shownTree && !noFlagged && (
                <ul role="tree" aria-label="Pages and layers" className={styles.tree} onKeyDown={onKeyDown} onBlur={() => setPreview(null)}>
                  {shownTree.pages.map((page) => (
                    <TreeNode key={page.id} node={page} kind="page" level={1} ctx={ctx} pageId={page.id} />
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
      {preview && (() => {
        const k = Math.min(1, (window.innerWidth - 34) / preview.size.width, (window.innerHeight - 34) / preview.size.height);
        const pw = Math.max(1, Math.round(preview.size.width * k));
        const ph = Math.max(1, Math.round(preview.size.height * k));
        return (
        <div
          id="ft-preview"
          role="tooltip"
          className={styles.preview}
          style={{
            left: clamp(preview.rect.right + 8, 8, window.innerWidth - pw - 24),
            top: clamp(preview.rect.top - 4, 8, window.innerHeight - ph - 24),
          }}
        >
          {preview.crop ? (() => {
            const L = cropLayout(preview.crop.frame, preview.crop.box, { width: pw, height: ph });
            return (
              <div className={styles.thumbCrop} data-thumb-crop="" style={{ width: pw, height: ph }}>
                <img
                  className={styles.thumbCropImg}
                  src={previewUrl}
                  alt={`Preview of ${preview.name}`}
                  style={{ width: L.imgWidth, height: L.imgHeight, left: L.left, top: L.top }}
                />
              </div>
            );
          })() : (
            <img src={previewUrl} alt={`Preview of ${preview.name}`} style={{ width: pw, height: ph }} />
          )}
        </div>
        );
      })()}
    </div>,
    document.body
  );
}

export default FileTreePanel;
