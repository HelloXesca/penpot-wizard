import { describe, it, expect } from 'vitest';
import { emptyGuardrailsV2, withTypeOn, withLevelSwitch } from '../guardrailSettings';
import { GUARDRAIL_RULES } from '../guardrailRules';
import { ORDER } from '../judgeBlock';
import {
  LEVEL_WORD, JUDGE_CHANNEL_ROUTE, lintLevel, outcomeLevel, routedLevel, typeOk, ruleActive, routeDraw, routeRequest,
  routeEnd, routeShow, routes, opinionGate, ruleRuns, lintRuleIds, lintWanted, showListEnabled, showWanted, rulesOffNames, askSet, endJudgeWanted,
  healthRuleIds, healthWanted, healthSends,
} from '../guardrailRouting';

const D = emptyGuardrailsV2();
const sw = (v2, id, level, column, on) => withLevelSwitch(v2, id, level, column, on);
const allOff = (v2, id) => ['issue', 'warning', 'hint'].reduce((a, l) => ['show', 'send', 'end'].reduce((b, c) => sw(b, id, l, c, false), a), v2);
const OK = { decisionsEnabled: true, primaryKeyValid: true };

describe('SRS-20 AC-4 levels', () => {
  it('SRS-20 AC-4 lintLevel maps warning, hint, issue and anything else', () => {
    expect(lintLevel({ level: 'warning' })).toBe('warning');
    expect(lintLevel({ level: 'hint' })).toBe('hint');
    expect(lintLevel({ level: 'issue' })).toBe('issue');
    expect(lintLevel({})).toBe('hint');
    expect(lintLevel(undefined)).toBe('hint');
  });
  it('SRS-20 AC-4 outcomeLevel maps the own outcomes and nothing else', () => {
    expect(outcomeLevel('breaker')).toBe('issue');
    expect(outcomeLevel('perceptual')).toBe('warning');
    expect(outcomeLevel('unsureItem')).toBe('hint');
    for (const o of ORDER) if (!['breaker', 'perceptual', 'unsureItem'].includes(o)) expect(outcomeLevel(o)).toBeNull();
    expect(outcomeLevel('nothing')).toBeNull();
    expect(outcomeLevel('mathsOnly')).toBeNull();
  });
  it('SRS-20 AC-4 the level words', () => {
    expect(LEVEL_WORD).toEqual({ issue: 'Issue', warning: 'Warning', hint: 'Hint' });
    expect(JUDGE_CHANNEL_ROUTE).toEqual({ A: 'request', B: 'end' });
  });
});

describe('SRS-20 AC-6 routedLevel', () => {
  it('SRS-20 AC-6 a confirmed hint is routed as a Warning, nothing is lowered', () => {
    expect(routedLevel({ level: 'hint' }, { outcome: 'confirmed' })).toBe('warning');
    expect(routedLevel({ level: 'hint' }, { outcome: 'probablyIntended' })).toBe('hint');
    expect(routedLevel({ level: 'warning' }, { outcome: 'confirmed' })).toBe('warning');
    expect(routedLevel({ level: 'hint' }, null)).toBe('hint');
    expect(routedLevel({ level: 'warning' }, { outcome: 'probablyIntended' })).toBe('warning');
  });
  it('SRS-20 AC-6 B-6 and B-9 have their own Warning, B-5, B-7, B-8, B-10 need the Opinion type for it', () => {
    const noOpinion = withTypeOn(D, 'opinion', false);
    for (const id of ['B-6', 'B-9']) expect(typeOk(noOpinion, id, 'warning')).toBe(true);
    for (const id of ['B-5', 'B-7', 'B-8', 'B-10']) {
      expect(typeOk(D, id, 'warning')).toBe(true);
      expect(typeOk(noOpinion, id, 'warning')).toBe(false);
      expect(typeOk(noOpinion, id, 'hint')).toBe(true);
    }
    expect(typeOk(D, 'nope', 'warning')).toBe(false);
  });
});

describe('SRS-20 AC-5 routes', () => {
  it('SRS-20 AC-5 Send off blocks draw only; End on alone gives end and request', () => {
    expect(routeDraw(D, 'B-1', 'warning')).toBe(true);
    expect(routeEnd(D, 'B-1', 'warning')).toBe(false);
    expect(routeRequest(D, 'B-1', 'warning')).toBe(true);
    const noSend = sw(D, 'B-1', 'warning', 'send', false);
    expect(routeDraw(noSend, 'B-1', 'warning')).toBe(false);
    expect(routeRequest(noSend, 'B-1', 'warning')).toBe(true);
    const endOnly = sw(noSend, 'B-1', 'warning', 'end', true);
    expect(routeEnd(endOnly, 'B-1', 'warning')).toBe(true);
    expect(routeRequest(endOnly, 'B-1', 'warning')).toBe(true);
    expect(routeDraw(endOnly, 'B-1', 'warning')).toBe(false);
  });
  it('SRS-20 AC-5 all switches off blocks request; a rule that is on reports every reported level on request', () => {
    const off = allOff(D, 'B-6');
    expect(ruleActive(off, 'B-6')).toBe(false);
    expect(routeRequest(off, 'B-6', 'hint')).toBe(false);
    // B-6 hint Send is off by default, yet the hint is given on request while the warning is on
    expect(routeDraw(D, 'B-6', 'hint')).toBe(false);
    expect(routeRequest(D, 'B-6', 'hint')).toBe(true);
    expect(routeRequest(D, 'B-6', 'issue')).toBe(false); // not reported
  });
  it('SRS-20 AC-5 Show me routes both types; Lint off takes the lint rules, Opinion off the judged ones', () => {
    expect(routeShow(D, 'B-1', 'warning')).toBe(true);
    expect(routeShow(D, 'J:overlap', 'issue')).toBe(true);
    expect(routeShow(D, 'B-7', 'warning')).toBe(true);
    expect(routeShow(withTypeOn(D, 'opinion', false), 'J:overlap', 'issue')).toBe(false);
    expect(routeShow(withTypeOn(D, 'opinion', false), 'B-7', 'warning')).toBe(false);
    expect(routeShow(withTypeOn(D, 'lint', false), 'B-1', 'warning')).toBe(false);
    expect(routeShow(D, 'B-1', 'hint')).toBe(false);
  });
  it('SRS-20 AC-5 routes() is one entry point and fails closed', () => {
    expect(routes('draw', D, 'B-1', 'warning')).toBe(true);
    expect(routes('request', D, 'B-1', 'warning')).toBe(true);
    expect(routes('end', D, 'B-1', 'warning')).toBe(false);
    expect(routes('show', D, 'B-1', 'warning')).toBe(true);
    expect(routes('bogus', D, 'B-1', 'warning')).toBe(false);
    expect(routes('draw', D, 'X-9', 'warning')).toBe(false);
    expect(routes('draw', D, 'B-1', 'bogus')).toBe(false);
    expect(routes('__proto__', D, 'B-1', 'warning')).toBe(false);
  });
  it('SRS-20 AC-5 Opinion rules route like lint rules by their own switches and the Opinion type', () => {
    expect(routeDraw(D, 'J:overlap', 'issue')).toBe(true);
    expect(routeDraw(withTypeOn(D, 'opinion', false), 'J:overlap', 'issue')).toBe(false);
    expect(routeEnd(sw(D, 'J:overlap', 'issue', 'end', true), 'J:overlap', 'issue')).toBe(true);
  });
});

describe('SRS-20 AC-7 gate and run sets', () => {
  it('SRS-20 AC-7 opinionGate reasons in priority order', () => {
    expect(opinionGate(withTypeOn(D, 'opinion', false), { decisionsEnabled: false, primaryKeyValid: false })).toEqual({ ok: false, reason: 'off' });
    expect(opinionGate(D, { decisionsEnabled: false, primaryKeyValid: false })).toEqual({ ok: false, reason: 'decisions-off' });
    expect(opinionGate(D, { decisionsEnabled: true, primaryKeyValid: false })).toEqual({ ok: false, reason: 'key' });
    expect(opinionGate(D, OK)).toEqual({ ok: true });
  });
  it('SRS-20 AC-7 ruleRuns needs the type, a live switch and, for Opinion, the gate', () => {
    expect(ruleRuns(D, 'B-1', { decisionsEnabled: false, primaryKeyValid: false })).toBe(true);
    expect(ruleRuns(D, 'J:overlap', { decisionsEnabled: false, primaryKeyValid: true })).toBe(false);
    expect(ruleRuns(D, 'J:overlap', OK)).toBe(true);
    expect(ruleRuns(allOff(D, 'J:overlap'), 'J:overlap', OK)).toBe(false);
    expect(ruleRuns(withTypeOn(D, 'lint', false), 'B-1', OK)).toBe(false);
    expect(ruleRuns(D, 'nope', OK)).toBe(false);
  });
  it('SRS-20 AC-7 askSet: on request asks every rule that is on, at the end only rules with an End switch', () => {
    const req = askSet(D, 'request');
    expect(req.breakers.sort()).toEqual(['broken', 'clash', 'overlap', 'unreadable']);
    expect(req.pairs.length).toBe(9);
    expect(req.checkRules).toEqual(lintRuleIds(D));
    expect(req.findings).toEqual(['main_action', 'cut_off', 'placeholder', 'uneven', 'stray', 'stretched']); // SRS-24 AC-28
    expect(askSet(D, 'end')).toEqual({ breakers: [], pairs: [], findings: [], checkRules: [] });
    const end = sw(D, 'J:clash', 'issue', 'end', true);
    expect(askSet(end, 'end').breakers).toEqual(['clash']);
    const off = allOff(D, 'J:overlap');
    expect(askSet(off, 'request').breakers).not.toContain('overlap');
    expect(askSet(withTypeOn(D, 'opinion', false), 'request')).toEqual({ breakers: [], pairs: [], findings: [], checkRules: [] });
    const lintEnd = sw(D, 'B-7', 'warning', 'end', true);
    expect(askSet(lintEnd, 'end').checkRules).toEqual(['B-7']);
  });
  it('SRS-20 AC-7 endJudgeWanted: an Opinion End switch, or a confirmed Warning End switch', () => {
    expect(endJudgeWanted(D)).toBe(false);
    expect(endJudgeWanted(sw(D, 'J:overlap', 'issue', 'end', true))).toBe(true);
    expect(endJudgeWanted(sw(D, 'B-7', 'warning', 'end', true))).toBe(true);
    expect(endJudgeWanted(sw(D, 'B-6', 'warning', 'end', true))).toBe(false);
    expect(endJudgeWanted(withTypeOn(sw(D, 'B-7', 'warning', 'end', true), 'opinion', false))).toBe(false);
    expect(endJudgeWanted(withTypeOn(sw(D, 'B-7', 'warning', 'end', true), 'lint', false))).toBe(false);
  });
  it('SRS-24 AC-28: finding rules are asked as the others, by their switches', () => {
    expect(askSet(allOff(D, 'J:stray'), 'request').findings).toEqual(['main_action', 'cut_off', 'placeholder', 'uneven', 'stretched']);
    const end = sw(D, 'J:stray', 'warning', 'end', true);
    expect(askSet(end, 'end').findings).toEqual(['stray']);
    expect(endJudgeWanted(end)).toBe(true);
  });
  it('SRS-20 AC-7 lintRuleIds: defaults run every lint rule except B-10T, Lint off gives none', () => {
    // SRS-25 FR-6.1: the health rules have their own run
    const lint = GUARDRAIL_RULES.filter((r) => r.type === 'lint' && r.topic !== 'design-system').map((r) => r.id);
    expect(lintRuleIds(D)).toEqual(lint.filter((id) => id !== 'B-10T'));
    expect(lintRuleIds(withTypeOn(D, 'lint', false))).toEqual([]);
    expect(rulesOffNames(D, 'lint')).toEqual(['Rule of thirds']);
    expect(rulesOffNames(withTypeOn(D, 'lint', false), 'lint')).toEqual([]);
    expect(rulesOffNames(allOff(D, 'J:overlap'), 'opinion')).toEqual(['Hidden content']);
  });
  it('SRS-20 AC-7 lintWanted by column and the Show me row', () => {
    expect(lintWanted(D)).toBe(true);
    expect(lintWanted(D, ['end'])).toBe(false);
    expect(lintWanted(D, ['send', 'end'])).toBe(true);
    expect(showListEnabled(D)).toBe(true);
    expect(showListEnabled(withTypeOn(D, 'lint', false))).toBe(false); // SRS-24 AC-47: the row holds measured findings only
    expect(showListEnabled(withTypeOn(withTypeOn(D, 'lint', false), 'opinion', false))).toBe(false);
    expect(lintWanted(withTypeOn(D, 'lint', false))).toBe(false);
  });
});

describe('SRS-24 AC-16 Show me keeps a rule on', () => {
  it('SRS-24 AC-16: with only Show me on the rule is on, asked on request and not at the end of the turn', () => {
    let v = D;
    for (const l of ['warning', 'hint']) for (const c of ['send', 'end']) v = sw(v, 'J:structure', l, c, false);
    expect(ruleActive(v, 'J:structure')).toBe(true);
    expect(askSet(v, 'request').pairs).toContain('structure');
    expect(askSet(v, 'end').pairs).not.toContain('structure');
    expect(ruleActive(sw(v, 'J:structure', 'warning', 'show', false), 'J:structure')).toBe(false);
  });
  it('SRS-24 AC-16: showWanted per type; an unreported level is never shown', () => {
    expect([showWanted(D, 'lint'), showWanted(D, 'opinion')]).toEqual([true, true]);
    expect(showWanted(withTypeOn(D, 'opinion', false), 'opinion')).toBe(false);
    expect(showWanted(withTypeOn(D, 'lint', false), 'lint')).toBe(false);
    expect(showWanted(withTypeOn(D, 'lint', false), 'opinion')).toBe(true);
    expect(routeShow(D, 'J:overlap', 'warning')).toBe(false);
  });
});

describe('SRS-25 AC-15 the health rules and the routing', () => {
  const HEALTH = ['H-1', 'H-3', 'H-4', 'H-6', 'H-8', 'H-10'];

  it('AC-15 (FR-6.1): the page lint and beauty-check get no health rule', () => {
    for (const id of HEALTH) expect(lintRuleIds(D)).not.toContain(id);
    expect(lintWanted(sw(D, 'H-4', 'warning', 'end', true), ['end'])).toBe(false);
    expect(rulesOffNames(sw(sw(D, 'H-4', 'warning', 'show', false), 'H-4', 'warning', 'send', false), 'lint')).toEqual(['Rule of thirds']);
  });

  it('AC-15: with Lint off no health rule runs after a turn', () => {
    expect(healthRuleIds(D)).toEqual(HEALTH);
    expect(healthWanted(D)).toBe(true);
    expect(healthRuleIds(withTypeOn(D, 'lint', false))).toEqual([]);
    expect(healthWanted(withTypeOn(D, 'lint', false))).toBe(false);
    expect(healthRuleIds(sw(sw(D, 'H-6', 'warning', 'show', false), 'H-6', 'warning', 'send', false))).not.toContain('H-6');
  });

  it('AC-15: H-1 and H-3 are not sent with their Send switch on', () => {
    for (const id of ['H-1', 'H-3']) expect(healthSends(sw(D, id, 'warning', 'send', true), id, 'warning'), id).toBe(false);
    for (const id of ['H-2', 'H-5', 'H-7', 'H-9']) expect(healthSends(sw(D, id, 'hint', 'send', true), id, 'hint'), id).toBe(false);
    expect(healthSends(D, 'H-4', 'warning')).toBe(true);
    expect(healthSends(D, 'H-4', 'hint')).toBe(false);
    expect(healthSends(sw(D, 'H-6', 'warning', 'send', false), 'H-6', 'warning')).toBe(false);
    expect(healthSends(withTypeOn(D, 'lint', false), 'H-4', 'warning')).toBe(false);
  });
});
