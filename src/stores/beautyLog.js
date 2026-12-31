// SRS-15 FR-8: the local log of what the beauty check showed, what users ignored and what agents
// did with suggestions. Pure functions over plain objects. Nothing here leaves the browser.
import { ruleName } from '@/utils/beautyRulesInfo';
import { J_Q_FIELDS, J_RUN_FIELDS, J_LOOK_FIELDS, J_FOLLOW_FIELDS, IMPACT_FIELDS, isJudgeRuleId, judgeReportLines } from '@/utils/judgeLog';

export const C_FIELDS = [
  'shown', 'ignoredNotProblem', 'ignoredHide', 'fixed', 'opened',
  'suggested', 'fixedByAgent', 'dismissedByAgent', 'restoredByUser',
];

/** SRS-16 FR-12.3: the rule rows' fields and the judge's (J:run and J:<question>) in one list, so a merge keeps them all. */
export const ALL_FIELDS = [...C_FIELDS, ...J_Q_FIELDS, ...J_RUN_FIELDS, ...J_LOOK_FIELDS, ...J_FOLLOW_FIELDS, ...IMPACT_FIELDS];

export const emptyC = () => Object.fromEntries(C_FIELDS.map((f) => [f, 0]));

/** Returns new counts with `field` of (rule, level) raised by n. */
export function bump(counts, rule, level, field, n = 1) {
  const lv = level === 'hint' ? 'hint' : level === 'judge' ? 'judge' : 'warning'; // SRS-16 FR-12.3: J:<question> counts sit under level judge
  const prev = counts?.[rule]?.[lv] ?? emptyC();
  return { ...counts, [rule]: { ...(counts?.[rule] ?? {}), [lv]: { ...prev, [field]: (prev[field] ?? 0) + n } } };
}

export function mergeCounts(a = {}, b = {}) {
  let out = {};
  for (const src of [a, b]) {
    for (const [rule, levels] of Object.entries(src)) {
      for (const [level, c] of Object.entries(levels ?? {})) {
        for (const f of ALL_FIELDS) if (c?.[f]) out = bump(out, rule, level, f, c[f]);
      }
    }
  }
  return out;
}

/** The finding without its numbers: the same rule about the same shapes. */
export function findingIdentity(f) {
  const ids = [...(f.shapes ?? []).map((s) => s.id), ...(f.container ? [f.container.id] : [])].sort();
  return `${f.rule}|${ids.join(',')}`;
}

const sameScope = (a, b) =>
  !!a && !!b && a.kind === b.kind && a.pageId === b.pageId && (a.shapeIds ?? []).join(',') === (b.shapeIds ?? []).join(',');

/**
 * FR-8.1: what to count after a good lint. `prev` and `next` are results ({ scope, findings,
 * rules, truncated, present, units }). `visible(f)` says whether a finding is shown to the user.
 * `hidden` holds the keys that left through Ignore or a dismissal. `pendingAgent` holds the findings
 * given to an agent in a turn that has ended (judged once, FR-22.4).
 */
export function diffForLog({ prev, next, seen = [], hidden = new Set(), pendingAgent = [], visible = () => true }) {
  const seenSet = new Set(seen);
  const shown = [];
  for (const f of next.findings) {
    if (!visible(f) || seenSet.has(f.key)) continue;
    shown.push(f);
    seenSet.add(f.key);
  }
  // SRS-26 FR-1.6: a finding cut by a limit is still there
  const nextKeys = new Set([...next.findings, ...(next.cut ?? [])].map((f) => f.key));
  const nextIdentities = new Set(next.findings.map(findingIdentity));
  const canJudge = !!prev && !next.truncated && sameScope(prev.scope, next.scope);
  const gone = (f) => {
    if (nextKeys.has(f.key)) return false;
    if (!(next.rules ?? []).includes(f.rule)) return false;
    if (hidden.has(f.key)) return false;
    const ids = [...(f.shapes ?? []).map((s) => s.id), ...(f.container ? [f.container.id] : [])];
    if (Array.isArray(next.present)) {
      if (!ids.every((id) => next.present.includes(id))) return false;
    } else if (!next.units?.some((u) => u.id === f.owner?.id && u.inScope)) {
      // fallback until the reply lists present ids
      return false;
    }
    return !nextIdentities.has(findingIdentity(f));
  };
  const fixed = canJudge ? prev.findings.filter((f) => visible(f) && gone(f)) : [];
  const fixedByAgent = next.truncated ? [] : pendingAgent.filter((f) => gone(f));
  return { shown, fixed, fixedByAgent, seen: [...seenSet] };
}

const ratio = (a, b) => (b > 0 ? a / b : null);

/** FR-8.3, FR-8.4. Each share is a number between 0 and 1, or null when the divisor is 0. */
export function shares(c) {
  return {
    ignored: ratio(c.ignoredNotProblem + c.ignoredHide, c.shown),
    falsePositiveUser: ratio(c.ignoredNotProblem, c.shown),
    dismissedByAgent: ratio(c.dismissedByAgent, c.suggested),
    restored: ratio(c.restoredByUser, c.dismissedByAgent),
    falsePositiveAgent: ratio(Math.max(0, c.dismissedByAgent - c.restoredByUser), c.suggested),
  };
}

/** FR-8.4: the rule is a candidate to be off by default. Only printed, never acted on. */
export function suggestOffCandidate(c) {
  const s = shares(c);
  return (c.shown >= 50 && s.falsePositiveUser > 0.3) || (c.suggested >= 50 && s.falsePositiveAgent > 0.3);
}

export const pct = (x) => (x === null || x === undefined ? 'n/a' : `${Math.round(x * 100)}%`);

/** One row per rule and level with any count. */
export function logRows(counts) {
  const rows = [];
  for (const [rule, levels] of Object.entries(counts ?? {})) {
    for (const [level, c] of Object.entries(levels ?? {})) {
      if (isJudgeRuleId(rule)) continue; // the judge has its own table (SRS-16 R-11)
      if (![...C_FIELDS, ...IMPACT_FIELDS].some((f) => c?.[f] > 0)) continue;
      rows.push({ rule, level, name: ruleName({ rule }), c, shares: shares(c), candidate: suggestOffCandidate(c) });
    }
  }
  return rows.sort((a, b) => (a.rule === b.rule ? (a.level < b.level ? 1 : -1) : a.rule.localeCompare(b.rule, 'en', { numeric: true })));
}

/** SRS-24 FR-8.1: '; impact: …' for a row with any impact count, else ''. */
function impactPart(c) {
  const [high, medium, low, none] = IMPACT_FIELDS.map((f) => c[f] ?? 0);
  return high + medium + low + none > 0 ? `; impact: high ${high}, medium ${medium}, low ${low}, not judged ${none}` : '';
}

function section(title, counts) {
  const rows = logRows(counts);
  const j = judgeReportLines(counts);
  if (!rows.length && !j.length) return [`${title}`, '  Nothing counted yet.'];
  const lines = [title];
  for (const r of rows) {
    const c = r.c;
    lines.push(
      `  ${r.rule} ${r.name} (${r.level}): shown ${c.shown}, ignored as not a problem ${c.ignoredNotProblem}, hidden ${c.ignoredHide}, `
      + `fixed ${c.fixed}, opened ${c.opened}, suggested ${c.suggested}, fixed by the agent ${c.fixedByAgent}, `
      + `dismissed by the agent ${c.dismissedByAgent}, restored by you ${c.restoredByUser}; `
      + `ignored ${pct(r.shares.ignored)}, false positive (you) ${pct(r.shares.falsePositiveUser)}, `
      + `false positive (agent) ${pct(r.shares.falsePositiveAgent)}${r.candidate ? '; candidate to turn off by default' : ''}${impactPart(c)}`,
    );
  }
  return [...lines, ...j];
}

/** FR-8.2 Copy report: plain text, no shape or file names. */
export function reportText({ fileCounts, totalCounts, scoresKept = 0, date = '' }) {
  return [
    `Page check log${date ? `, ${date}` : ''}`,
    ...section('This file', fileCounts),
    ...section('All files', totalCounts),
    `Unit scores kept: ${scoresKept} lints`,
  ].join('\n');
}
