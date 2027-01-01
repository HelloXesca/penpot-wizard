// SRS-20 AC-1 (FR-1, FR-4.2, FR-11.7, FR-12.2, FR-12.3, FR-13.7): the rule registry against Appendix A.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  LEVELS, COLUMNS, TOPICS, RULE_TYPES, CONFIRMED_WARNING_RULES, GUARDRAIL_RULES, ruleById, isReported,
  isConfirmedWarning, ruleSlug, ruleUrl, GUARDRAILS_INDEX_URL, PUBLISHED_RULE_SLUGS, ruleLinkUrl,
} from '../guardrailRules';
import * as registry from '../guardrailRules';
import { emptyGuardrailsV2, levelSwitch, withLevelSwitch, decodeGuardrailsV2 } from '../guardrailSettings';
import { LINT_EFFECTS } from '../../assets/findingTexts';
import { BEAUTY_RULES } from '../beautyRulesInfo';
import { QUESTION_SET, FOLLOW_UP_SET } from '../../assets/judgeQuestions';
import { judgeRuleId } from '../judgeBlock';

// [id, slug, type, topic, name, reports, defaults]: Appendix A of SRS-20 (Q-11 and Q-12 from SRS-28), the six rules of SRS-24 FR-9.9, and the six health rules of SRS-25 FR-6.1
const APPENDIX_A = [
  ['B-3', 'b-3', 'lint', 'spacing', 'Uneven spacing', 'W', 'W: S A'],
  ['B-6', 'b-6', 'lint', 'spacing', 'Grouping', 'W, H', 'W: S A; H: S'],
  ['Q-1', 'q-1', 'lint', 'spacing', 'Side margins', 'W, H', 'W: S A; H: S'],
  ['Q-2', 'q-2', 'lint', 'spacing', 'Too close to the edge', 'W', 'W: S A'],
  ['Q-3', 'q-3', 'lint', 'spacing', 'Empty space', 'W', 'W: S A'],
  ['Q-4', 'q-4', 'lint', 'spacing', 'Spacing rhythm', 'H', 'H: S'],
  ['Q-5', 'q-5', 'lint', 'spacing', 'Crowded neighbours', 'W', 'W: S A'],
  ['Q-12', 'q-12', 'lint', 'spacing', 'Text on the card\'s edge', 'W', 'W: S A'],
  ['J:proximity', 'j-proximity', 'opinion', 'spacing', 'Related items apart', 'W, H', 'W: S A; H: A'],
  ['B-1', 'b-1', 'lint', 'composition', 'Off centre', 'W', 'W: S A'],
  ['B-2', 'b-2', 'lint', 'composition', 'Nearly aligned', 'W', 'W: S A'],
  ['B-7', 'b-7', 'lint', 'composition', 'Balance', 'W (confirmed), H', 'W: S A; H: (none)'],
  ['B-10', 'b-10', 'lint', 'composition', 'Alignment lines', 'W (confirmed), H', 'W: S A; H: S'],
  ['B-10T', 'b-10t', 'lint', 'composition', 'Rule of thirds', 'H', 'H: (none)'],
  ['J:structure', 'j-structure', 'opinion', 'composition', 'Unclear structure', 'W, H', 'W: S A; H: A'],
  ['J:pragnanz', 'j-pragnanz', 'opinion', 'composition', 'Hard to read at a glance', 'W, H', 'W: S A; H: A'],
  ['J:focal_point', 'j-focal-point', 'opinion', 'composition', 'No focal point', 'W, H', 'W: S A; H: A'],
  ['J:main_action', 'j-main-action', 'opinion', 'composition', 'Unclear main action', 'W, H', 'W: S A; H: A'],
  ['B-4', 'b-4', 'lint', 'readability', 'Low contrast', 'W', 'W: S A'],
  ['B-5', 'b-5', 'lint', 'readability', 'Type sizes too close', 'W (confirmed), H', 'W: S A; H: S'],
  ['Q-9', 'q-9', 'lint', 'readability', 'Small targets and text', 'W, H', 'W: S A; H: S'],
  ['J:unreadable', 'j-unreadable', 'opinion', 'readability', 'Unreadable text', 'I, H', 'I: S A; H: A'],
  ['J:figure_ground', 'j-figure-ground', 'opinion', 'readability', 'Blends into the background', 'W, H', 'W: S A; H: A'],
  ['J:cut_off', 'j-cut-off', 'opinion', 'readability', 'Cut-off content', 'W, H', 'W: S A; H: A'],
  ['B-8', 'b-8', 'lint', 'colour', 'Colour harmony', 'W (confirmed), H', 'W: S A; H: S'],
  ['J:clash', 'j-clash', 'opinion', 'colour', 'Colours clash', 'I, H', 'I: S A; H: A'],
  ['J:colour', 'j-colour', 'opinion', 'colour', 'Mismatched colours', 'W, H', 'W: S A; H: A'],
  ['B-9', 'b-9', 'lint', 'consistency', 'Near-duplicate values', 'W, H', 'W: S A; H: S'],
  ['B-11', 'b-11', 'lint', 'consistency', 'Repeated parts', 'W', 'W: S A'],
  ['Q-8', 'q-8', 'lint', 'consistency', 'Card paddings', 'H', 'H: S'],
  ['J:similarity', 'j-similarity', 'opinion', 'consistency', 'Inconsistent look for the same role', 'W, H', 'W: S A; H: A'],
  ['Q-6', 'q-6', 'lint', 'finish', 'Text that does not fit', 'W', 'W: S A'],
  ['Q-7', 'q-7', 'lint', 'finish', 'Incomplete repeats', 'H', 'H: S'],
  ['Q-10', 'q-10', 'lint', 'finish', 'Nested corner radii', 'H', 'H: S'],
  ['Q-11', 'q-11', 'lint', 'finish', 'Merged surfaces', 'W', 'W: S A'],
  ['J:overlap', 'j-overlap', 'opinion', 'finish', 'Hidden content', 'I, H', 'I: S A; H: A'],
  ['J:broken', 'j-broken', 'opinion', 'finish', 'Broken layout', 'I, H', 'I: S A; H: A'],
  ['J:engagement', 'j-engagement', 'opinion', 'finish', 'Generic look', 'W, H', 'W: S A; H: A'],
  ['J:craft', 'j-craft', 'opinion', 'finish', 'Rough details', 'W, H', 'W: S A; H: A'],
  ['J:placeholder', 'j-placeholder', 'opinion', 'finish', 'Placeholder content', 'W, H', 'W: S A; H: A'],
  ['J:uneven', 'j-uneven', 'opinion', 'finish', 'One part less finished', 'W, H', 'W: S A; H: A'],
  ['J:stray', 'j-stray', 'opinion', 'finish', 'Something left behind', 'W, H', 'W: S A; H: A'],
  ['J:stretched', 'j-stretched', 'opinion', 'finish', 'Distorted picture', 'W, H', 'W: S A; H: A'],
  ['R-1', 'r-1', 'lint', 'reuse', 'Colour not linked', 'W', 'W: S A'], // SRS-26 FR-7.1
  ['R-2', 'r-2', 'lint', 'reuse', 'Text close to a library style', 'H', 'H: S'],
  ['R-3', 'r-3', 'lint', 'reuse', 'Copy of a component', 'W, H', 'W: S A; H: S'],
  ['R-4', 'r-4', 'lint', 'reuse', 'Could be a component', 'H', 'H: S'],
  ['R-5', 'r-5', 'lint', 'reuse', 'Detached by the agent', 'H', 'H: S A'],
  ['R-6', 'r-6', 'lint', 'reuse', 'Value has a token', 'H', 'H: S'],
  ['H-1', 'h-1', 'lint', 'design-system', 'Component out of place', 'W', 'W: S'],
  ['H-2', 'h-2', 'lint', 'design-system', 'Wrong folder or set', 'H', 'H: (none)'],
  ['H-3', 'h-3', 'lint', 'design-system', 'Unclear name', 'W, H', 'W: S; H: (none)'],
  ['H-4', 'h-4', 'lint', 'design-system', 'Duplicate in the system', 'W, H', 'W: S A; H: (none)'],
  ['H-5', 'h-5', 'lint', 'design-system', 'Missing variants or states', 'H', 'H: (none)'],
  ['H-6', 'h-6', 'lint', 'design-system', 'Broken token', 'W', 'W: S A'],
  ['H-7', 'h-7', 'lint', 'design-system', 'Not used in this file', 'H', 'H: (none)'],
  ['H-8', 'h-8', 'lint', 'design-system', 'Low contrast between roles', 'W, H', 'W: S A; H: (none)'],
  ['H-9', 'h-9', 'lint', 'design-system', 'Not documented', 'H', 'H: (none)'],
  ['H-10', 'h-10', 'lint', 'design-system', 'Broken in Penpot', 'W', 'W: S A'],
];

const LEVEL_OF = { I: 'issue', W: 'warning', H: 'hint' };
const parseReports = (s) => s.split(', ').map((x) => ({ level: LEVEL_OF[x[0]], confirmed: x.includes('(confirmed)') }));
function parseDefaults(s) {
  const out = {};
  for (const item of s.split('; ')) {
    const [l, v] = item.split(': ');
    out[LEVEL_OF[l]] = { show: v.includes('S'), send: v.includes('A'), end: false };
  }
  return out;
}

describe('SRS-20 AC-1 registry', () => {
  it('SRS-20 AC-1 FR-1.2: 59 rules, 40 Lint and 19 Opinion, in Appendix A order', () => {
    expect(GUARDRAIL_RULES).toHaveLength(59);
    expect(GUARDRAIL_RULES.filter((r) => r.type === 'lint')).toHaveLength(40);
    expect(GUARDRAIL_RULES.filter((r) => r.type === 'opinion')).toHaveLength(19);
    expect(GUARDRAIL_RULES.map((r) => r.id)).toEqual(APPENDIX_A.map((r) => r[0]));
    for (const [id, slug, type, topic, name] of APPENDIX_A) {
      const r = ruleById(id);
      expect({ slug: r.slug, type: r.type, topic: r.topic, name: r.name }).toEqual({ slug, type, topic, name });
      expect(typeof r.summary).toBe('string');
      expect(r.summary.length).toBeGreaterThan(0);
    }
    expect(Object.isFrozen(GUARDRAIL_RULES)).toBe(true);
    expect(Object.isFrozen(GUARDRAIL_RULES[0])).toBe(true);
    expect(Object.isFrozen(GUARDRAIL_RULES[0].defaults.hint)).toBe(true);
  });

  it('SRS-20 AC-1 FR-1.2: every BEAUTY_RULES entry is present once with its name, description and levels', () => {
    for (const b of BEAUTY_RULES) {
      const found = GUARDRAIL_RULES.filter((r) => r.id === b.id);
      expect(found).toHaveLength(1);
      expect(found[0].type).toBe('lint');
      expect(found[0].name).toBe(b.name);
      expect(found[0].summary).toBe(b.description);
      for (const l of b.levels) expect(found[0].reports).toContain(l);
    }
    const lintIds = GUARDRAIL_RULES.filter((r) => r.type === 'lint').map((r) => r.id);
    expect(lintIds.sort()).toEqual(BEAUTY_RULES.map((b) => b.id).sort());
  });

  it('SRS-20 AC-1 FR-4.2 D-19: the confirmed Warning is on exactly B-5, B-7, B-8, B-10', () => {
    expect(CONFIRMED_WARNING_RULES).toEqual(['B-5', 'B-7', 'B-8', 'B-10']);
    for (const id of CONFIRMED_WARNING_RULES) {
      expect(BEAUTY_RULES.find((b) => b.id === id).levels).toEqual(['hint']);
      expect(QUESTION_SET.checks.some((c) => c.rule === id)).toBe(true);
    }
    const withConfirmed = GUARDRAIL_RULES.filter((r) => r.confirmed.length > 0);
    expect(withConfirmed.map((r) => r.id).sort()).toEqual(['B-10', 'B-5', 'B-7', 'B-8']);
    for (const r of withConfirmed) {
      expect(r.confirmed).toEqual(['warning']);
      expect(r.reports).toEqual(['warning', 'hint']);
    }
    for (const r of GUARDRAIL_RULES.filter((x) => x.type === 'lint' && x.confirmed.length === 0)) {
      expect(r.reports).toEqual(LEVELS.filter((l) => BEAUTY_RULES.find((b) => b.id === r.id).levels.includes(l)));
      expect(r.reports).not.toContain('issue');
    }
  });

  it('SRS-20 AC-1 FR-1.2, FR-1.5, FR-1.6: every Opinion rule is a breaker, a twin pair or a finding question of QUESTION_SET, and each has one', () => {
    const opinion = GUARDRAIL_RULES.filter((r) => r.type === 'opinion');
    const breakers = QUESTION_SET.breakers.map((q) => judgeRuleId(q.id));
    const pairs = QUESTION_SET.main.filter((q) => q.twin).map((q) => judgeRuleId(q.id));
    const finding = QUESTION_SET.firstLook.findings.map((q) => judgeRuleId(q.id)); // SRS-24 FR-9.9
    expect(new Set(opinion.map((r) => r.id))).toEqual(new Set([...breakers, ...pairs, ...finding]));
    expect(finding).toHaveLength(6);
    expect(breakers).toHaveLength(4);
    expect(pairs).toHaveLength(9);
    for (const r of opinion) {
      expect(r.id).toBe(judgeRuleId(r.question));
      if (r.kind === 'breaker') { expect(breakers).toContain(r.id); expect(r.reports).toEqual(['issue', 'hint']); }
      else if (r.kind === 'finding') {
        expect(finding).toContain(r.id);
        expect(r.reports).toEqual(['warning', 'hint']);
      } else { expect(r.kind).toBe('pair'); expect(pairs).toContain(r.id); expect(r.reports).toEqual(['warning', 'hint']); }
    }
    expect(opinion.filter((r) => r.kind === 'breaker')).toHaveLength(4);
    expect(opinion.filter((r) => r.kind === 'pair')).toHaveLength(9);
    const ids = new Set(GUARDRAIL_RULES.map((r) => r.id));
    expect(ids.has('J:calm')).toBe(false);
    expect(ids.has('J:typicality')).toBe(false);
    for (const c of QUESTION_SET.checks) expect(ids.has(judgeRuleId(c.id))).toBe(false);
  });

  it('SRS-26 AC-15: the registry holds R-1 in the topic Reuse with the defaults of FR-7.1', () => {
    expect(ruleById('R-1')).toMatchObject({ topic: 'reuse', name: 'Colour not linked', reports: ['warning'] });
    expect(ruleById('R-1').defaults.warning).toEqual({ show: true, send: true, end: false });
  });

  it('SRS-26 AC-15: saved settings are unchanged: a stored v2 without R-1 loads and R-1 has its defaults', () => {
    const stored = withLevelSwitch(emptyGuardrailsV2(), 'B-1', 'warning', 'send', false);
    expect(JSON.parse(JSON.stringify(stored))).toEqual(stored);
    expect(levelSwitch(stored, 'R-1', 'warning', 'send')).toBe(true);
    expect(levelSwitch(stored, 'R-1', 'warning', 'show')).toBe(true);
    expect(levelSwitch(stored, 'R-1', 'warning', 'end')).toBe(false);
    expect(levelSwitch(stored, 'B-1', 'warning', 'send')).toBe(false);
  });

  it('AC-15 (SRS-26 FR-7.1): R-5 is a Hint that is shown and sent, not at the end of a turn; R-4 is shown and not sent; R-3 is shown and sent', () => {
    expect(ruleById('R-5').defaults.hint).toEqual({ show: true, send: true, end: false });
    expect(ruleById('R-4').defaults.hint).toEqual({ show: true, send: false, end: false });
    expect(ruleById('R-3').defaults.warning).toEqual({ show: true, send: true, end: false });
    expect(ruleById('R-3').defaults.hint).toEqual({ show: true, send: false, end: false });
    for (const id of ['R-3', 'R-4', 'R-5']) expect(ruleById(id).topic).toBe('reuse');
  });

  it('SRS-20 AC-1 FR-1.4 D-12: eight topics, Appendix A counts, table order', () => {
    expect(TOPICS.map((t) => t.id)).toEqual(['spacing', 'composition', 'readability', 'colour', 'consistency', 'finish', 'reuse', 'design-system']);
    const counts = [[8, 1], [5, 4], [3, 3], [1, 2], [3, 1], [4, 8], [6, 0], [10, 0]];
    TOPICS.forEach((t, i) => {
      const rows = GUARDRAIL_RULES.filter((r) => r.topic === t.id);
      expect([rows.filter((r) => r.type === 'lint').length, rows.filter((r) => r.type === 'opinion').length]).toEqual(counts[i]);
    });
    const idx = GUARDRAIL_RULES.map((r) => TOPICS.findIndex((t) => t.id === r.topic));
    for (let i = 1; i < idx.length; i++) expect(idx[i]).toBeGreaterThanOrEqual(idx[i - 1]);
    for (const t of TOPICS) {
      const rows = GUARDRAIL_RULES.filter((r) => r.topic === t.id);
      const firstOp = rows.findIndex((r) => r.type === 'opinion');
      if (firstOp >= 0) expect(rows.slice(firstOp).every((r) => r.type === 'opinion')).toBe(true);
    }
  });

  it('SRS-20 AC-1: reported levels: 52 Lint, 38 Opinion, 28 rules with one level', () => {
    const sum = (type) => GUARDRAIL_RULES.filter((r) => r.type === type).reduce((n, r) => n + r.reports.length, 0);
    expect(sum('lint')).toBe(52);
    expect(sum('opinion')).toBe(38);
    const one = GUARDRAIL_RULES.filter((r) => r.reports.length === 1);
    expect(one).toHaveLength(28);
    expect(one.filter((r) => r.type !== 'lint')).toEqual([]);
    for (const r of GUARDRAIL_RULES) {
      expect(r.reports).toEqual(LEVELS.filter((l) => r.reports.includes(l)));
    }
  });

  it('SRS-20 AC-1 FR-11.7: defaults of every reported level match Appendix A', () => {
    for (const [id, , , , , reports, defaults] of APPENDIX_A) {
      const r = ruleById(id);
      const rep = parseReports(reports);
      expect(r.reports).toEqual(rep.map((x) => x.level));
      expect(r.confirmed).toEqual(rep.filter((x) => x.confirmed).map((x) => x.level));
      const want = parseDefaults(defaults);
      for (const { level } of rep) expect(r.defaults[level], `${id} ${level}`).toEqual(want[level]);
    }
  });

  it('SRS-20 AC-1 FR-4.4, FR-11.7: every rule has defaults for all three levels; End of turn is off everywhere', () => {
    for (const r of GUARDRAIL_RULES) {
      expect(Object.keys(r.defaults)).toEqual([...LEVELS]);
      for (const l of LEVELS) {
        expect(Object.keys(r.defaults[l])).toEqual([...COLUMNS]);
        for (const c of COLUMNS) expect(typeof r.defaults[l][c]).toBe('boolean');
        expect(r.defaults[l].end).toBe(false);
        if (r.type === 'opinion') expect(r.defaults[l]).toEqual({ show: l !== 'hint', send: true, end: false });
        else if (!r.confirmed.includes(l)) {
          const b = BEAUTY_RULES.find((x) => x.id === r.id);
          expect(r.defaults[l].show).toBe(l === 'hint' ? b.showHint ?? b.show : b.show);
          // SRS-26 FR-7.1: the one Hint that is sent by default is R-5
          expect(r.defaults[l].send).toBe((l !== 'hint' || r.id === 'R-5') && b.suggest);
        }
      }
    }
  });

  it('SRS-24 AC-16: no switch is locked; every reported level of every rule can be written in every column', () => {
    expect(registry.isLocked).toBeUndefined();
    for (const r of GUARDRAIL_RULES) for (const l of r.reports) for (const c of COLUMNS) {
      const off = withLevelSwitch(emptyGuardrailsV2(), r.id, l, c, false);
      expect(levelSwitch(off, r.id, l, c), `${r.id} ${l} ${c}`).toBe(false);
      expect(levelSwitch(withLevelSwitch(off, r.id, l, c, true), r.id, l, c), `${r.id} ${l} ${c}`).toBe(true);
    }
    expect(isReported('B-1', 'warning')).toBe(true);
    expect(isReported('B-1', 'hint')).toBe(false);
    expect(isReported('nope', 'hint')).toBe(false);
    expect(isConfirmedWarning('B-7', 'warning')).toBe(true);
    expect(isConfirmedWarning('B-7', 'hint')).toBe(false);
    expect(ruleById('nope')).toBeUndefined();
  });

  it('SRS-20 AC-1 FR-12.2: slugs and URLs', () => {
    expect(ruleSlug('B-3')).toBe('b-3');
    expect(ruleSlug('B-10T')).toBe('b-10t');
    expect(ruleSlug('Q-6')).toBe('q-6');
    expect(ruleSlug('J:focal_point')).toBe('j-focal-point');
    expect(GUARDRAILS_INDEX_URL).toBe('https://aipenpotwizard.app/guardrails');
    expect(ruleUrl('B-3')).toBe('https://aipenpotwizard.app/guardrails/rules/b-3');
    for (const r of GUARDRAIL_RULES) {
      expect(r.slug).toBe(ruleSlug(r.id));
      expect(r.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
  });

  it('SRS-20 AC-1 FR-12.3: slugs are unique', () => {
    expect(new Set(GUARDRAIL_RULES.map((r) => r.slug)).size).toBe(59);
  });

  it('SRS-20 AC-1 FR-13.7 D-20: a published rule links to its page; an unpublished one to its topic on the index', () => {
    // All rules with a page are listed, as in the website's published.json (SRS-20 v0.7); SRS-26 FR-7.3: the Reuse rules have none yet, nor do the health rules.
    const published = GUARDRAIL_RULES.filter((r) => r.topic !== 'reuse' && r.topic !== 'design-system');
    expect([...PUBLISHED_RULE_SLUGS].sort()).toEqual(published.map((r) => r.slug).sort());
    for (const r of published) expect(ruleLinkUrl(r.id)).toBe(ruleUrl(r.id));
    expect(ruleLinkUrl('R-1')).toBe(`${GUARDRAILS_INDEX_URL}#reuse`);
    expect(ruleLinkUrl('Q-11', ['b-3'])).toBe(`${GUARDRAILS_INDEX_URL}#finish`);
    expect(ruleLinkUrl('B-3', [])).toBe(`${GUARDRAILS_INDEX_URL}#spacing`);
    expect(ruleLinkUrl('B-3', ['b-3'])).toBe(ruleUrl('B-3'));
    expect(ruleLinkUrl('nope')).toBe(GUARDRAILS_INDEX_URL);
    const topics = TOPICS.map((t) => t.id);
    for (const r of GUARDRAIL_RULES) expect(topics).toContain(ruleLinkUrl(r.id, []).split('#')[1]);
  });

  it('SRS-20 AC-1 FR-1.3: RULE_TYPES drives the cards', () => {
    expect(RULE_TYPES.map((t) => t.id)).toEqual(['lint', 'opinion']);
    expect(RULE_TYPES.map((t) => t.name)).toEqual(['Lint', 'Opinion']);
    expect(RULE_TYPES.every((t) => t.defaultOn === true)).toBe(true);
    const [lint, opinion] = RULE_TYPES;
    expect(lint.purpose).toBe('Measures spacing, alignment, contrast and sizes in what the agent draws.');
    expect(lint.facts).toBe('Same answer every time · runs in the plugin · free');
    expect(opinion.purpose).toBe('A decision model looks at a picture of one screen and answers what measuring cannot.');
    expect(opinion.facts).toBe('Can be wrong · uses your decision model from Models');
    expect(opinion.price).toBe('Less than 1 cent per screen');
    for (const r of GUARDRAIL_RULES) expect(RULE_TYPES.map((t) => t.id)).toContain(r.type);
    expect(lint.canRun()).toEqual({ ok: true });
    expect(lint.canRun({ decisionsEnabled: false, primaryKeyValid: false })).toEqual({ ok: true });
    expect(opinion.canRun({ decisionsEnabled: true, primaryKeyValid: true })).toEqual({ ok: true });
    expect(opinion.canRun({ decisionsEnabled: false, primaryKeyValid: true })).toEqual({ ok: false, reason: 'decisions-off' });
    expect(opinion.canRun({ decisionsEnabled: true, primaryKeyValid: false })).toEqual({ ok: false, reason: 'key' });
    expect(opinion.canRun({ decisionsEnabled: false, primaryKeyValid: false })).toEqual({ ok: false, reason: 'decisions-off' });
    expect(opinion.canRun()).toEqual({ ok: false, reason: 'decisions-off' });
  });

  it('SRS-20 AC-1 FR-1.1: the registry imports no store and uses relative imports', () => {
    for (const f of ['src/utils/guardrailRules.js', 'src/utils/guardrailSettings.js']) {
      const text = readFileSync(`${process.cwd()}/${f}`, 'utf8');
      const specs = [...text.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
      expect(specs.length).toBeGreaterThan(0);
      for (const s of specs) {
        expect(s.startsWith('./') || s.startsWith('../')).toBe(true);
        expect(s).not.toContain('stores');
      }
    }
  });
});

describe('SRS-25 AC-15 the health rules in the registry', () => {
  const health = GUARDRAIL_RULES.filter((r) => r.topic === 'design-system');

  it('AC-15: the topic Design system shows in Settings with ten rules', () => {
    expect(TOPICS.at(-1)).toEqual({ id: 'design-system', name: 'Design system' });
    expect(health.map((r) => r.id)).toEqual(['H-1', 'H-2', 'H-3', 'H-4', 'H-5', 'H-6', 'H-7', 'H-8', 'H-9', 'H-10']);
    for (const r of health) expect(r.reports).not.toContain('issue');
  });

  it('AC-15 (D-5): Show me is on for Warnings and off for Hints', () => {
    for (const r of health) {
      expect(r.defaults.warning.show, r.id).toBe(true);
      if (r.reports.includes('hint')) expect(r.defaults.hint, r.id).toEqual({ show: false, send: false, end: false });
    }
  });

  it('AC-15: saved settings are unchanged', () => {
    const stored = withLevelSwitch(emptyGuardrailsV2(), 'B-1', 'warning', 'send', false);
    expect(decodeGuardrailsV2(JSON.stringify(stored))).toEqual(stored);
    for (const r of health) for (const l of LEVELS) for (const c of COLUMNS) {
      expect(levelSwitch(stored, r.id, l, c), `${r.id} ${l} ${c}`).toBe(r.defaults[l][c]);
    }
  });

  it('AC-15 (FR-6.8): each effect has at most 90 characters and no health rule is asked for its impact', () => {
    for (const r of health) {
      expect(LINT_EFFECTS[r.id].length, r.id).toBeGreaterThan(0);
      expect(LINT_EFFECTS[r.id].length, r.id).toBeLessThanOrEqual(90);
      expect(FOLLOW_UP_SET.impact.never).toContain(r.id);
    }
  });
});
