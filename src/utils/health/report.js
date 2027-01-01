// SRS-25 FR-4.2, FR-4.3, FR-4.6, FR-4.9: the report of an audit, as data for the panel and as text for the agent.
// Pure. An area that was not read in full is never healthy (model: makeReport of srs25_design_system_care.qnt).
import { MOVE_TEXTS } from '../../assets/moveTexts';
import { AGENT_TEXT, AREA_NAMES, FEW_CONTRAST, FEW_REASON, HOME_UNKNOWN, LEFT_OUT, OUTSIDE_HOME, REASONS, areaText, headlineText } from '../../assets/healthTexts';
import { effectOf } from '../../assets/findingTexts';
import { WORDS } from '../../projectSearch/status';
import { ruleName } from '../beautyRulesInfo';
import { cleanLine, subjectPart } from '../beautySuggestions';
import { safeName } from '../selectionContext';
import { groupId } from '../findingGroups';
import { familyOf, homeText, mixedFile } from '../dsHome';
import { relocationBuilt } from '../relocationSwitch';
import { fewUnits, isInteractive } from './rules';
import { viewedSets } from './tokenResolver';

export { areaText, headlineText };

export const AREAS = Object.freeze([
  // H-2 reads the tokens for W-5
  { id: 'place', rules: ['H-1', 'H-2'], reads: ['names', 'places', 'tokens'], items: 'components', few: true },
  { id: 'names', rules: ['H-3'], reads: ['names', 'extras'], items: 'components', few: true },
  { id: 'duplicates', rules: ['H-4'], reads: ['names', 'extras'], items: 'assets', few: true },
  { id: 'variants', rules: ['H-5'], reads: ['names', 'extras'], items: 'variants', few: true },
  { id: 'tokens', rules: ['H-6'], reads: ['tokens'], items: 'tokens' },
  { id: 'use', rules: ['H-7'], reads: ['names', 'tokens', 'uses'], items: 'used', few: true },
  { id: 'contrast', rules: ['H-8'], reads: ['tokens'], items: 'pairs', few: true },
  { id: 'documentation', rules: ['H-9'], reads: ['names', 'places'], items: 'components', few: true },
  { id: 'integrity', rules: ['H-10'], reads: ['names', 'errors', 'places'], items: 'integrity' },
].map((a) => Object.freeze({ ...a, name: AREA_NAMES[a.id] })));

const INDEX_WORDS = { indexing: WORDS.indexing, stale: WORDS.stale };

/** Why a source was not read in full, or null. A source is `true`, or a reason of REASONS or of SRS-23. */
function whySource(source, read) {
  if (source === 'places') {
    if (read.places.other) return REASONS.otherFile;
    const { done, total, capped, failed, stopped } = read.places;
    if (failed) return REASONS.failed;
    if (capped) return REASONS.layers;
    if (done < total) return REASONS.components(done, total);
    return stopped ? REASONS.stopped : null;
  }
  const value = read[source];
  if (value?.missed) return REASONS.pages(value.missed, value.of);
  return value === true ? null : INDEX_WORDS[value] ?? REASONS[value ?? 'stopped'];
}

// `changed`: 'places' when the cheap reads were made again but the places were not, 'all' after a second change
// the uses are read with the places, once
const isChanged = (area, changed) => changed === 'all' || (changed === 'places' && area.reads.some((s) => s === 'places' || s === 'uses'));

function why(area, ds, read) {
  if (isChanged(area, read.changed)) return REASONS.changed;
  const own = area.reads.map((s) => whySource(s, read)).find(Boolean);
  if (own) return own;
  const { formula, contrastUnknown, contrastCut } = ds.coverage;
  if ((area.id === 'tokens' || area.id === 'contrast') && formula) return REASONS.formula(formula);
  // a text with mixed colours matters only while a library colour has no use yet
  const used = new Set(ds.uses?.colours);
  if (area.id === 'use' && ds.mixedTexts && ds.colours.some((c) => !used.has(c.id))) return REASONS.mixedTexts(ds.mixedTexts);
  if (area.id !== 'contrast') return null;
  if (contrastCut) return REASONS.pairs;
  return contrastUnknown ? REASONS.unmeasured(contrastUnknown) : null;
}

/** The areas that may speak of another state of the design (FR-4.4): changed, stopped, or read from an old index. */
export const outOfDateAreas = (read, stopped) => new Set(AREAS
  .filter((a) => stopped || isChanged(a, read.changed) || (a.reads.includes('names') && INDEX_WORDS[read.names]))
  .map((a) => a.id));

/** The areas that cannot say what is gone: out of date, or with a read that was cut or failed. */
export const unreadAreas = (ds, read, stopped) => {
  const old = outOfDateAreas(read, stopped);
  return new Set(AREAS
    .filter((a) => old.has(a.id) || a.reads.some((s) => whySource(s, read)) || (a.id === 'contrast' && ds.coverage.contrastCut))
    .map((a) => a.id));
};

const tokenCount = (sets) => sets.reduce((n, s) => n + s.tokens.length, 0);
// only these are resolved, so only these are checked
const viewedCount = (ds) => {
  const viewed = viewedSets(ds);
  return tokenCount(ds.sets.filter((s) => viewed.has(s.setId)));
};
const assetCount = (ds) => ds.components.length + ds.colours.length + ds.typographies.length;

function hasItems(area, ds) {
  switch (area.items) {
    case 'components': return ds.components.length > 0;
    case 'assets': return assetCount(ds) > 0;
    case 'tokens': return viewedCount(ds) > 0;
    case 'pairs': return ds.coverage.pairs > 0;
    // which layers use a text style cannot be read, so text styles are not judged
    case 'used': return ds.components.length + ds.colours.length > 0 || viewedCount(ds) > 0;
    case 'variants': return ds.components.some((c) => c.set || isInteractive(familyOf(c.path, c.name)));
    default: return ds.components.length > 0 || ds.errors.length > 0;
  }
}

const labelOf = (s) => (s.path ? `${s.path} / ${s.name}` : s.name);
const RANK = { 'H-6': 0, 'H-10': 0, 'H-8': 1, 'H-5': 1, 'H-7': 3, 'H-1': 2, 'H-2': 2, 'H-3': 3, 'H-4': 3, 'H-9': 3 };
const LEVEL_RANK = { warning: 0, hint: 1 };
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** FR-4.6: broken, then contrast and states, then place, then the rest; Warnings first; then the name (D-5.2-11). */
export const fixOrder = (findings) => [...findings].sort((a, b) => RANK[a.rule] - RANK[b.rule]
  || LEVEL_RANK[a.level] - LEVEL_RANK[b.level]
  || compare(labelOf(a.subject), labelOf(b.subject))
  || compare(a.key, b.key));

export const FIX_FIRST = 5;

/**
 * @param {object} p
 * @param {object} p.ds the data the findings come from, after runHealth
 * @param {object} p.read per source `names`, `tokens`, `extras`, `errors`: `true` or why not; `places`: `{ done, total,
 *   layers, capped }`; `changed`: false | 'places' | 'all'
 * @param {object} [p.ignored] key -> `{ reason }`
 */
export function buildReport({ ds, findings, ignored = {}, read, stopped = false }) {
  const open = findings.filter((f) => !ignored[f.key]);
  const gone = findings.filter((f) => ignored[f.key]).map((f) => ({ ...f, ignoredReason: ignored[f.key].reason }));
  const sources = stopped ? { ...read, places: { ...read.places, stopped: true } } : read;
  const areas = AREAS.map((area) => {
    const own = (list) => list.filter((f) => area.rules.includes(f.rule));
    const found = own(open);
    const counts = {
      warnings: found.filter((f) => f.level === 'warning').length,
      hints: found.filter((f) => f.level === 'hint').length,
      ignored: own(gone).length,
    };
    const partial = why(area, ds, sources);
    const few = area.few && fewUnits(ds);
    let state = found.length ? 'needs-work' : 'healthy';
    let reason = null;
    if (partial) [state, reason] = ['partial', partial];
    else if (few || !hasItems(area, ds)) [state, reason] = ['nothing', few ? (area.id === 'contrast' ? FEW_CONTRAST : FEW_REASON) : null];
    const left = area.id === 'tokens' && !partial ? tokenCount(ds.sets) - viewedCount(ds) : 0;
    return { id: area.id, name: area.name, state, ...counts, why: reason, ...(left ? { note: LEFT_OUT(left) } : {}) };
  });
  const missing = areas.filter((a) => a.state === 'partial').map((a) => ({ area: a.name, why: a.why }));

  const groups = new Map();
  for (const f of fixOrder(open)) {
    const id = groupId(f);
    groups.set(id, [...(groups.get(id) ?? []), f]);
  }
  const ordered = [...groups.values()];
  const rest = ordered.slice(FIX_FIRST).flat();
  const bare = assetCount(ds) === 0 && tokenCount(ds.sets) === 0 && sources.names === true && sources.tokens === true;
  // FR-5.13: a component board that was not read would pass for a screen
  const { done, total, capped } = sources.places;
  const allPlaces = done === total && !capped && !stopped && !sources.places.other;
  return {
    mixed: relocationBuilt() && allPlaces && mixedFile(ds.home, ds.pages, ds.tops, ds.units),
    headline: missing.length ? 'partial' : 'complete',
    missing,
    areas,
    findings: open,
    ignored: gone,
    fixFirst: ordered.slice(0, FIX_FIRST).flat(),
    rest: AREAS.map((a) => ({ id: a.id, name: a.name, findings: rest.filter((f) => a.rules.includes(f.rule)) })).filter((a) => a.findings.length),
    empty: bare ? (ds.connected.length ? 'library-only' : 'no-system') : null,
    libraries: {
      used: ds.connected, notConnected: (read.notConnected ?? []).map(cleanLine),
      checkable: ds.libraryIds.map((id, i) => ({ id, name: ds.connected[i] })),
    },
    home: ds.homeKnown ? homeText(ds.home) : HOME_UNKNOWN,
  };
}

function lineOf(f) {
  const s = f.subject;
  const where = s.path ? `${s.libraryName} › ${safeName(s.path)}` : s.libraryName;
  const effect = effectOf(f);
  return `- [${f.key}] ${ruleName(f)} (${f.level === 'warning' ? 'Warning' : 'Hint'}), ${where}: ${cleanLine(f.message)}`
    + `${effect ? ` Why: ${effect}` : ''}${subjectPart(f)}${f.rule === 'H-1' ? ` ${OUTSIDE_HOME}` : ''}`;
}

/** FR-4.9: the same headline, areas and coverage as the panel, and at most `max` findings in the order to fix them. */
export function reportForAgent(report, { old = false, home = report.home, max = 40 } = {}) {
  const head = report.headline === 'complete'
    ? `${AGENT_TEXT.title}Complete.`
    : `${AGENT_TEXT.title}Partial. Not read in full: ${report.missing.map((m) => `${m.area} (${m.why})`).join(', ')}.`;
  const findings = fixOrder(report.findings);
  const shown = findings.slice(0, max);
  return [
    old ? `${head} ${AGENT_TEXT.old}` : head,
    `${cleanLine(home)}.`,
    // FR-4.1: said as the panel says it
    ...(report.empty === 'no-system' ? [AGENT_TEXT.noSystem] : []),
    ...(report.empty === 'library-only' ? [AGENT_TEXT.libraryOnly(report.libraries.used.map(cleanLine).join(', '))] : []),
    ...report.areas.map(areaText),
    // FR-5.13: the agent says what the report says (D-5.4-7)
    ...(report.mixed ? [MOVE_TEXTS.mixedFile] : []),
    ...(shown.length ? [AGENT_TEXT.list(shown.length, findings.length), ...shown.map(lineOf)] : [AGENT_TEXT.none]),
  ].join('\n');
}
