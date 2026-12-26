// SRS-20 AC-12 (FR-11.2, FR-11.4, FR-11.5, FR-11.6, FR-11.7): the store half of guardrails.v2 and its one-time migration.
import './beautyMemoryStorage'; // FIRST
import { describe, it, expect, beforeEach } from 'vitest';
import { emptyGuardrailsV2, typeOn, levelSwitch } from '@/utils/guardrailSettings';
import { decodeLevelEnabled, imagesEnabledFromLegacy } from '../aiSetupLogic';

const s = await import('@/stores/settingsStore');

const oldDefaults = () => JSON.stringify({ ...s.GUARDRAILS_DEFAULTS, rules: {} });
const oldWith = (patch) => JSON.stringify({ ...s.GUARDRAILS_DEFAULTS, rules: {}, ...patch });
// The migration reads the global storage, like the atoms. persistentAtom reads storage properties and getItem reads
// the map, so seed both (a browser's Storage is one thing). `fresh()` wipes it first.
const fresh = () => {
  localStorage.clear();
  for (const k of Object.keys(localStorage)) delete localStorage[k];
  return {
    setItem: (k, v) => { localStorage.setItem(k, v); localStorage[k] = v; },
    getItem: (k) => localStorage.getItem(k),
    get length() { return localStorage.length; },
  };
};
const EMPTY = '{"v":2,"types":{},"rules":{}}';
// SRS-24 FR-6.8: an old user's Balance list switch was off, so the migration keeps its confirmed Warning off the list
const BALANCE_OFF = { 'B-7': { warning: { show: false } } };
const OLD_DEFAULTS_V2 = { v: 2, types: { opinion: { on: false } }, rules: BALANCE_OFF };

beforeEach(() => {
  s.$guardrailsV2.set(emptyGuardrailsV2());
  s.$decisionModel.set('luna');
  s.$primaryProvider.set('');
});

describe('SRS-20 AC-12 migration at start', () => {
  it('SRS-20 AC-12 FR-11.2: stored old defaults migrate once: Opinion off, written as the only delta', () => {
    const mem = fresh();
    mem.setItem('guardrails', oldDefaults());
    expect(s.migrateGuardrailsOnce()).toBe(true);
    expect(mem.getItem('guardrails.v2')).toBe(JSON.stringify(OLD_DEFAULTS_V2));
    expect(s.$guardrailsV2.get()).toEqual(OLD_DEFAULTS_V2);
    expect(typeOn(s.$guardrailsV2.get(), 'lint')).toBe(true);
    expect(typeOn(s.$guardrailsV2.get(), 'opinion')).toBe(false);
  });

  it('SRS-20 AC-12 FR-11.5: the old key is left byte-identical', () => {
    const mem = fresh();
    const raw = '{ "suggest" :  true , "unknownKey": 5,\n "rules": { "X-9": { "show": false } }, "judge": true }';
    mem.setItem('guardrails', raw);
    s.migrateGuardrailsOnce();
    expect(mem.getItem('guardrails')).toBe(raw);
    expect(mem.length).toBe(2);
  });

  it('SRS-20 AC-12 FR-11.2: with guardrails.v2 present nothing is migrated again', () => {
    const mem = fresh();
    mem.setItem('guardrails', oldDefaults());
    expect(s.migrateGuardrailsOnce()).toBe(true);
    const v2 = mem.getItem('guardrails.v2');
    expect(s.migrateGuardrailsOnce()).toBe(false);
    mem.setItem('guardrails', oldWith({ suggest: false }));
    expect(s.migrateGuardrailsOnce()).toBe(false);
    expect(mem.getItem('guardrails.v2')).toBe(v2);

    const mine = fresh();
    mine.setItem('guardrails', oldDefaults());
    mine.setItem('guardrails.v2', '{"v":2,"types":{"lint":{"on":false}},"rules":{}}');
    s.$guardrailsV2.set(emptyGuardrailsV2());
    expect(s.migrateGuardrailsOnce()).toBe(false);
    expect(mine.getItem('guardrails.v2')).toBe('{"v":2,"types":{"lint":{"on":false}},"rules":{}}');
    expect(s.$guardrailsV2.get()).toEqual(emptyGuardrailsV2());
  });

  it('SRS-20 AC-12 FR-11.2: a delta with no type change is still written', () => {
    const mem = fresh();
    mem.setItem('guardrails', oldWith({ judge: true }));
    expect(s.migrateGuardrailsOnce()).toBe(true);
    expect(mem.getItem('guardrails.v2')).toBe(JSON.stringify({ v: 2, types: {}, rules: BALANCE_OFF }));
    expect(s.migrateGuardrailsOnce()).toBe(false);
  });

  it('SRS-20 AC-12 FR-11.7 D-1: a fresh install has both types on, an empty v2 is written and no guardrails key is created', () => {
    const mem = fresh();
    expect(s.migrateGuardrailsOnce()).toBe(true);
    expect(mem.getItem('guardrails.v2')).toBe(EMPTY);
    expect(mem.getItem('guardrails')).toBeNull();
    expect(mem.length).toBe(1);
    expect(typeOn(s.$guardrailsV2.get(), 'lint')).toBe(true);
    expect(typeOn(s.$guardrailsV2.get(), 'opinion')).toBe(true);
    expect(s.$decisionModel.get()).toBe('luna');
    expect(s.migrateGuardrailsOnce()).toBe(false);
  });

  it('SRS-20 AC-12 FR-2.6 D-1: a set-up user without a guardrails key migrates the old defaults (Opinion off)', () => {
    for (const [k, v] of [['aiPrimaryProvider', 'openai'], ['openaiApiKey', 'sk-x'], ['openrouterApiKey', 'or-x']]) {
      const mem = fresh();
      mem.setItem(k, v);
      expect(s.migrateGuardrailsOnce()).toBe(true);
      expect(mem.getItem('guardrails.v2')).toBe(JSON.stringify(OLD_DEFAULTS_V2));
      expect(mem.getItem('guardrails')).toBeNull();
    }
    const blank = fresh();
    blank.setItem('openaiApiKey', '  ');
    s.migrateGuardrailsOnce();
    expect(blank.getItem('guardrails.v2')).toBe(EMPTY);
  });

  it('SRS-20 AC-12 FR-11.2: a corrupt old value migrates like the defaults and stays as it was', () => {
    const mem = fresh();
    mem.setItem('guardrails', '{nope');
    expect(s.migrateGuardrailsOnce()).toBe(true);
    expect(typeOn(s.$guardrailsV2.get(), 'opinion')).toBe(false);
    expect(mem.getItem('guardrails')).toBe('{nope');
  });

  it('SRS-20 AC-12 FR-11.4: OpenRouter + Jev keeps Jev', () => {
    const mem = fresh();
    mem.setItem('guardrails', oldWith({ judge: true, judgeModel: 'jev' }));
    s.$primaryProvider.set('openrouter');
    s.migrateGuardrailsOnce();
    expect(s.$decisionModel.get()).toBe('jev');
  });

  it('SRS-20 AC-12 FR-11.4: OpenAI + Jev moves to Luna, silently', () => {
    const mem = fresh();
    mem.setItem('guardrails', oldWith({ judge: true, judgeModel: 'jev' }));
    s.$primaryProvider.set('openai');
    s.migrateGuardrailsOnce();
    expect(s.$decisionModel.get()).toBe('luna');
    expect(mem.getItem('decisionModelNote')).toBeNull();
  });

  it('SRS-20 AC-12 FR-11.4: Jev without a provider moves to Luna, silently', () => {
    const mem = fresh();
    mem.setItem('guardrails', oldWith({ judge: true, judgeModel: 'jev' }));
    s.migrateGuardrailsOnce();
    expect(s.$decisionModel.get()).toBe('luna');
  });

  it('SRS-20 AC-12 FR-11.4: Luna stays Luna with either provider', () => {
    for (const provider of ['openai', 'openrouter']) {
      const mem = fresh();
      mem.setItem('guardrails', oldWith({ judge: true, judgeModel: 'luna' }));
      s.$primaryProvider.set(provider);
      s.migrateGuardrailsOnce();
      expect(s.$decisionModel.get()).toBe('luna');
    }
  });

  it('SRS-20 AC-12 FR-11.2: hints, review and "Judge in the review" reach the stored switches', () => {
    const mem = fresh();
    mem.setItem('guardrails', oldWith({ includeHints: true, reviewAfterTurn: true, judge: true, judgeInReview: false }));
    s.migrateGuardrailsOnce();
    const v2 = s.$guardrailsV2.get();
    expect(levelSwitch(v2, 'B-6', 'hint', 'send')).toBe(true);
    expect(levelSwitch(v2, 'B-1', 'warning', 'end')).toBe(true);
    expect(levelSwitch(v2, 'B-7', 'warning', 'end')).toBe(false);
    expect(levelSwitch(v2, 'J:structure', 'warning', 'end')).toBe(false);
  });

  it('SRS-20 AC-12 FR-10.1, FR-11.4: the store exports no $guardrails, setGuardrail or $decisionModelNote', () => {
    expect(s.$guardrails).toBeUndefined();
    expect(s.setGuardrail).toBeUndefined();
    expect(s.$decisionModelNote).toBeUndefined();
    const mem = fresh();
    mem.setItem('guardrails', oldWith({ judge: true, judgeModel: 'jev' }));
    s.$primaryProvider.set('openai');
    s.migrateGuardrailsOnce();
    expect(mem.getItem('decisionModelNote')).toBeNull();
    expect('decisionModelNote' in localStorage).toBe(false);
  });
});

describe('SRS-20 AC-12 FR-11.6 Models atoms', () => {
  it('SRS-20 AC-12 FR-11.6: Models atoms default to on, and bad stored values read as the defaults', () => {
    expect(s.$decisionsEnabled.get()).toBe(true);
    expect(s.$imagesEnabled.get()).toBe(true);
    expect(s.$levelEnabled.get()).toEqual({ ultra: true, high: true, medium: true, low: true });
    expect(s.$decisionModel.get()).toBe('luna');
    expect(decodeLevelEnabled('{"ultra":false}')).toEqual({ ultra: false, high: true, medium: true, low: true });
    expect(decodeLevelEnabled('{"ultra":false,"high":false,"medium":false,"low":false}')).toEqual({ ultra: true, high: true, medium: true, low: true });
    for (const raw of ['{nope', '[]', '{"low":"no","x":false}']) {
      const v = decodeLevelEnabled(raw);
      expect(v).toEqual({ ultra: true, high: true, medium: true, low: true });
      expect(Object.keys(v)).toHaveLength(4);
    }
  });

  it('SRS-20 AC-12 FR-11.6: imagesEnabledFromLegacy', () => {
    expect(imagesEnabledFromLegacy('', [{ id: 'a' }])).toBe(false);
    expect(imagesEnabledFromLegacy('', [])).toBe(true);
    expect(imagesEnabledFromLegacy('a', [{ id: 'a' }])).toBe(true);
    expect(imagesEnabledFromLegacy('', undefined)).toBe(true);
  });
});
