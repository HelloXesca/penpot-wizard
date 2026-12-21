import './beautyMemoryStorage';
import { describe, it, expect, beforeEach } from 'vitest';
import * as settings from '@/stores/settingsStore';
import { decisionRouteNow, opinionGateNow, opinionRunsNow, __setDecisionRoute } from '@/stores/guardrailRoutingStore';
import { setOld, setType } from './guardrailsTestKit';

describe('SRS-20 AC-7 guardrailRoutingStore', () => {
  beforeEach(() => {
    __setDecisionRoute(null);
    setOld(settings, { judge: true });
    settings.$primaryProvider.set('openrouter');
    settings.$openrouterApiKey.set('k');
    settings.$isValidatedOpenrouter.set(true);
    settings.$openaiApiKey.set('');
    settings.$isValidatedOpenai.set(false);
  });

  it('SRS-20 AC-7 the gate is ok with a valid key and gives the judge and route', () => {
    expect(opinionGateNow()).toEqual({ ok: true, judge: 'luna', route: 'openrouter' });
    expect(opinionRunsNow()).toBe(true);
    expect(decisionRouteNow().available).toBe(true);
  });
  it('SRS-20 AC-7 reasons: off, decisions-off, key with the provider name', () => {
    setType(settings, 'opinion', false);
    expect(opinionGateNow()).toEqual({ ok: false, reason: 'off' });
    setType(settings, 'opinion', true);
    settings.$decisionsEnabled.set(false);
    expect(opinionGateNow()).toEqual({ ok: false, reason: 'decisions-off' });
    settings.$decisionsEnabled.set(true);
    settings.$isValidatedOpenrouter.set(false);
    expect(opinionGateNow()).toEqual({ ok: false, reason: 'key', provider: 'OpenRouter' });
    settings.$primaryProvider.set('openai');
    expect(opinionGateNow()).toEqual({ ok: false, reason: 'key', provider: 'OpenAI' });
    settings.$primaryProvider.set('');
    expect(opinionGateNow().provider).toBe('provider');
    expect(opinionRunsNow()).toBe(false);
  });
  it('SRS-20 AC-7 __setDecisionRoute replaces the route and null restores it', () => {
    __setDecisionRoute(() => ({ available: false, route: null, needs: 'openai' }));
    expect(opinionGateNow()).toEqual({ ok: false, reason: 'key', provider: 'OpenAI' });
    __setDecisionRoute(() => ({ available: true, route: 'openai', needs: null }));
    expect(opinionGateNow()).toEqual({ ok: true, judge: 'luna', route: 'openai' });
    __setDecisionRoute(null);
    expect(opinionGateNow().route).toBe('openrouter');
  });
});
