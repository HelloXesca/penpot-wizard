// SRS-10 FR-2: pages. Quint: inv_pagesSound (delete-page refuses the last page), G_PAGE_CHECK.
import { openPage } from './pageWatch';
import { API10_QUERY_TYPES as Q } from './queryTypes';
import { brief, capList, errorText, fail, notApplied, ok, pageById, pagesOf, pp } from './common';
import { curateShapeOutput } from '../utils';

const topBoards = (page) =>
  Array.from(page.root?.children ?? [])
    .filter((s) => s.type === 'board')
    .map((b) => ({ id: b.id, name: b.name, width: b.width, height: b.height }));

const guidesOf = (list) =>
  Array.from(list ?? []).map((g) => ({ orientation: g.orientation, position: g.position, ...(g.board ? { boardId: g.board.id } : {}) }));

export function handleGetPages() {
  const current = pp()?.currentPage?.id;
  const pages = pagesOf().map((page) => ({
    id: page.id,
    name: page.name,
    isCurrent: page.id === current,
    shapeCount: Array.from(page.findShapes?.({}) ?? []).length,
    boards: topBoards(page),
  }));
  return ok(`Found ${pages.length} page(s).`, { pages, currentPageId: current ?? null });
}

/** FR-2.2: what get-current-page returns, for any page; shapes capped (FR-1.4). */
export function handleGetPage(payload) {
  const { pageId, limit = 200 } = payload ?? {};
  const page = pageId ? pageById(pageId) : pp()?.currentPage;
  if (!page) return fail(`Page ${pageId} not found. Use get-pages to list pages.`);
  const shapes = capList(page.findShapes?.({}) ?? [], limit);
  const components = Array.from(pp()?.library?.local?.components ?? []).map((c) => ({ id: c.id, name: c.name, path: c.path }));
  return ok(`Page "${page.name}" retrieved.`, {
    id: page.id,
    name: page.name,
    isCurrent: page.id === pp()?.currentPage?.id,
    shapes: shapes.items.map(curateShapeOutput),
    ...(shapes.truncated ? { truncated: true, total: shapes.total } : {}),
    components,
    flows: Array.from(page.flows ?? []).map((f) => ({ name: f.name, startingBoardId: f.startingBoard?.id })),
    rulerGuides: guidesOf(page.rulerGuides),
  });
}

export async function handleCreatePage(payload) {
  const { name, open = false } = payload ?? {};
  const page = pp().createPage();
  if (!page) return fail('Penpot did not create the page.');
  if (name) page.name = name;
  if (open) await openPage(page);
  const after = pageById(page.id);
  // a failure after the page was opened says so (SRS-37 FR-7.1)
  const left = open && pp().currentPage?.id === page.id ? { openedPage: { id: page.id, name } } : {};
  if (!after) return notApplied('the new page', left);
  if (name && after.name !== name) return notApplied(`the page name "${name}"`, { pageId: page.id, ...left });
  if (open && pp().currentPage?.id !== page.id) return notApplied('opening the new page', { pageId: page.id });
  return ok(`Page "${after.name}" created${open ? ' and opened' : ''}.`, { pageId: page.id, name: after.name, opened: !!open });
}

export function handleModifyPage(payload) {
  const { pageId, name } = payload ?? {};
  const page = pageById(pageId);
  if (!page) return fail(`Page ${pageId} not found. Use get-pages to list pages.`);
  page.name = name;
  if (pageById(pageId)?.name !== name) return notApplied(`the page name "${name}"`);
  return ok(`Page renamed to "${name}".`, { pageId, name });
}

export async function handleDeletePage(payload) {
  const { pageId } = payload ?? {};
  const pages = pagesOf();
  const index = pages.findIndex((p) => p.id === pageId);
  if (index < 0) return fail(`Page ${pageId} not found. Use get-pages to list pages.`);
  if (pages.length === 1) return fail(`Page "${pages[0].name}" is the only page of the file and cannot be deleted.`);
  const page = pages[index];
  let opened = null;
  if (pp().currentPage?.id === pageId) {
    const neighbour = pages[index + 1] ?? pages[index - 1];
    await openPage(neighbour);
    opened = { id: neighbour.id, name: neighbour.name };
  }
  const name = page.name;
  // from here on a failure says which page it left open (SRS-37 FR-7.1)
  const left = opened ? { openedPage: opened } : {};
  try {
    page.remove();
  } catch (err) {
    return fail(errorText(err), left);
  }
  if (pageById(pageId)) return notApplied(`deleting page "${name}"`, left);
  return ok(`Page "${name}" deleted.${opened ? ` The user is now on page "${opened.name}".` : ''}`, { pageId, name, ...(opened ? { openedPage: opened } : {}) });
}

export async function handleOpenPage(payload) {
  const { pageId } = payload ?? {};
  const page = pageById(pageId);
  if (!page) return fail(`Page ${pageId} not found. Use get-pages to list pages.`);
  await openPage(page);
  if (pp().currentPage?.id !== pageId) return notApplied(`opening page "${page.name}"`);
  return ok(`Page "${page.name}" is open.`, { pageId, name: page.name, boards: topBoards(page) });
}

/** FR-2.8. Page guides when no boardId; Penpot writes only to the open page (S-2). */
export function handleSetRulerGuides(payload) {
  const { boardId, add = [], removeAll = false } = payload ?? {};
  const page = pp().currentPage;
  let target = page;
  if (boardId) {
    target = page.getShapeById(boardId);
    if (!target || target.type !== 'board') return fail(`Board ${boardId} not found on page "${page.name}".`);
  }
  if (removeAll) for (const g of Array.from(target.rulerGuides ?? [])) target.removeRulerGuide(g);
  for (const { orientation, value } of add) target.addRulerGuide(orientation, value);
  const after = guidesOf((boardId ? page.getShapeById(boardId) : pp().currentPage).rulerGuides);
  if (removeAll && after.length !== add.length) return notApplied('the ruler guides', { rulerGuides: after });
  for (const { orientation, value } of add) {
    if (!after.some((g) => g.orientation === orientation && g.position === value)) return notApplied(`the ${orientation} guide at ${value}`, { rulerGuides: after });
  }
  return ok(`${boardId ? `Board "${target.name}"` : `Page "${page.name}"`} has ${after.length} ruler guide(s).`, { rulerGuides: after, target: boardId ? brief(target) : { pageId: page.id } });
}

export const pageHandlers = {
  [Q.GET_PAGES]: { run: handleGetPages, gate: { pageRead: true } },
  [Q.GET_PAGE]: { run: handleGetPage, gate: { pageRead: (p) => !p?.pageId || p.pageId === pp()?.currentPage?.id } },
  [Q.CREATE_PAGE]: { run: handleCreatePage, gate: { undo: true, pageRead: (p) => !!p?.open } },
  [Q.MODIFY_PAGE]: { run: handleModifyPage, gate: { undo: true } },
  [Q.DELETE_PAGE]: { run: handleDeletePage, gate: { undo: true, destructive: true, operation: 'delete-page', pageRead: (_p, r) => !!r.payload?.openedPage } },
  [Q.OPEN_PAGE]: { run: handleOpenPage, gate: { pageRead: true } },
  [Q.SET_RULER_GUIDES]: { run: handleSetRulerGuides, gate: { undo: true, pageWrite: true } },
};
