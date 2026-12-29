// SRS-20 AC-12 (FR-11.2, FR-11.7, D-1): the migration at module load. The store is imported fresh per test.
import './beautyMemoryStorage'; // FIRST
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { typeOn } from '@/utils/guardrailSettings';

// persistentAtom reads storage properties, getItem reads the map: seed both, like a browser's Storage
const wipe = () => { localStorage.clear(); for (const k of Object.keys(localStorage)) delete localStorage[k]; };
const seed = (k, v) => { localStorage.setItem(k, v); localStorage[k] = v; };
const load = async () => { vi.resetModules(); return import('@/stores/settingsStore'); };

beforeEach(wipe);

describe('SRS-20 AC-12 migration at load', () => {
  it('SRS-20 AC-12 FR-11.2: on load, a stored guardrails value is migrated and the old key is untouched', async () => {
    const raw = JSON.stringify({ judge: true, judgeModel: 'jev' });
    seed('guardrails', raw);
    seed('aiPrimaryProvider', 'openai');
    const s = await load();
    expect(localStorage.getItem('guardrails.v2')).not.toBeNull();
    expect(s.$decisionModel.get()).toBe('luna');
    expect(localStorage.getItem('decisionModelNote')).toBeNull();
    expect(localStorage.getItem('guardrails')).toBe(raw);
    expect(localStorage.guardrails).toBe(raw);
    expect(s.decodeGuardrails(localStorage.getItem('guardrails')).judge).toBe(true);
  });

  it('SRS-20 AC-12 FR-11.7 D-1: on load, a fresh install gets an empty v2, no guardrails key and both types on', async () => {
    const s = await load();
    expect(localStorage.getItem('guardrails.v2')).toBe('{"v":2,"types":{},"rules":{}}');
    expect(localStorage.getItem('guardrails')).toBeNull();
    expect('guardrails' in localStorage).toBe(false);
    expect('decisionModel' in localStorage).toBe(false);
    expect(typeOn(s.$guardrailsV2.get(), 'lint')).toBe(true);
    expect(typeOn(s.$guardrailsV2.get(), 'opinion')).toBe(true);
  });

  it('SRS-20 AC-12 FR-2.6 D-1: on load, a set-up user without a guardrails key gets Opinion off', async () => {
    seed('aiPrimaryProvider', 'openrouter');
    const s = await load();
    expect(localStorage.getItem('guardrails')).toBeNull();
    expect(typeOn(s.$guardrailsV2.get(), 'lint')).toBe(true);
    expect(typeOn(s.$guardrailsV2.get(), 'opinion')).toBe(false);
  });

  it('SRS-20 AC-12 FR-11.2: on load, an existing guardrails.v2 is read and not replaced', async () => {
    const v2 = '{"v":2,"types":{"lint":{"on":false}},"rules":{}}';
    seed('guardrails', JSON.stringify({ ...{ judge: false }, rules: {} }));
    seed('guardrails.v2', v2);
    const s = await load();
    expect(typeOn(s.$guardrailsV2.get(), 'lint')).toBe(false);
    expect(typeOn(s.$guardrailsV2.get(), 'opinion')).toBe(true);
    expect(localStorage.getItem('guardrails.v2')).toBe(v2);
    expect(localStorage.getItem('guardrails.v2.rev')).toBe('4');
  });
});

describe('SRS-24 AC-16 the one-time change at load', () => {
  const lib = async () => ({
    ...(await import('@/utils/guardrailSettings')), ...(await import('@/utils/guardrailRouting')),
    ...(await import('@/utils/guardrailRules')),
  });
  const stored = (rules) => seed('guardrails.v2', JSON.stringify({ v: 2, types: {}, rules }));

  it('SRS-24 AC-16: a level with Send off gets Show me off, stored; hints are shown behind the link (D-20)', async () => {
    stored({ 'J:structure': { warning: { send: false } } });
    const s = await load();
    const g = await lib();
    const v2 = s.$guardrailsV2.get();
    expect(g.levelSwitch(v2, 'J:structure', 'warning', 'show')).toBe(false);
    expect(JSON.parse(localStorage['guardrails.v2']).rules['J:structure'].warning.show).toBe(false);
    for (const r of g.GUARDRAIL_RULES.filter((x) => x.type === 'opinion')) for (const l of r.reports) {
      if (r.id === 'J:structure' && l === 'warning') continue;
      expect(g.levelSwitch(v2, r.id, l, 'show'), `${r.id} ${l}`).toBe(true);
    }
    expect(localStorage.getItem('guardrails.v2.rev')).toBe('4');
  });

  it('SRS-24 AC-16: with every Opinion rule off nothing is asked and nothing new is shown', async () => {
    const { GUARDRAIL_RULES } = await import('@/utils/guardrailRules');
    stored(Object.fromEntries(GUARDRAIL_RULES.filter((r) => r.type === 'opinion')
      .map((r) => [r.id, Object.fromEntries(r.reports.map((l) => [l, { send: false, end: false }]))])));
    const s = await load();
    const g = await lib();
    for (const mode of ['request', 'end']) {
      const a = g.askSet(s.$guardrailsV2.get(), mode);
      expect([...a.breakers, ...a.pairs]).toEqual([]);
    }
    expect(g.showWanted(s.$guardrailsV2.get(), 'opinion')).toBe(false);
  });

  it('SRS-24 AC-16: with the mark present, a later load leaves Show me on although Send and End are off', async () => {
    stored({ 'J:structure': { warning: { send: false } } });
    seed('guardrails.v2.rev', '1');
    const s = await load();
    const g = await lib();
    expect(g.levelSwitch(s.$guardrailsV2.get(), 'J:structure', 'warning', 'show')).toBe(true);
  });

  it('SRS-24 AC-16: a fresh install has an empty v2 and the mark; an old hidden row gives no Opinion Show me', async () => {
    await load();
    const { GUARDRAIL_RULES } = await import('@/utils/guardrailRules');
    const fresh = JSON.parse(localStorage['guardrails.v2']); // the atom writes the property
    expect(fresh.types).toEqual({});
    const hinted = GUARDRAIL_RULES.filter((r) => r.type === 'opinion' && r.reports.includes('hint')).map((r) => r.id);
    expect(hinted).toHaveLength(19);
    expect(fresh.rules).toEqual(Object.fromEntries(hinted.map((id) => [id, { hint: { show: true } }]))); // D-20
    expect(localStorage.getItem('guardrails.v2.rev')).toBe('4');
    wipe();
    seed('guardrails', JSON.stringify({ judge: true, showRow: false }));
    const s = await load();
    // the old hidden row keeps Issue and Warning hidden; D-20 shows the Hints of the rules that run
    const g = await lib();
    const shown = g.GUARDRAIL_RULES.filter((r) => r.type === 'opinion')
      .flatMap((r) => r.reports.filter((l) => g.routeShow(s.$guardrailsV2.get(), r.id, l)));
    expect([...new Set(shown)]).toEqual(['hint']);
  });
});

describe('SRS-24 AC-28 the second one-time change at load', () => {
  const OLD = ['proximity', 'structure', 'pragnanz', 'focal_point', 'unreadable', 'figure_ground', 'clash', 'colour', 'similarity', 'overlap', 'broken', 'engagement', 'craft'];
  const BREAKERS = ['unreadable', 'clash', 'overlap', 'broken'];
  const offRules = (columns) => Object.fromEntries(OLD.map((id) => [`J:${id}`, Object.fromEntries(
    [BREAKERS.includes(id) ? 'issue' : 'warning', 'hint'].map((l) => [l, Object.fromEntries(columns.map((c) => [c, false]))]))]));
  const stored = (rules) => seed('guardrails.v2', JSON.stringify({ v: 2, types: {}, rules }));
  const lib = () => import('@/utils/guardrailRouting');
  const asked = async (s) => {
    const g = await lib();
    return ['request', 'end'].map((mode) => g.askSet(s.$guardrailsV2.get(), mode));
  };

  it('SRS-24 AC-28: every Opinion rule off (no mark): no question of any kind is asked after the load, the checks stay', async () => {
    stored(offRules(['send', 'end']));
    const s = await load();
    for (const a of await asked(s)) expect([a.breakers, a.pairs, a.findings]).toEqual([[], [], []]);
    expect((await asked(s))[0].checkRules.length).toBeGreaterThan(0);
    expect(localStorage.getItem('guardrails.v2.rev')).toBe('4');
  });

  it('SRS-24 AC-28: from mark 1 with every old rule off the six new rules go off; from mark 2 nothing changes', async () => {
    stored(offRules(['show', 'send']));
    seed('guardrails.v2.rev', '1');
    let s = await load();
    for (const a of await asked(s)) expect(a.findings).toEqual([]);
    expect(localStorage.getItem('guardrails.v2.rev')).toBe('4');
    wipe();
    const raw = JSON.stringify({ v: 2, types: {}, rules: offRules(['show', 'send']) });
    seed('guardrails.v2', raw);
    seed('guardrails.v2.rev', '2');
    s = await load();
    expect((await asked(s))[0].findings).toHaveLength(6);
    // from mark 2 only Hint Show me of the rules that run changes (D-20): the six new ones, the old stay as stored
    const after = JSON.parse(localStorage['guardrails.v2']);
    const before = (await import('@/utils/guardrailSettings')).decodeGuardrailsV2(raw); // defaults are not stored
    const added = Object.keys(after.rules).filter((id) => !(id in before.rules));
    expect(added).toHaveLength(6);
    // main_action's Hint Send also goes off (rev 3: every older Opinion Hint Send is off)
    for (const id of added) expect(after.rules[id]).toEqual({ hint: { show: true, ...(id === 'J:main_action' ? { send: false } : {}) } });
    for (const id of Object.keys(before.rules)) expect(after.rules[id]).toEqual(before.rules[id]);
  });

  it('SRS-24 AC-28: a fresh install has the six new rules on; junk under the mark runs the changes again', async () => {
    let s = await load();
    expect((await asked(s))[0].findings).toHaveLength(6);
    wipe();
    stored(offRules(['show', 'send']));
    seed('guardrails.v2.rev', 'junk');
    s = await load();
    expect((await asked(s))[0].findings).toEqual([]);
    expect(localStorage.getItem('guardrails.v2.rev')).toBe('4');
  });

  it('SRS-24 AC-30: "Describe what the reviewer sees" is on unless the stored value is "false"', async () => {
    expect((await load()).$describeSeen.get()).toBe(true);
    seed('guardrails.describe', 'false');
    expect((await load()).$describeSeen.get()).toBe(false);
    seed('guardrails.describe', 'junk');
    expect((await load()).$describeSeen.get()).toBe(true);
  });
});

describe('SRS-24 AC-16 the one-time change with a full storage', () => {
  /** A storage that reads `raw` under the key and refuses every write of it. */
  const full = (key, raw) => {
    const refuse = () => { throw new DOMException('full', 'QuotaExceededError') }
    if (raw != null) localStorage.setItem(key, raw)
    Object.defineProperty(localStorage, key, raw != null
      ? { configurable: true, enumerable: true, get: () => raw, set: refuse }
      : { configurable: true, enumerable: false, get: () => undefined, set: refuse })
  }
  afterEach(() => { delete localStorage['guardrails.v2'] })

  it('SRS-24 AC-16: the store loads and rules that are off stay off for the session; the mark is not written', async () => {
    const raw = JSON.stringify({ v: 2, types: {}, rules: { 'J:structure': { warning: { send: false } } } })
    full('guardrails.v2', raw)
    const s = await load()
    const g = await import('@/utils/guardrailSettings')
    expect(g.levelSwitch(s.$guardrailsV2.get(), 'J:structure', 'warning', 'show')).toBe(false)
    vi.useFakeTimers()
    const unbind = s.$guardrailsV2.listen(() => {}) // mounting reads storage again
    unbind()
    vi.advanceTimersByTime(5000)
    s.$guardrailsV2.listen(() => {})()
    vi.useRealTimers()
    expect(g.levelSwitch(s.$guardrailsV2.get(), 'J:structure', 'warning', 'show')).toBe(false)
    expect(localStorage.getItem('guardrails.v2.rev')).toBeNull()
    expect(localStorage['guardrails.v2']).toBe(raw)
  })

  it('SRS-24 AC-16: the migration of an old user also loads with a full storage, Opinion off', async () => {
    seed('aiPrimaryProvider', 'openrouter')
    full('guardrails.v2', null)
    const s = await load()
    const g = await import('@/utils/guardrailSettings')
    expect(g.typeOn(s.$guardrailsV2.get(), 'opinion')).toBe(false)
  })
})

describe('SRS-24 AC-35 the third one-time change at load: the Hint of main_action', () => {
  const stored = (rules) => seed('guardrails.v2', JSON.stringify({ v: 2, types: {}, rules }));
  const lib = async () => ({
    ...(await import('@/utils/guardrailSettings')), ...(await import('@/utils/guardrailRouting')),
    ...(await import('@/utils/guardrailRules')),
  });
  const warningOff = { send: false, show: false, end: false };

  it('SRS-24 AC-35: from mark 2 with the Warning of main_action off the rule stays off, also with a stored Hint End', async () => {
    stored({ 'J:main_action': { warning: warningOff, hint: { end: true } } });
    seed('guardrails.v2.rev', '2');
    const s = await load();
    const g = await lib();
    expect(g.ruleActive(s.$guardrailsV2.get(), 'J:main_action')).toBe(false);
    expect(g.askSet(s.$guardrailsV2.get(), 'request').findings).not.toContain('main_action');
    expect(localStorage.getItem('guardrails.v2.rev')).toBe('4');
  });

  it('SRS-24 AC-35: from mark 2 with the rule on, the Hint is at its default, shown behind the link (D-20)', async () => {
    stored({ 'J:main_action': { warning: { end: true } } });
    seed('guardrails.v2.rev', '2');
    const s = await load();
    const g = await lib();
    const v2 = s.$guardrailsV2.get();
    expect(['show', 'send', 'end'].map((c) => g.levelSwitch(v2, 'J:main_action', 'hint', c))).toEqual([true, true, false]);
    expect(localStorage.getItem('guardrails.v2.rev')).toBe('4');
  });

  it('SRS-24 AC-52: from mark 3 only Hint Show me changes and the mark is 4; from mark 4 nothing is written', async () => {
    const raw = JSON.stringify({ v: 2, types: {}, rules: { 'J:main_action': { hint: { end: true } }, 'J:structure': { warning: { send: false } } } });
    seed('guardrails.v2', raw);
    seed('guardrails.v2.rev', '3');
    await load();
    const after = JSON.parse(localStorage['guardrails.v2']);
    expect(after.rules['J:main_action'].hint).toEqual({ show: true, end: true }); // newHintFollows does not run again
    expect(after.rules['J:structure']).toEqual({ warning: { send: false }, hint: { show: true } });
    expect(localStorage.getItem('guardrails.v2.rev')).toBe('4');
    wipe();
    seed('guardrails.v2', raw);
    seed('guardrails.v2.rev', '4');
    await load();
    expect(localStorage['guardrails.v2']).toBe(raw);
  });

  it('SRS-24 AC-35: a migrated Hint End goes when the Warning End was turned off, and no end-of-turn run starts', async () => {
    const { GUARDRAIL_RULES } = await import('@/utils/guardrailRules');
    const rules = Object.fromEntries(GUARDRAIL_RULES.filter((r) => r.type === 'opinion' && r.kind !== 'finding')
      .map((r) => [r.id, Object.fromEntries(r.reports.map((l) => [l, { end: false }]))]));
    for (const r of GUARDRAIL_RULES.filter((x) => x.kind === 'finding')) rules[r.id] = { warning: { end: false } };
    rules['J:main_action'] = { issue: { end: true }, warning: { end: false }, hint: { end: true } };
    stored(rules);
    seed('guardrails.v2.rev', '2');
    const s = await load();
    const g = await lib();
    const v2 = s.$guardrailsV2.get();
    expect(g.levelSwitch(v2, 'J:main_action', 'hint', 'end')).toBe(false);
    expect(g.askSet(v2, 'end').findings).toEqual([]);
    expect(g.endJudgeWanted(v2)).toBe(false);
  });

  it('SRS-24 AC-35: with Hint Send off for every older rule, main_action has it off, whatever the other new rules hold', async () => {
    const { GUARDRAIL_RULES } = await import('@/utils/guardrailRules');
    stored(Object.fromEntries(GUARDRAIL_RULES.filter((r) => r.type === 'opinion' && r.kind !== 'finding' && r.reports.includes('hint'))
      .map((r) => [r.id, { hint: { send: false } }])));
    seed('guardrails.v2.rev', '2');
    const s = await load();
    const g = await lib();
    expect(g.levelSwitch(s.$guardrailsV2.get(), 'J:main_action', 'hint', 'send')).toBe(false);
    expect(g.levelSwitch(s.$guardrailsV2.get(), 'J:main_action', 'warning', 'send')).toBe(true);
  });

  it('SRS-24 AC-35: with no mark and every older Opinion rule off, all six new rules are off, the Hint included', async () => {
    const { GUARDRAIL_RULES } = await import('@/utils/guardrailRules');
    stored(Object.fromEntries(GUARDRAIL_RULES.filter((r) => r.type === 'opinion' && r.kind !== 'finding')
      .map((r) => [r.id, Object.fromEntries(r.reports.map((l) => [l, { send: false, end: false }]))])));
    const s = await load();
    const g = await lib();
    for (const r of g.GUARDRAIL_RULES.filter((x) => x.kind === 'finding')) expect(g.ruleActive(s.$guardrailsV2.get(), r.id), r.id).toBe(false);
  });
});
