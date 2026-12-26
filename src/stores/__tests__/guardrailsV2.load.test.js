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
    expect(localStorage.getItem('guardrails.v2.rev')).toBe('1');
  });
});

describe('SRS-24 AC-16 the one-time change at load', () => {
  const lib = async () => ({
    ...(await import('@/utils/guardrailSettings')), ...(await import('@/utils/guardrailRouting')),
    ...(await import('@/utils/guardrailRules')),
  });
  const stored = (rules) => seed('guardrails.v2', JSON.stringify({ v: 2, types: {}, rules }));

  it('SRS-24 AC-16: a level with Send off gets Show me off, stored; the other Opinion levels are shown, hints are not', async () => {
    stored({ 'J:structure': { warning: { send: false } } });
    const s = await load();
    const g = await lib();
    const v2 = s.$guardrailsV2.get();
    expect(g.levelSwitch(v2, 'J:structure', 'warning', 'show')).toBe(false);
    expect(JSON.parse(localStorage['guardrails.v2']).rules['J:structure'].warning.show).toBe(false);
    for (const r of g.GUARDRAIL_RULES.filter((x) => x.type === 'opinion')) for (const l of r.reports) {
      if (r.id === 'J:structure' && l === 'warning') continue;
      expect(g.levelSwitch(v2, r.id, l, 'show'), `${r.id} ${l}`).toBe(l !== 'hint');
    }
    expect(localStorage.getItem('guardrails.v2.rev')).toBe('1');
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
    expect(localStorage.getItem('guardrails.v2')).toBe('{"v":2,"types":{},"rules":{}}');
    expect(localStorage.getItem('guardrails.v2.rev')).toBe('1');
    wipe();
    seed('guardrails', JSON.stringify({ judge: true, showRow: false }));
    const s = await load();
    expect((await lib()).showWanted(s.$guardrailsV2.get(), 'opinion')).toBe(false);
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
