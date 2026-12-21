// SRS-20 AC-3 (FR-3, FR-4.4) and AC-2 (FR-2.5): the pure view logic of the Guardrails tab.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { GUARDRAIL_RULES, ruleById, LEVELS } from '../guardrailRules';
import { emptyGuardrailsV2, levelSwitch, withLevelSwitch, withTypeOn } from '../guardrailSettings';
import {
  COLUMN_INFO, LOCK_TITLE_OPINION, LOCK_TITLE_CONFIRMED, filterButtons, typeCount, topicGroups, liveLevels, isMultiLevel,
  aggOf, ruleAgg, headerAgg, headerHasLive, ariaChecked, clickRule, clickHeader, lockTitle, levelSwitchLabel,
  ruleControlLabel, headerControlLabel, opinionStatus, inFilter,
} from '../guardrailTableView';

const R = (id) => ruleById(id);
const V0 = emptyGuardrailsV2();

describe('SRS-20 AC-3 the Guardrails table view', () => {
  it('SRS-20 AC-3 FR-3.1: the filter buttons read All · 35, Lint · 22, Opinion · 13 from the registry', () => {
    expect(filterButtons()).toEqual([
      { id: 'all', label: 'All · 35' }, { id: 'lint', label: 'Lint · 22' }, { id: 'opinion', label: 'Opinion · 13' },
    ]);
    expect(typeCount('lint')).toBe(22);
    expect(typeCount('opinion')).toBe(13);
  });

  it('SRS-20 AC-3 FR-3.2: six topic groups with their counts under All; the label counts follow the filter; no group is empty', () => {
    expect(topicGroups('all').map((g) => g.label)).toEqual([
      'Spacing · 7 lint · 1 opinion', 'Composition · 5 lint · 3 opinion', 'Readability · 3 lint · 2 opinion',
      'Colour · 1 lint · 2 opinion', 'Consistency · 3 lint · 1 opinion', 'Finish · 3 lint · 4 opinion',
    ]);
    expect(topicGroups('lint').map((g) => g.label)[0]).toBe('Spacing · 7 lint');
    expect(topicGroups('opinion').map((g) => g.label)[0]).toBe('Spacing · 1 opinion');
    for (const f of ['all', 'lint', 'opinion']) {
      for (const g of topicGroups(f)) expect(g.rules.length).toBeGreaterThan(0);
    }
    expect(topicGroups('lint').flatMap((g) => g.rules)).toHaveLength(22);
    expect(topicGroups('opinion').flatMap((g) => g.rules)).toHaveLength(13);
    expect(topicGroups('all').flatMap((g) => g.rules)).toHaveLength(35);
    expect(inFilter('lint', R('J:overlap'))).toBe(false);
  });

  it('SRS-20 AC-3 FR-3.3: the three column names and descriptions are the exact copy; End of turn states the cost', () => {
    expect(COLUMN_INFO.map((c) => c.name)).toEqual(['Show me', 'Send to agent', 'End of turn']);
    expect(COLUMN_INFO[0].description).toBe('In your list under the message box');
    expect(COLUMN_INFO[1].description).toBe('While the agent draws, with a picture of the part. When it asks for a check, it gets every level of the rules that are on');
    expect(COLUMN_INFO[2].description).toBe('Sent again when the agent finishes, if still open. Costs one more agent reply per message');
  });

  it('SRS-20 AC-3 FR-3.4, FR-4.4: liveLevels holds only reported, unlocked levels, in the order Issue, Warning, Hint', () => {
    expect(liveLevels(R('B-1'), 'show')).toEqual(['warning']);
    expect(liveLevels(R('B-5'), 'show')).toEqual(['hint']);
    expect(liveLevels(R('B-5'), 'send')).toEqual(['warning', 'hint']);
    expect(liveLevels(R('J:overlap'), 'show')).toEqual([]);
    expect(liveLevels(R('J:overlap'), 'send')).toEqual(['issue', 'hint']);
    for (const r of GUARDRAIL_RULES) for (const c of ['show', 'send', 'end']) {
      const live = liveLevels(r, c);
      expect(live).toEqual(LEVELS.filter((l) => live.includes(l)));
    }
    expect(isMultiLevel(R('B-1'))).toBe(false);
    expect(isMultiLevel(R('B-6'))).toBe(true);
    expect(GUARDRAIL_RULES.filter(isMultiLevel)).toHaveLength(21);
  });

  it('SRS-20 AC-3 FR-3.4: ruleAgg is on, off or mixed and ignores locked and unreported levels', () => {
    expect(aggOf([])).toBe('off');
    expect(aggOf([true, true])).toBe('on');
    expect(aggOf([true, false])).toBe('mixed');
    expect(aggOf([false])).toBe('off');
    expect(ariaChecked('mixed')).toBe('mixed');
    expect(ariaChecked('on')).toBe('true');
    expect(ariaChecked('off')).toBe('false');
    const b6 = R('B-6');
    expect(ruleAgg(V0, b6, 'send')).toBe('mixed');
    expect(ruleAgg(V0, b6, 'show')).toBe('on');
    expect(ruleAgg(V0, b6, 'end')).toBe('off');
    // a stored value on an unreported level does not move the aggregate
    const b1 = R('B-1');
    const stray = { v: 2, types: {}, rules: { 'B-1': { hint: { show: false } } } };
    expect(ruleAgg(stray, b1, 'show')).toBe(ruleAgg(V0, b1, 'show'));
    // a locked column reads off
    expect(ruleAgg(V0, R('J:overlap'), 'show')).toBe('off');
  });

  it('SRS-20 AC-3 FR-3.4: clickRule turns every live level on unless all were on, then off, and changes nothing else', () => {
    const v1 = clickRule(V0, 'B-6', 'send');
    expect(levelSwitch(v1, 'B-6', 'warning', 'send')).toBe(true);
    expect(levelSwitch(v1, 'B-6', 'hint', 'send')).toBe(true);
    expect(ruleAgg(v1, R('B-6'), 'send')).toBe('on');
    const v2 = clickRule(v1, 'B-6', 'send');
    expect(levelSwitch(v2, 'B-6', 'warning', 'send')).toBe(false);
    expect(levelSwitch(v2, 'B-6', 'hint', 'send')).toBe(false);
    for (const c of ['show', 'end']) for (const l of ['warning', 'hint']) expect(levelSwitch(v2, 'B-6', l, c)).toBe(levelSwitch(V0, 'B-6', l, c));
    expect(levelSwitch(v2, 'B-1', 'warning', 'send')).toBe(levelSwitch(V0, 'B-1', 'warning', 'send'));
    expect(clickRule(V0, 'J:overlap', 'show')).toBe(V0);
    expect(clickRule(V0, 'nope', 'show')).toBe(V0);
  });

  it('SRS-20 AC-3 FR-3.5: clickHeader changes only the rules of the filter and only its column', () => {
    const after = clickHeader(V0, 'opinion', 'send');
    for (const r of GUARDRAIL_RULES) for (const l of LEVELS) for (const c of ['show', 'send', 'end']) {
      const expected = r.type === 'opinion' && c === 'send' && r.reports.includes(l) ? false : levelSwitch(V0, r.id, l, c);
      expect(levelSwitch(after, r.id, l, c)).toBe(expected);
    }
    const again = clickHeader(after, 'opinion', 'send');
    for (const r of GUARDRAIL_RULES.filter((x) => x.type === 'opinion')) for (const l of r.reports) expect(levelSwitch(again, r.id, l, 'send')).toBe(true);
  });

  it('SRS-20 AC-3 FR-3.5: Show me under the Opinion filter has no live switch; clickHeader returns the same value', () => {
    expect(headerHasLive('opinion', 'show')).toBe(false);
    expect(headerHasLive('opinion', 'send')).toBe(true);
    expect(headerHasLive('all', 'show')).toBe(true);
    expect(headerAgg(V0, 'opinion', 'show')).toBe('off');
    expect(clickHeader(V0, 'opinion', 'show')).toBe(V0);
  });

  it('SRS-20 AC-3 FR-3.6: lockTitle names opinions and confirmed warnings, and is null for a live switch', () => {
    expect(lockTitle(R('J:overlap'), 'issue', 'show')).toBe(LOCK_TITLE_OPINION);
    expect(lockTitle(R('J:overlap'), null, 'show')).toBe(LOCK_TITLE_OPINION);
    expect(lockTitle(R('J:overlap'), 'issue', 'send')).toBeNull();
    expect(lockTitle(R('B-5'), 'warning', 'show')).toBe(LOCK_TITLE_CONFIRMED);
    expect(lockTitle(R('B-5'), 'hint', 'show')).toBeNull();
    expect(lockTitle(R('B-5'), 'warning', 'send')).toBeNull();
    expect(lockTitle(R('B-5'), null, 'show')).toBeNull();
    expect(LOCK_TITLE_OPINION).toBe('Opinions go to the agent only');
    expect(LOCK_TITLE_CONFIRMED).toBe('Confirmed warnings go to the agent only');
  });

  it('SRS-20 AC-3 FR-3.4, FR-3.5, FR-3.7: the labels of level switches, rule controls and header controls; every label is unique across the table', () => {
    expect(levelSwitchLabel('show', 'Grouping', 'hint')).toBe('Show me Grouping Hint');
    expect(levelSwitchLabel('send', 'Grouping', 'warning')).toBe('Send Grouping Warning to agent');
    expect(levelSwitchLabel('end', 'Grouping', 'warning')).toBe('Grouping Warning at end of turn');
    expect(ruleControlLabel('send', 'Grouping')).toBe('Send to agent Grouping, all levels');
    expect(headerControlLabel('show')).toBe('Show me: all rules shown');
    const labels = [];
    for (const c of COLUMN_INFO) labels.push(headerControlLabel(c.id));
    for (const r of GUARDRAIL_RULES) for (const c of COLUMN_INFO) {
      if (isMultiLevel(r)) { labels.push(ruleControlLabel(c.id, r.name)); for (const l of r.reports) labels.push(levelSwitchLabel(c.id, r.name, l)); }
      else labels.push(levelSwitchLabel(c.id, r.name, r.reports[0]));
    }
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('SRS-20 AC-2 FR-2.5: opinionStatus gives no text when the type runs or is off, and the two exact texts otherwise', () => {
    expect(opinionStatus({ ok: true })).toBeNull();
    expect(opinionStatus({ ok: false, reason: 'off' })).toBeNull();
    expect(opinionStatus({ ok: false, reason: 'decisions-off' })).toEqual({ before: 'Not running: Decisions is off in ', after: '.' });
    expect(opinionStatus({ ok: false, reason: 'key', provider: 'OpenAI' })).toEqual({ before: 'Not running: needs a valid key. Add it in ', after: '.' });
    expect(opinionStatus({ ok: false, reason: 'key' }).before).toBe('Not running: needs a valid key. Add it in ');
  });

  it('SRS-20 AC-3 FR-3.4: the module imports no store and uses relative imports', () => {
    const text = readFileSync(`${process.cwd()}/src/utils/guardrailTableView.js`, 'utf8');
    const specs = [...text.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
    expect(specs.length).toBeGreaterThan(0);
    for (const s of specs) {
      expect(s.startsWith('./') || s.startsWith('../')).toBe(true);
      expect(s).not.toContain('stores');
    }
    expect(withTypeOn(V0, 'lint', true)).toBeTruthy();
    expect(withLevelSwitch(V0, 'B-1', 'warning', 'send', true)).toBeTruthy();
  });
});
