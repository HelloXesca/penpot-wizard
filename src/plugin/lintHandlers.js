// LINT_DESIGN: reads the plain tree for the beauty lint, read only (SRS-15 FR-1.2, FR-1.6, NFR-1).
// Plugin realm. The engine (beautyLint.js and beautyRules/) runs in the panel, see
// src/utils/beautyLintClient.js, so lint work never blocks Penpot's tab and stays out of plugin.js.
import { safeName } from '../utils/selectionContext';
import { buildLintTreeSteps } from './beautyTree';
import { pause } from './lintPause';
import { waitForLayout } from './layoutWait';

export { waitForLayout };

const MAX_SHAPE_IDS = 50;

const fail = (requestId, error) => {
  const msg = error instanceof Error ? error.message : String(error);
  return { success: false, message: `Error linting design: ${msg}`, payload: { requestId, error: msg } };
};

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const MAX_PRESENT = 500;
const MAX_READ_BUDGET_MS = 2000;
const MIN_SHAPES_READ = 200; // SRS-15 NFR-2: read whatever the clock says
let rowRead = 0; // the newest request of the Page check row
const FIELD_GROUPS = new Set(['text', 'textBounds', 'layout', 'component', 'radius', 'library', 'strokes', 'tokens', 'tokenUse', 'componentIds', 'shadows', 'reuse', 'parts', 'typo']);

export async function handleLintDesign(payload = {}) {
  const requestId = payload?.requestId;
  try {
    const { shapeIds, need, scope, readBudgetMs, present, waitMs, row, sliced, libraries } = payload ?? {};
    const mine = row ? ++rowRead : 0;
    if (shapeIds !== undefined && !(Array.isArray(shapeIds) && shapeIds.length <= MAX_SHAPE_IDS && shapeIds.every((s) => typeof s === 'string' && s))) {
      throw new Error(`shapeIds must be an array of at most ${MAX_SHAPE_IDS} non-empty strings`);
    }
    if (need !== undefined && !(Array.isArray(need) && need.every((r) => typeof r === 'string'))) throw new Error('need must be an array of strings');
    const budget = Math.min(MAX_READ_BUDGET_MS, Math.max(20, Number.isFinite(readBudgetMs) ? readBudgetMs : 120));
    const fields = ['text', 'layout', 'component', ...(need ?? []).filter((f) => FIELD_GROUPS.has(f))];

    const w0 = Date.now();
    const layout = await waitForLayout(Math.min(2000, Math.max(0, Number.isFinite(waitMs) ? waitMs : 500)));
    const msWait = Date.now() - w0;

    const pp = globalThis.penpot;
    // Only the row's read and one asked "in slices" pause: a hidden tab slows timers down, and a tool's or the
    // baseline's lint would time out. A newer row request makes the answer of an older one useless, so its read stops at the next pause.
    const rest = async () => {
      await pause();
      if (mine && mine !== rowRead) throw new Error('A newer check replaced this one');
    };
    const build = await buildLintTreeSteps(pp, { shapeIds, scope, need: fields, readBudgetMs: budget, minShapes: MIN_SHAPES_READ, libraries: libraries === true }, row || sliced ? { pause: rest } : {});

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
        ...(build.colourTokens ? { colourTokens: build.colourTokens, localLibraryId: build.localLibraryId } : {}),
        ...(build.valueTokens?.length ? { valueTokens: build.valueTokens } : {}),
        ...(build.typographies?.length ? { typographies: build.typographies } : {}),
        ...(build.libraries ? { libraries: build.libraries } : {}),
        ...(build.detached?.length ? { detached: build.detached } : {}),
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
