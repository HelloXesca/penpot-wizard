// SRS-15 FR-5.6, FR-21: pure helpers for what the beauty check says to the agent. No store
// imports: the tools and the tests pass state in.
import { ruleName, switchesFor } from './beautyRulesInfo';

export const SUGGESTION_MAX = 15;
export const SUGGESTION_MAX_CHARS = 3000;
const LINE_MAX_CHARS = 400;
const KEY_RE = /^k[0-9a-z]{1,13}$/;

const UNIT_LEVEL_RULES = new Set(['B-7', 'B-8', 'B-10', 'B-10T']);

/** FR-21.2: the shape ids a finding is about, with its container. */
export function findingShapeIds(f) {
  return [...new Set([...(f.shapes ?? []).map((s) => s.id), ...(f.container ? [f.container.id] : [])])];
}

/** A-8: findings about a whole unit, not a few shapes. */
export function isUnitLevel(f) {
  if (typeof f.unitLevel === 'boolean') return f.unitLevel;
  if (UNIT_LEVEL_RULES.has(f.rule)) return true;
  const ids = (f.shapes ?? []).map((s) => s.id);
  return ids.length === 1 && !f.container && ids[0] === f.owner?.id;
}

/** The finding is in the shape or below it: the owner's unit path holds it, or it is one of the finding's shapes. */
export function inSubtree(f, shapeId, units = []) {
  if (findingShapeIds(f).includes(shapeId)) return true;
  const owner = units.find((u) => u.id === f.owner?.id);
  return !!owner?.pathIds?.includes(shapeId);
}

/**
 * FR-21.3: which findings may go to the agent. Each failed finding is counted in the first
 * field of `leftOut` whose test it fails. `guards` is a test option that switches one guard off
 * (the mutants of specs/quint/srs15_guardrails.qnt).
 */
export function eligibleSuggestions(findings, { settings, ignored = {}, dismissed = {}, context = null, guards = {} } = {}) {
  const g = { toggles: true, baseline: true, touched: true, dismissed: true, ...guards };
  const leftOut = { switches: 0, hints: 0, stale: 0, ignored: 0, dismissed: 0, baseline: 0, untouched: 0, untracked: 0 };
  const eligible = [];
  for (const f of findings) {
    if (g.toggles) {
      if (!settings?.suggest || !switchesFor(settings.rules, f.rule).suggest) { leftOut.switches += 1; continue; }
      if (f.level !== 'warning' && !settings.includeHints) { leftOut.hints += 1; continue; }
    }
    if (f.stale) { leftOut.stale += 1; continue; }
    if (g.dismissed && (dismissed[f.key] || ignored[f.key])) {
      leftOut[dismissed[f.key] ? 'dismissed' : 'ignored'] += 1;
      continue;
    }
    // Fail closed: without the turn's context nothing is suggested (the agent is never told to
    // change shapes it may not have touched).
    if (!context) { leftOut.untracked += 1; continue; }
    const ids = findingShapeIds(f);
    const created = new Set(context.createdIds ?? []);
    const touched = new Set([...(context.touchedIds ?? []), ...created]);
    const baselineOk = context.baseline?.status === 'ok';
    if (g.baseline) {
      if (baselineOk) {
        if ((context.baseline.keys ?? []).includes(f.key)) { leftOut.baseline += 1; continue; }
      } else if (!ids.every((id) => created.has(id))) {
        // FR-21.2 fallback: no usable baseline, so only findings about shapes made in this turn
        leftOut.baseline += 1;
        continue;
      }
    }
    if (g.touched) {
      const ok = isUnitLevel(f) ? created.has(f.owner?.id) : ids.some((id) => touched.has(id));
      if (!ok) { leftOut.untouched += 1; continue; }
    }
    eligible.push(f);
  }
  return { eligible, leftOut };
}

// ---------------------------------------------------------------- the block (FR-21.6, FR-21.8)

/** FR-21.8: no line break, no control character, and no angle bracket that could close the block. */
export function cleanLine(s) {
  return String(s ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]/g, ' ')
    .replace(/</g, '\u2039')
    .replace(/>/g, '\u203a')
    .replace(/ {2,}/g, ' ')
    .trim();
}

function cleanDeep(v) {
  if (typeof v === 'string') return cleanLine(v);
  if (Array.isArray(v)) return v.map(cleanDeep);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [cleanLine(k), cleanDeep(x)]));
  return v;
}

const stop = (s) => (/[.!?]$/.test(s) ? s : `${s}.`);

/** A-1: "ids" comes first in the JSON, with the shape to fix first. */
function jsonOf(f, withMeasured = true) {
  const ids = findingShapeIds(f);
  const first = f.fix?.shapeId && ids.includes(f.fix.shapeId) ? [f.fix.shapeId, ...ids.filter((i) => i !== f.fix.shapeId)] : ids;
  const body = { ids: first.map((i) => cleanLine(i)), ...(withMeasured ? cleanDeep(f.measured ?? {}) : {}) };
  return JSON.stringify(body);
}

function lineOf(f, mode = 0) {
  const path = (f.owner?.path ?? []).map(cleanLine).join(' \u203a ');
  let message = stop(cleanLine(f.message));
  const fix = f.fix?.text ? ` Fix: ${stop(cleanLine(f.fix.text))}` : '';
  let line = `- [${f.key}] ${cleanLine(ruleName(f))} (${f.level}), ${path}: ${message}${fix} ${jsonOf(f, mode === 0)}`;
  if (line.length > LINE_MAX_CHARS && mode === 0) return lineOf(f, 1);
  if (line.length > LINE_MAX_CHARS) {
    const room = Math.max(20, message.length - (line.length - LINE_MAX_CHARS) - 1);
    message = `${message.slice(0, room)}\u2026`;
    line = `- [${f.key}] ${cleanLine(ruleName(f))} (${f.level}), ${path}: ${message} ${jsonOf(f, false)}`;
  }
  return line;
}

const HEADER = [
  '<beauty-suggestions>',
  'Suggestions from the beauty linter about what changed in this turn. They can be wrong.',
  'For each: fix it, or call dismiss-suggestion with its key and a short reason.',
  'To see one first, call look-at with its shape ids and overlay "findings".',
];
const FOOTER = '</beauty-suggestions>';

/** @returns {{ block: string, given: object[], more: number }} */
export function formatSuggestionsBlock(findings) {
  const usable = findings.filter((f) => KEY_RE.test(f.key ?? ''));
  if (!usable.length) return { block: '', given: [], more: 0 };
  const lines = [];
  const given = [];
  const fixed = HEADER.join('\n').length + FOOTER.length + 2;
  let used = fixed;
  for (const f of usable) {
    if (given.length >= SUGGESTION_MAX) break;
    const line = lineOf(f);
    const rest = usable.length - given.length - 1;
    const tailLen = rest > 0 ? `and ${rest} more; call beauty-check`.length + 1 : 0;
    if (used + line.length + 1 + tailLen > SUGGESTION_MAX_CHARS) break;
    lines.push(line);
    given.push(f);
    used += line.length + 1;
  }
  const more = usable.length - given.length;
  if (!given.length) return { block: '', given: [], more };
  const body = [...HEADER, ...lines, ...(more > 0 ? [`and ${more} more; call beauty-check`] : []), FOOTER];
  return { block: body.join('\n'), given, more };
}

// ---------------------------------------------------------------- FR-5.6 "Ask the agent to fix these"

const safeId = (s) => String(s ?? '').replace(/[^A-Za-z0-9_-]/g, '');

/** The text for the message box: the warnings with their shape ids. Never hints. */
export function buildFixRequest(warnings) {
  const list = warnings.filter((f) => f.level === 'warning').slice(0, 20);
  if (!list.length) return '';
  const lines = list.map((f) => {
    const path = (f.owner?.path ?? []).join(' \u203a ');
    const fix = f.fix?.text ? ` Fix: ${stop(f.fix.text)}` : '';
    const shapes = [...(f.shapes ?? []), ...(f.container ? [f.container] : [])]
      .map((s) => `"${s.name}" (id ${safeId(s.id)})`)
      .join(', ');
    return `- ${ruleName(f)}, ${path}: ${stop(f.message)}${fix} Shapes: ${shapes}`;
  });
  return `Fix these beauty check warnings:\n${lines.join('\n')}`;
}
