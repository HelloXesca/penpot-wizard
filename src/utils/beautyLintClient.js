// Panel side of the beauty lint (SRS-15 FR-1.2). The plugin reads the plain tree (LINT_DESIGN);
// the pure engine runs here, so lint work never blocks Penpot's tab (spike S-3).
import { DEFAULT_RULE_IDS, RULE_IDS, lintDesign, neededFields } from '../plugin/beautyLint';
import { ClientQueryType } from '../types/types';
import { sendMessageToPlugin } from './pluginUtils';
import { UNAVAILABLE } from './fixActions';
import { reuseAssets } from './reuseAssets';
import { groupIgnoreKey } from './reuseIgnore';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const lowerFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);

/** FR-5.3: a part that an interaction elsewhere points at has no replace button. The lint tree has no interactions. */
async function dropPointedAt({ findings }, send) {
  const candidate = (f) => f.action?.kind === 'replace-with-component' && !f.action.unavailable;
  const ids = findings.filter(candidate).map((f) => f.action.targets[0].id);
  if (!ids.length) return;
  // a failed read leaves the button: its preview asks again
  const pointed = new Set();
  for (let from = 0; from !== null;) {
    const res = await send(ClientQueryType.READ_POINTED, { ids, from, fromPanel: true }).catch(() => null);
    for (const id of res?.success ? res.payload?.ids ?? [] : []) pointed.add(id);
    from = res?.success ? res.payload?.next ?? null : null;
  }
  for (const f of findings) {
    if (candidate(f) && pointed.has(f.action.targets[0].id)) f.action = Object.freeze({ ...f.action, unavailable: UNAVAILABLE.pointedAt });
  }
}

/**
 * @param {{ requestId?: string, shapeIds?: string[], rules?: string[], scope?: string, present?: string[], readBudgetMs?: number, row?: boolean, sliced?: boolean, withTree?: boolean }} request
 *   sliced (SRS-15 NFR-2): the read pauses between slices, and unlike `row` no newer request stops it
 *   withTree (SRS-16 FR-9.5, FR-5.2): the reply also carries the plain tree; it is not sent to the plugin
 * @param {{ send?: Function, options?: object }} [deps] options: extra lintDesign options (tolerances, maxFindings...)
 * @returns the FR-1.2 payload, plus `message`; throws when the plugin answers with an error
 */
export async function runLint(request = {}, { send = sendMessageToPlugin, options = {}, reuse = null } = {}) {
  const { requestId, shapeIds, rules, scope, present, readBudgetMs, waitMs, withTree, row, sliced } = request;
  const ruleIds = rules ? rules.filter((r) => RULE_IDS.includes(r)) : DEFAULT_RULE_IDS;
  // fromPanel: the lint is for the panel, so it must not take the rollback notice that belongs to
  // the agent's next tool result (SRS-10 FR-12.3, gate.js)
  const colours = ruleIds.includes('R-1');
  const parts = ruleIds.includes('R-3');
  const reusing = colours || parts || ruleIds.includes('R-5') || ruleIds.includes('R-6') || ruleIds.includes('R-2');
  const res = await send(ClientQueryType.LINT_DESIGN, { requestId, shapeIds, scope, present, readBudgetMs, waitMs, need: neededFields(ruleIds), fromPanel: true, ...(row ? { row } : {}), ...(sliced ? { sliced } : {}), ...(reuse?.needsLibraries && reusing ? { libraries: true } : {}) });
  if (!res?.success) throw new Error(res?.payload?.error ?? res?.message ?? 'The lint failed');
  const p = res.payload;
  if (!p?.tree) throw new Error(p?.pluginUnavailable ? 'The plugin is not connected' : 'The plugin sent no design tree');
  if (p.libraries) reuse?.keep?.(p.libraries);
  const read = !p.libraries && reuse?.libraries ? { ...p, libraries: reuse.libraries } : p;
  if (parts) reuse?.startMains?.(p.localLibraryId);
  const assets = reusing ? reuseAssets({ read, index: reuse?.index ?? null, mains: parts ? reuse?.mains ?? {} : null }) : null;
  const pageId = p.scope?.pageId ?? null;
  const hidden = reuse?.ignored ?? {};
  const t0 = Date.now();
  const result = lintDesign(p.tree, {
    ...options,
    rules: ruleIds,
    pageBackground: p.pageBackground,
    libraryColours: p.libraryColours,
    layoutStale: p.layout !== 'ok',
    ...(assets ? { reuse: { colours: assets.colours, tokens: assets.tokens, valueTokens: assets.valueTokens, typographies: assets.typographies, mains: assets.mains, detached: p.detached ?? [], pageId } } : {}),
    // SRS-26 FR-4.5: what a group entry hides is kept for its count and does not use up the Reuse limit
    ...(assets ? { freeReuse: (f) => !!f.asset && !!hidden[groupIgnoreKey({ rule: f.rule, level: f.level, asset: f.asset, pageId })] } : {}),
  });
  const msRules = Date.now() - t0;
  if (parts || ruleIds.includes('R-5')) await dropPointedAt(result, send);
  const warnings = result.findings.filter((f) => f.level === 'warning').length;
  const hints = result.findings.length - warnings;
  return {
    requestId: p.requestId,
    scopeLabel: p.scopeLabel,
    scope: p.scope,
    checked: result.checked,
    skipped: result.skipped,
    findings: result.findings,
    units: result.units,
    ...(withTree ? { tree: p.tree } : {}),
    truncated: result.truncated || p.truncated,
    truncatedReason: p.truncatedReason,
    dropped: result.dropped,
    ...(result.cut ? { cut: result.cut } : {}),
    rules: result.rules,
    ...(assets ? { reuse: result.truncated ? { ...assets.comparison, pagePartial: true, complete: false } : assets.comparison } : {}),
    ...(result.reuseCapped ? { reuseCapped: true } : {}),
    ms: p.msRead + msRules,
    msRead: p.msRead,
    msRules,
    msWait: p.msWait,
    layout: p.layout,
    ...(p.present ? { present: p.present } : {}),
    message: `${plural(warnings, 'warning')} and ${plural(hints, 'hint')} ${lowerFirst(p.scopeLabel)} (${result.checked} shapes checked).`,
  };
}
