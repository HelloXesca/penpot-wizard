// SRS-10 FR-11.2 to FR-11.4: focus shapes, viewport, active users.
import { openPage } from './pageWatch';
import { API10_QUERY_TYPES as Q } from './queryTypes';
import { fail, findShapeAnywhere, notApplied, ok, pp } from './common';

/** FR-11.2: opens the shapes' page if needed (a page read), selects them and zooms to them. */
export async function handleFocusShapes(payload) {
  const { shapeIds = [], select = true, zoom = true } = payload ?? {};
  const found = shapeIds.map((id) => [id, findShapeAnywhere(id)]);
  const missing = found.filter(([, f]) => !f).map(([id]) => id);
  if (missing.length) return fail(`Shapes not found: ${missing.join(', ')}.`);
  const pageIds = [...new Set(found.map(([, f]) => f.page.id))];
  if (pageIds.length > 1) return fail('The shapes are on different pages. Focus the shapes of one page at a time.');

  const target = found[0][1].page;
  let openedPage = null;
  if (pp().currentPage?.id !== target.id) {
    await openPage(target);
    if (pp().currentPage?.id !== target.id) return notApplied(`opening page "${target.name}"`);
    openedPage = { id: target.id, name: target.name };
  }
  const shapes = shapeIds.map((id) => pp().currentPage.getShapeById(id)).filter(Boolean);
  if (select) {
    pp().selection = shapes;
    const selected = new Set(Array.from(pp().selection ?? []).map((s) => s.id));
    if (shapeIds.some((id) => !selected.has(id))) return notApplied('selecting the shapes', { openedPage });
  }
  if (zoom) pp().viewport.zoomIntoView(shapes);
  return ok(`${openedPage ? `Opened page "${openedPage.name}". ` : ''}${select ? 'Selected' : 'Showing'} ${shapes.length} shape(s)${zoom ? ' and zoomed to them' : ''}.`, {
    shapeIds,
    ...(openedPage ? { openedPage } : {}),
  });
}

/** FR-11.3. */
export function handleSetViewport(payload) {
  const { zoom, fit } = payload ?? {};
  if (fit === undefined && zoom === undefined) return fail('Give zoom or fit.');
  const vp = pp().viewport;
  if (fit === 'all') vp.zoomToFitAll();
  else if (fit === 'reset') vp.zoomReset();
  if (zoom !== undefined) {
    vp.zoom = zoom;
    if (Math.abs(pp().viewport.zoom - zoom) > 1e-6) return notApplied(`zoom ${zoom}`);
  }
  return ok(`Viewport ${fit === 'all' ? 'fits everything' : fit === 'reset' ? 'reset to 100%' : `at zoom ${zoom}`}.`, {
    zoom: pp().viewport.zoom,
  });
}

/** FR-11.4, NFR-5: names and colours only; no ids, avatars or session ids. */
export function handleGetActiveUsers() {
  const users = Array.from(pp().activeUsers ?? []).map((u) => ({ name: u.name ?? 'Someone', color: u.color ?? null }));
  return ok(`${users.length} person(s) in the file now.`, { users });
}

export const viewportHandlers = {
  [Q.FOCUS_SHAPES]: { run: handleFocusShapes, gate: { pageRead: (_p, r) => !!r.payload?.openedPage } },
  [Q.SET_VIEWPORT]: { run: handleSetViewport, gate: {} },
  [Q.GET_ACTIVE_USERS]: { run: handleGetActiveUsers, gate: {} },
};
