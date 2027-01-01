// SRS-24 FR-11.4, FR-11.7, AC-48: the groups of Page check. Pure: no store, no clock. The model is
// specs/lean/srs24/Srs24/Groups.lean.
import { ruleName, ruleInfo } from './beautyRulesInfo';
import { findingShapeIds } from './beautySuggestions';
import { variantOf, effectOf } from '../assets/findingTexts';
import { PAGE } from '../assets/reviewTexts';
import { assetLabel } from './reuseIgnore';
import { placesText } from './fixActions';
import { GROUP_WHAT, listLabel, nounOf } from '../assets/healthTexts';

// B-5's type sizes with no common ratio have the name and effect of sizes that are close, but not the same What
// a health finding (SRS-25) says its variant itself
const kindOf = (f) => (f.area ? f.variant : variantOf(f) ?? (f.rule === 'B-5' && Number.isFinite(f.measured?.spread) ? 'spread' : ''));

/**
 * One group: the same rule, the same shown level and the same variant (a variant has its own name or effect, so no text
 * of a group is false for one of its places). A Reuse group also shares its asset (SRS-26 FR-4.2), so that one fix fits
 * it. Ignored places also share the reason.
 */
export const groupId = (f) => `${f.rule}|${f.shownLevel ?? f.level}|${kindOf(f)}${f.asset ? `|${f.asset.type}:${f.asset.libraryId}:${f.asset.id}` : ''}${f.ignoredReason ? `|${f.ignoredReason}` : ''}`;

/** `[{ id, findings }]`: a group stands where its first place stood, its places keep the order of the list. */
export function groupFindings(findings) {
  const groups = new Map();
  for (const f of findings) {
    const id = groupId(f);
    if (!groups.has(id)) groups.set(id, { id, findings: [] });
    groups.get(id).findings.push(f);
  }
  return [...groups.values()];
}

/** The findings in the order the grouped list shows them. */
export const groupedOrder = (findings) => groupFindings(findings).flatMap((g) => g.findings);

/** FR-11.7: what the request of Page check is made from, in the order the list shows. */
export const requestCards = (view) => [...groupedOrder(view.issues), ...groupedOrder(view.warnings)];

const num = Number.isFinite;
const row = (rule, is, values, label, unit, digits) => ({ rule, is, values, label, unit, digits });

// FR-11.4: the measurements that say how bad a place is, as one kind of number with one unit. The rules that have no
// row here measure several numbers that do not compare, or none, and their groups give no range.
const GROUP_MEASURES = [
  row('B-1', (m) => num(m.offset), (m) => [m.offset], 'Distance from the centre', ' px', 1),
  row('B-2', (m) => num(m.max), (m) => [m.max], 'Out of line by', ' px', 1),
  // each place has gaps of its own size, so what compares is how far they differ inside the place
  row('B-3', (m) => Array.isArray(m.gaps), (m) => [Math.max(...m.gaps) - Math.min(...m.gaps)], 'Gaps differ by', ' px', 1),
  row('B-4', (m) => num(m.ratio), (m) => [m.ratio], 'Contrast', ' : 1', 2),
  row('B-5', (m) => num(m.cpl), (m) => [m.cpl], 'Characters per line', '', 0),
  row('B-5', (m) => num(m.lineHeight), (m) => [m.lineHeight], 'Line height', '', 2),
  row('Q-1', (m) => m.kind === 'centre' && num(m.offset), (m) => [m.offset], 'Distance from the centre', ' px', 1),
  row('Q-2', (m) => m.kind === 'edge' && Array.isArray(m.sides), (m) => m.sides.map((s) => s.d), 'Distance from the edge', ' px', 1),
  row('Q-3', (m) => m.kind === 'empty', (m) => [m.side === 'below' ? m.bottom : m.top], 'Empty space', ' px', 1),
  row('Q-5', (m) => m.kind === 'crowded' && num(m.gap), (m) => [m.gap], 'Gap', ' px', 1),
  row('Q-6', (m) => m.kind === 'overflow', (m) => [Math.max(m.wider, m.taller)], 'Too big by', ' px', 1),
  row('Q-9', (m) => m.kind === 'text' && num(m.fontSize), (m) => [m.fontSize], 'Font size', ' px', 2),
  row('Q-9', (m) => m.kind === 'target' && num(m.size), (m) => [m.size], 'Smaller side', ' px', 1),
  row('Q-10', (m) => m.kind === 'radius' && num(m.inner), (m) => [m.inner], 'Corner radius', ' px', 1),
];

const measureOf = (f) => GROUP_MEASURES.find((r) => r.rule === f.rule && r.is(f.measured ?? {})) ?? null;

/** "Distance from the centre: from 2 px to 6 px.", or null unless every place has the same kind of number. */
export function groupRange(findings) {
  const found = findings.map(measureOf);
  const first = found[0];
  if (!first || found.some((r) => r !== first)) return null;
  const perPlace = findings.map((f) => first.values(f.measured));
  if (perPlace.some((values) => !values.length || !values.every(num))) return null;
  const all = perPlace.flat();
  const scale = 10 ** first.digits;
  const text = (v) => `${Math.round(v * scale) / scale}${first.unit}`;
  const lo = text(Math.min(...all));
  const hi = text(Math.max(...all));
  return lo === hi ? PAGE.groupSame(first.label, lo) : PAGE.groupRange(first.label, lo, hi);
}

/** SRS-26 FR-4.2: what a Reuse group says; its text names the asset. */
function assetWhat({ rule, level, asset }, countText) {
  const label = assetLabel(asset);
  if (rule === 'R-5') return PAGE.detachedWhat(countText, label);
  if (rule === 'R-3' && level === 'hint') return PAGE.builtLikeWhat(countText, label);
  if (rule === 'R-2') return PAGE.styleWhat(countText, label);
  if (rule === 'R-6') return PAGE.tokenWhat(countText, asset.name);
  return asset.type === 'component' ? PAGE.partsWhat(countText, label) : PAGE.reuseWhat(countText, asset.value.color.toUpperCase(), label);
}

/** SRS-25 FR-6.5: a group of health findings counts assets, not places, and Ignore covers the ones it has now. */
function healthView({ id, findings }) {
  const first = findings[0];
  // one token broken in three themes is one token, and one pair is one pair
  const thing = {
    'H-6': (f) => f.subject.name,
    'H-8': (f) => `${f.subject.name}|${f.measured.surface}`,
  }[first.rule];
  const count = findings.length;
  const things = thing ? new Set(findings.map(thing)).size : count;
  const name = ruleName(first);
  const noun = nounOf(first.rule, new Set(findings.map((f) => f.subject.assetType)), things);
  const fixes = new Set(findings.map((f) => f.fix.text));
  // Show all selects mains, so it needs one of every member, all on one page; the list compares it with the open page
  const pages = new Set(findings.map((f) => (f.subject.mainId ? f.subject.mainPageId : null)));
  const onePage = pages.size === 1 ? [...pages][0] : null;
  return {
    id,
    rule: first.rule,
    level: first.level,
    count,
    countText: String(things),
    name,
    title: `${name}, ${things} ${noun}`,
    what: GROUP_WHAT[`${first.rule}|${first.variant}`](things),
    listLabel: listLabel(things, noun),
    ignoreOnPage: false,
    showPageId: onePage,
    shapeIds: onePage ? [...new Set(findings.map((f) => f.subject.mainId))] : [],
    range: null,
    effect: effectOf(first),
    impact: null,
    fix: fixes.size === 1 ? first.fix.text || null : PAGE.groupFixDiffers,
    source: 'Measured',
    stale: false,
    reason: first.ignoredReason ?? null,
  };
}

/** What a group of two or more places says. Impact, the AI review line and the stale tag only when true for all. */
export function groupView({ id, findings }) {
  if (findings[0].area) return healthView({ id, findings });
  const first = findings[0];
  const count = findings.length;
  const name = ruleName(first);
  const fixes = findings.map((f) => f.fix?.text ?? '');
  const sameFix = fixes.every((t) => t === fixes[0]);
  const { asset } = first;
  const countText = placesText(findings);
  return {
    ...(asset ? { asset, ignoreOnPage: true } : {}),
    countText,
    id,
    rule: first.rule,
    level: first.shownLevel ?? first.level,
    count,
    name,
    title: PAGE.groupTitle(name, countText),
    what: asset ? assetWhat(first, countText) : PAGE.groupWhat[`${first.rule}|${kindOf(first)}`] ?? (ruleInfo(first.rule).description || `${first.message}.`),
    range: groupRange(findings),
    effect: effectOf(first),
    impact: first.impact && findings.every((f) => f.impact === first.impact) ? first.impact : null,
    fix: !sameFix ? PAGE.groupFixDiffers : fixes[0] ? `${fixes[0]}.` : null,
    source: findings.every((f) => f.confirmed) ? 'Measured. An AI review noticed it too.' : 'Measured',
    stale: findings.every((f) => f.stale),
    reason: first.ignoredReason ?? null,
    shapeIds: [...new Set(findings.flatMap(findingShapeIds))],
  };
}
