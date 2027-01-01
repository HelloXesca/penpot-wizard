// @covers SRS-20 AC-15
// SRS-20 FR-13.3, AC-15: the guardrail export. Facts come from the code; the samples are lines of the real
// block formatters. The pinned version fails on any change of the registry, a threshold, a question or a block
// format: update it on purpose, then copy the export to the website.
import { describe, it, expect } from 'vitest';
import { setRelocationBuilt } from '../relocationSwitch';
import {
  buildGuardrailExport, buildGuardrailContent, exportVersion, sampleLine, lintSample, confirmedSample, opinionSample,
} from '../guardrailExport';
import { GUARDRAIL_RULES, ruleSlug } from '../guardrailRules';
import { QUESTION_SET } from '../../assets/judgeQuestions';
import { formatSuggestionsBlock } from '../beautySuggestions';
import { judgementBlock } from '../guardrailExport';
import { lintFixtures, lintFixture, confirmedRun, confirmedOpts, opinionRun } from '../guardrailExportFixtures';
import { lintDesign } from '../../plugin/beautyLint';

// the version of main, where moving components is off, whatever the switch of develop says
const PINNED_VERSION = '1.1h8xclh';
setRelocationBuilt(false);
const exp = buildGuardrailExport();
const byId = Object.fromEntries(exp.rules.map((r) => [r.id, r]));
const samples = exp.rules.flatMap((r) => r.levels.map((l) => ({ rule: r, ...l })));

describe('SRS-20 AC-15 FR-13.3 version', () => {
  it('SRS-20 AC-15 FR-13.3 is pinned and equals the hash of the content', () => {
    expect(exp.version).toBe(PINNED_VERSION);
    expect(exp.version).toBe(exportVersion(buildGuardrailContent()));
  });

  it('SRS-20 AC-15 FR-13.3 two builds are equal and carry no commit', () => {
    expect(buildGuardrailExport()).toEqual(exp);
    expect(JSON.stringify(exp)).not.toContain('"commit"');
    expect(exp.plugin).toBeUndefined();
  });
});

describe('SRS-20 AC-15 FR-13.3 rules', () => {
  it('SRS-20 AC-15 FR-13.3 has the 55 rules in registry order, with slug and name', () => {
    expect(exp.rules).toHaveLength(55);
    expect(exp.rules.map((r) => r.id)).toEqual(GUARDRAIL_RULES.map((r) => r.id));
    for (const [i, r] of exp.rules.entries()) {
      expect(r.slug).toBe(ruleSlug(r.id));
      expect(r.name).toBe(GUARDRAIL_RULES[i].name);
    }
  });

  it('SRS-20 AC-15 FR-13.3 lists exactly the reported levels: 86 samples, 48 lint, 38 opinion, 4 confirmed', () => {
    for (const rule of GUARDRAIL_RULES) expect(byId[rule.id].levels.map((l) => l.level)).toEqual(rule.reports);
    expect(samples).toHaveLength(86);
    expect(samples.filter((s) => s.rule.type === 'lint')).toHaveLength(48);
    expect(samples.filter((s) => s.rule.type === 'opinion')).toHaveLength(38);
    expect(samples.filter((s) => s.confirmed)).toHaveLength(4);
    expect(byId['B-3'].levels.map((l) => l.level)).toEqual(['warning']);
    expect(byId['B-7'].levels.map((l) => [l.level, l.confirmed])).toEqual([['warning', true], ['hint', false]]);
  });

  it('SRS-20 AC-15 FR-13.3 has 35 lint fixtures, one per non-confirmed lint level', () => {
    const fixtures = lintFixtures();
    expect(fixtures).toHaveLength(35);
    expect(new Set(fixtures.map((f) => f.key)).size).toBe(35);
    for (const f of fixtures) expect(f.key).toMatch(/^k[0-9a-z]{1,13}$/);
  });

  it('SRS-20 AC-15 FR-13.3 each lint sample carries the message and fix the real rule wrote', () => {
    for (const { rule, level, confirmed, sample } of samples.filter((s) => s.rule.type === 'lint')) {
      const f = lintFixture(rule.id, confirmed ? 'hint' : level);
      expect(f.level).toBe(confirmed ? 'hint' : level);
      expect(sample).toContain(f.message.replace(/\.$/, '').slice(0, 60));
      if (!confirmed && f.fix?.text) expect(sample).toContain(f.fix.text.replace(/</g, '‹').replace(/>/g, '›').replace(/\.$/, '').slice(0, 40));
    }
  });

  it('SRS-20 AC-15 FR-13.3 a finding is the rule\'s own output on its tree', () => {
    const f = lintFixture('B-2', 'warning');
    expect(f.fix.text).toMatch(/^Align them/);
    expect(f.measured).toHaveProperty('edge');
    expect(lintDesign({ id: 'p', type: 'board', name: 'Page', isPage: true, x: 0, y: 0, width: 10, height: 10, children: [] }, { rules: ['B-2'] }).findings).toEqual([]);
  });

  it('SRS-20 AC-15 FR-13.3 each sample is one clean line with a key', () => {
    for (const s of samples) {
      expect(s.sample).toMatch(/^- \[[kj][0-9a-z]{1,13}\] /);
      expect(s.sample).not.toContain('\n');
      expect(s.sample).not.toMatch(/undefined|n\/a|NaN/);
    }
  });

  it('SRS-20 AC-15 FR-13.3 each sample is a line of the block the real formatter builds', () => {
    for (const { rule, level, confirmed, sample } of samples) {
      let block;
      if (rule.type === 'lint' && confirmed) block = judgementBlock(confirmedRun(rule.id), confirmedOpts(rule.id));
      else if (rule.type === 'lint') block = formatSuggestionsBlock([lintFixture(rule.id, level)]).block;
      else {
        const outcome = level === 'hint' ? 'unsureItem' : rule.kind === 'breaker' ? 'breaker' : 'perceptual';
        block = judgementBlock(opinionRun(rule.question.id, outcome));
      }
      expect(block.split('\n')).toContain(sample);
    }
  });

  it('SRS-20 AC-15 FR-13.3 a lint sample names its rule; a confirmed one says Confirmed', () => {
    for (const { rule, confirmed, sample } of samples.filter((s) => s.rule.type === 'lint')) {
      if (confirmed) expect(sample).toMatch(/\] Confirmed \(Warning[,)]/);
      else expect(sample).toContain(rule.name);
    }
    expect(lintSample('B-3', 'warning')).toContain('Uneven spacing (Warning)');
    expect(confirmedSample('B-7')).toContain('maths: balance');
    expect(opinionSample({ kind: 'breaker', question: 'clash' }, 'issue')).toContain('Breaker');
  });

  it('SRS-20 AC-15 FR-13.3 sampleLine throws unless exactly one line matches', () => {
    expect(() => sampleLine('')).toThrow();
    expect(() => sampleLine('- [ka] a\n- [kb] b')).toThrow();
    expect(sampleLine('x\n- [ka] a\ny')).toBe('- [ka] a');
  });

  it('SRS-20 AC-15 FR-13.3 defaults follow Appendix A', () => {
    const d = (id, level) => byId[id].levels.find((l) => l.level === level).defaults;
    expect(d('B-3', 'warning')).toEqual({ show: true, send: true, end: false });
    expect(d('B-6', 'hint')).toEqual({ show: true, send: false, end: false });
    expect(d('B-7', 'warning')).toEqual({ show: true, send: true, end: false });
    expect(d('B-7', 'hint')).toEqual({ show: false, send: false, end: false });
    expect(d('B-10T', 'hint')).toEqual({ show: false, send: false, end: false });
    expect(d('J:clash', 'issue')).toEqual({ show: true, send: true, end: false });
  });

  it('SRS-20 AC-15 FR-13.3 lint rules carry thresholds; J-3 rules carry a check', () => {
    for (const r of exp.rules.filter((x) => x.type === 'lint')) {
      // SRS-25: H-6 and H-10 are facts, with no threshold
      if (r.id !== 'H-6' && r.id !== 'H-10') expect(Object.keys(r.thresholds).length, r.id).toBeGreaterThan(0);
    }
    for (const id of ['B-5', 'B-6', 'B-7', 'B-8', 'B-9', 'B-10']) expect(byId[id].check.id).toBe(QUESTION_SET.checks.find((c) => c.rule === id).id);
    expect(byId['B-3'].check).toBeUndefined();
    expect(Object.keys(byId['B-10T'].thresholds)).toEqual(['thirds', 'centre', 'minShare', 'maxShare']);
  });

  it('SRS-24 AC-31: a finding rule carries its question and explanation, a breaker its explanation', () => {
    for (const id of ['J:placeholder', 'J:cut_off', 'J:uneven', 'J:stray', 'J:stretched', 'J:overlap']) {
      expect(Object.keys(byId[id].question.explanation), id).toEqual(['true', 'false']);
    }
    expect(byId['J:main_action'].question.second).toContain('?');
    expect(Object.keys(byId['J:main_action'].question.options)).toHaveLength(6);
    expect(byId['J:stray']).toMatchObject({ kind: 'finding', twin: null });
  });

  it('SRS-20 AC-15 FR-13.3 opinion rules carry their question; pairs a twin, breakers none', () => {
    for (const r of exp.rules.filter((x) => x.type === 'opinion' && x.question.id !== 'main_action')) {
      expect(r.question.instructions.length, r.id).toBeGreaterThan(0);
      expect(r.question.rewordings).toHaveLength(2);
      if (r.kind === 'pair') expect(r.twin.id).toBe(`${r.question.id}_twin`);
      else expect(r.twin).toBeNull();
    }
    expect(exp.opinion.thresholds.yes).toBe(0.8);
    expect(exp.opinion.questionSetVersion).toBe(QUESTION_SET.version);
  });

  it('SRS-20 AC-15 FR-13.3 types drop canRun and the content is plain JSON', () => {
    expect(exp.types.map((t) => t.id)).toEqual(['lint', 'opinion']);
    expect(exp.types.every((t) => !('canRun' in t))).toBe(true);
    expect(exp.levels).toEqual(['issue', 'warning', 'hint']);
    expect(exp.topics).toHaveLength(8);
    expect(JSON.parse(JSON.stringify(exp))).toEqual(exp);
  });
});
