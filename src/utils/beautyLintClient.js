// Panel side of the beauty lint (SRS-15 FR-1.2). The plugin reads the plain tree (LINT_DESIGN);
// the pure engine runs here, so lint work never blocks Penpot's tab (spike S-3).
import { DEFAULT_RULE_IDS, RULE_IDS, lintDesign, neededFields } from '../plugin/beautyLint';
import { ClientQueryType } from '../types/types';
import { sendMessageToPlugin } from './pluginUtils';
import { reuseAssets } from './reuseAssets';
import { groupIgnoreKey } from './reuseIgnore';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const lowerFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * @param {{ requestId?: string, shapeIds?: string[], rules?: string[], scope?: string, present?: string[], readBudgetMs?: number, row?: boolean, withTree?: boolean }} request
 *   withTree (SRS-16 FR-9.5, FR-5.2): the reply also carries the plain tree; it is not sent to the plugin
 * @param {{ send?: Function, options?: object }} [deps] options: extra lintDesign options (tolerances, maxFindings...)
 * @returns the FR-1.2 payload, plus `message`; throws when the plugin answers with an error
 */
export async function runLint(request = {}, { send = sendMessageToPlugin, options = {}, reuse = null } = {}) {
  const { requestId, shapeIds, rules, scope, present, readBudgetMs, waitMs, withTree, row } = request;
  const ruleIds = rules ? rules.filter((r) => RULE_IDS.includes(r)) : DEFAULT_RULE_IDS;
  // fromPanel: the lint is for the panel, so it must not take the rollback notice that belongs to
  // the agent's next tool result (SRS-10 FR-12.3, gate.js)
  const colours = ruleIds.includes('R-1');
  const parts = ruleIds.includes('R-3');
  const reusing = colours || parts || ruleIds.includes('R-5');
  const res = await send(ClientQueryType.LINT_DESIGN, { requestId, shapeIds, scope, present, readBudgetMs, waitMs, need: neededFields(ruleIds), fromPanel: true, ...(row ? { row } : {}), ...(reuse?.needsLibraries && reusing ? { libraries: true } : {}) });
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
    ...(assets ? { reuse: { colours: assets.colours, tokens: assets.tokens, mains: assets.mains, detached: p.detached ?? [], pageId } } : {}),
    // SRS-26 FR-4.5: what a group entry hides is kept for its count and does not use up the Reuse limit
    ...(assets ? { freeReuse: (f) => !!f.asset && !!hidden[groupIgnoreKey({ rule: f.rule, level: f.level, asset: f.asset, pageId })] } : {}),
  });
  const msRules = Date.now() - t0;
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
