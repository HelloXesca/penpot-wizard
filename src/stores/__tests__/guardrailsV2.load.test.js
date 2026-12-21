// SRS-20 AC-12 (FR-11.2, FR-11.7, D-1): the migration at module load. The store is imported fresh per test.
import './beautyMemoryStorage'; // FIRST
import { describe, it, expect, beforeEach, vi } from 'vitest';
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
  });
});
