// LINT_DESIGN: reads the plain tree for the beauty lint, read only (SRS-15 FR-1.2, FR-1.6, NFR-1).
// Plugin realm. The engine (beautyLint.js and beautyRules/) runs in the panel, see
// src/utils/beautyLintClient.js, so lint work never blocks Penpot's tab and stays out of plugin.js.
import { safeName } from '../utils/selectionContext';
import { buildLintTree } from './beautyTree';

const MAX_SHAPE_IDS = 50;

/** FR-1.6: waits for Penpot's layout. Never throws. 'ok' | 'timeout' | 'missing'. */
export async function waitForLayout(ms = 500, pp = globalThis.penpot) {
  if (typeof pp?.waitForLayoutUpdate !== 'function') return 'missing';
  let timer;
  try {
    const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve('timeout'), ms + 50); });
    return await Promise.race([Promise.resolve(pp.waitForLayoutUpdate(ms)).then(() => 'ok'), timeout]);
  } catch {
    return 'timeout';
  } finally {
    clearTimeout(timer);
  }
}

const fail = (requestId, error) => {
  const msg = error instanceof Error ? error.message : String(error);
  return { success: false, message: `Error linting design: ${msg}`, payload: { requestId, error: msg } };
};

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const MAX_PRESENT = 500;
const FIELD_GROUPS = new Set(['text', 'textBounds', 'layout', 'component', 'radius', 'library', 'strokes', 'tokens', 'componentIds', 'shadows']);

export async function handleLintDesign(payload = {}) {
  const requestId = payload?.requestId;
  try {
    const { shapeIds, need, scope, readBudgetMs, present, waitMs } = payload ?? {};
    if (shapeIds !== undefined && !(Array.isArray(shapeIds) && shapeIds.length <= MAX_SHAPE_IDS && shapeIds.every((s) => typeof s === 'string' && s))) {
      throw new Error(`shapeIds must be an array of at most ${MAX_SHAPE_IDS} non-empty strings`);
    }
    if (need !== undefined && !(Array.isArray(need) && need.every((r) => typeof r === 'string'))) throw new Error('need must be an array of strings');
    const budget = Math.min(1000, Math.max(20, Number.isFinite(readBudgetMs) ? readBudgetMs : 120));
    const fields = ['text', 'layout', 'component', ...(need ?? []).filter((f) => FIELD_GROUPS.has(f))];

    const w0 = Date.now();
    const layout = await waitForLayout(Math.min(2000, Math.max(0, Number.isFinite(waitMs) ? waitMs : 500)));
    const msWait = Date.now() - w0;

    const pp = globalThis.penpot;
    const build = buildLintTree(pp, { shapeIds, scope, need: fields, readBudgetMs: budget });

    // F-1: which of the ids the panel remembers still exist on this page (FR-8.1)
    let stillThere;
    if (Array.isArray(present)) {
      stillThere = [];
      for (const id of present.slice(0, MAX_PRESENT)) {
        if (typeof id === 'string' && id && pp.currentPage.getShapeById(id)) stillThere.push(id);
      }
    }

    const scopeLabel = build.scope.kind === 'page'
      ? `On page "${safeName(build.scope.pageName)}"`
      : build.scope.kind === 'selection' ? 'In the selection' : `In ${plural(build.scope.shapeIds.length, 'shape')}`;
    return {
      success: true,
      message: `Read ${plural(build.shapes, 'shape')}. ${scopeLabel}.`,
      payload: {
        requestId,
        scopeLabel,
        scope: build.scope,
        tree: build.root,
        libraryColours: build.libraryColours,
        pageBackground: build.pageBackground,
        shapes: build.shapes,
        truncated: build.truncated,
        truncatedReason: build.truncatedReason,
        msRead: build.msRead,
        msWait,
        layout,
        ...(stillThere ? { present: stillThere } : {}),
      },
    };
  } catch (error) {
    return fail(requestId, error);
  }
}
