// @covers SRS-16 AC-10, SRS-20 AC-11
// SRS-4: the settings store against the invariants of specs/quint/srs4_ai_setup.qnt.
// Network is mocked: a key starting with "good" is accepted, anything else is rejected.
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('openai', () => ({
  default: class {
    constructor({ apiKey }) { this.apiKey = apiKey; }
    get models() {
      const ok = this.apiKey.startsWith('good');
      return {
        list: async () => {
          if (!ok) { const e = new Error('401'); e.status = 401; throw e; }
          return { data: [
            { id: 'gpt-6-luna', created: 3 }, { id: 'gpt-6.1-terra', created: 4 },
            { id: 'gpt-image-2.6-flare', created: 2 }, { id: 'text-embedding-3-small', created: 1 },
          ] };
        },
      };
    }
  },
}));

const OR_MODELS = [
  { id: 'openai/gpt-6-luna', name: 'GPT-6 Luna', supported_parameters: ['tools', 'structured_outputs'], architecture: { input_modalities: ['text'], output_modalities: ['text'] }, pricing: { prompt: '0.0000001', completion: '0.0000005' } },
  { id: 'google/gemini-3.1-flash-lite-image', name: 'Flash Lite Image', supported_parameters: [], architecture: { input_modalities: ['text'], output_modalities: ['image', 'text'] }, pricing: { prompt: '0.00000025', completion: '0.0000015' } },
];

// SRS-20 FR-10.2: OpenRouter key checks (/key, the first request of every check) made while OpenRouter was not in
// use (must stay 0). The /models request that follows belongs to a check that started while it was in use.
let strayOpenrouterCalls = 0;
globalThis.fetch = vi.fn(async (url, opts = {}) => {
  if (String(url).includes('openrouter.ai') && String(url).endsWith('/key')) {
    const inUse = store.$primaryProvider.get() === 'openrouter' || store.$imageProvider.get() === 'openrouter';
    if (!inUse) strayOpenrouterCalls += 1;
  }
  const auth = opts.headers?.Authorization || '';
  const ok = auth.startsWith('Bearer good');
  if (String(url).endsWith('/key')) return { ok, status: ok ? 200 : 401, json: async () => ({}) };
  return { ok: true, status: 200, json: async () => ({ data: OR_MODELS }) };
});

import { emptyGuardrailsV2, withTypeOn, typeOn } from '@/utils/guardrailSettings';
const store = await import('@/stores/settingsStore');
const {
  $primaryProvider, $imageProviderOverride, $imageProvider, $modelCatalog,
  $levelModels, $levelModelIds, $selectedImageModel, $isValidatedOpenai, $isValidatedOpenrouter,
  $openaiApiKey, $openrouterApiKey, $isConnected, $keyStatus, $availableModels,
  choosePrimaryProvider, setProviderKey, checkProviderKey, setImageProviderOverride,
  setLevelModel, setSelectedImageModel, migrateSettingsOnce, diagnoseTextModelFailure,
  $guardrailsV2, $decisionsEnabled, setDecisionsEnabled,
  $imagesEnabled, $decisionModel,
} = store;

const valid = (p) => (p === 'openai' ? $isValidatedOpenai : $isValidatedOpenrouter).get();
const PROVS = ['openai', 'openrouter'];

function reset() {
  $primaryProvider.set(''); $imageProviderOverride.set(''); $modelCatalog.set({});
  $levelModels.set({}); $selectedImageModel.set('');
  $openaiApiKey.set(''); $openrouterApiKey.set('');
  $isValidatedOpenai.set(false); $isValidatedOpenrouter.set(false);
  $imagesEnabled.set(true); $decisionModel.set('luna');
  strayOpenrouterCalls = 0;
}

/** The invariants of the Quint model (all_inv), on the real store. */
function checkInvariants() {
  const primary = $primaryProvider.get();
  const imageProvider = $imageProvider.get();
  const catalog = $modelCatalog.get();
  // SRS-7: the text selection is now the per-level overrides plus what each level resolves to.
  const overrides = Object.values($levelModels.get());
  const resolved = Object.values($levelModelIds.get()).filter(Boolean);
  const inText = (id) => (catalog[primary]?.text || []).some((m) => m.id === id);
  const image = $selectedImageModel.get();
  const used = (p) => Boolean(primary) && (p === primary || p === imageProvider);

  // inv_noPrimaryNoState
  if (!primary) {
    expect(overrides).toEqual([]);
    expect(resolved).toEqual([]);
    expect(image).toBe('');
    expect(Object.keys(catalog)).toEqual([]);
  }
  // inv_overridesFollowPrimary
  expect(Boolean(primary)).toBe(Boolean(imageProvider));
  // inv_selectionMatchesProvider (FR-4.1)
  for (const id of [...overrides, ...resolved]) expect(inText(id)).toBe(true);
  if (image) expect((catalog[imageProvider]?.image || []).some((m) => m.id === image)).toBe(true);
  // inv_selectionNeedsValidKey (FR-2.4, FR-7.1)
  if (overrides.length || resolved.length) expect(valid(primary)).toBe(true);
  if (image) expect(valid(imageProvider)).toBe(true);
  for (const p of PROVS) {
    if (catalog[p]) {
      expect(used(p)).toBe(true);   // inv_fetchedOnlyUsed (FR-3)
      expect(valid(p)).toBe(true);  // inv_fetchedNeedsValidKey
    }
  }
  // inv_completeSound (FR-6.1)
  if ($isConnected.get()) {
    expect(valid(primary)).toBe(true);
    expect(resolved).toHaveLength(4); // every level has a model (SRS-7 FR-5.1)
  }
}

beforeEach(reset);

describe('guided setup scenarios', () => {
  it('AC-1/AC-2: choose a provider, paste a good key, get defaults and a complete setup', async () => {
    expect($isConnected.get()).toBe(false);
    choosePrimaryProvider('openai');
    setProviderKey('openai', 'good-key');
    expect($keyStatus.get().openai).toBe('unchecked');
    await checkProviderKey('openai');
    expect($keyStatus.get().openai).toBe('valid');
    // SRS-7 FR-3: Low and Medium get their tiers; Sol and Astra are missing, so the nearest lower tier.
    expect($levelModelIds.get()).toEqual({
      low: 'gpt-6-luna', medium: 'gpt-6.1-terra', high: 'gpt-6.1-terra', ultra: 'gpt-6.1-terra',
    });
    expect($selectedImageModel.get()).toBe('gpt-image-2.6-flare');
    expect($isConnected.get()).toBe(true);
    checkInvariants();
  });

  it('AC-3: lists contain only the serving provider; the embedding model is not offered', async () => {
    choosePrimaryProvider('openai');
    setProviderKey('openai', 'good-key');
    await checkProviderKey('openai');
    expect($availableModels.get().map((m) => m.id)).toEqual(['gpt-6.1-terra', 'gpt-6-luna']);
    setLevelModel('low', 'openai/gpt-6-luna'); // another provider's model is refused
    expect($levelModels.get()).toEqual({});
    setLevelModel('ultra', 'gpt-6-luna');
    expect($levelModelIds.get().ultra).toBe('gpt-6-luna');
  });

  it('AC-4: images from OpenRouter need the OpenRouter key and never change the text list', async () => {
    choosePrimaryProvider('openai');
    setProviderKey('openai', 'good-key');
    await checkProviderKey('openai');
    setImageProviderOverride('openrouter');
    expect($imageProvider.get()).toBe('openrouter');
    expect($selectedImageModel.get()).toBe('');
    expect($isConnected.get()).toBe(true); // images are optional (FR-6.2)
    setProviderKey('openrouter', 'good-or');
    await checkProviderKey('openrouter');
    expect($selectedImageModel.get()).toBe('google/gemini-3.1-flash-lite-image');
    expect($availableModels.get().every((m) => m.provider === 'openai')).toBe(true);
    checkInvariants();
  });

  it('AC-5: switching provider clears selections and the override, and keeps both keys', async () => {
    choosePrimaryProvider('openai');
    setProviderKey('openai', 'good-key');
    await checkProviderKey('openai');
    setImageProviderOverride('openrouter');
    setProviderKey('openrouter', 'good-or');
    await checkProviderKey('openrouter');
    choosePrimaryProvider('openrouter');
    expect($imageProviderOverride.get()).toBe('');
    expect($openaiApiKey.get()).toBe('good-key');
    expect($openrouterApiKey.get()).toBe('good-or');
    expect($modelCatalog.get().openai).toBeUndefined();
    // OpenRouter was already fetched and is now primary: defaults apply straight away.
    expect($levelModelIds.get().low).toBe('openai/gpt-6-luna');
    checkInvariants();
  });

  it('AC-6: a key that fails its next check clears its models and re-locks the setup', async () => {
    choosePrimaryProvider('openrouter');
    setProviderKey('openrouter', 'good-or');
    await checkProviderKey('openrouter');
    expect($isConnected.get()).toBe(true);
    setProviderKey('openrouter', 'revoked');
    await checkProviderKey('openrouter');
    expect($keyStatus.get().openrouter).toBe('invalid');
    expect($levelModelIds.get().low).toBe('');
    expect($isConnected.get()).toBe(false);
    checkInvariants();
  });

  it('a key for a provider that is not in use is not checked (FR-3.1)', async () => {
    choosePrimaryProvider('openai');
    setProviderKey('openrouter', 'good-or');
    expect(await checkProviderKey('openrouter')).toBe(false);
    expect($modelCatalog.get().openrouter).toBeUndefined();
  });

  it('AC-7 / FR-8.4: migration keeps an OpenRouter-only setup working and drops embedding keys', () => {
    const data = new Map();
    const ls = {
      getItem: (k) => (data.has(k) ? data.get(k) : null),
      setItem: (k, v) => data.set(k, String(v)),
      removeItem: (k) => data.delete(k),
    };
    ls.setItem('openrouterApiKey', 'sk-or-1');
    ls.setItem('isValidatedOpenrouter', 'true');
    ls.setItem('selectedLanguageModel', 'openai/gpt-6-luna');
    ls.setItem('availableModels', JSON.stringify([{ id: 'openai/gpt-6-luna', name: 'Luna', provider: 'openrouter' }]));
    ls.setItem('selectedEmbeddingModel', 'text-embedding-ada-002');
    ls.setItem('availableEmbeddingModels', '[]');
    $openrouterApiKey.set('sk-or-1'); $isValidatedOpenrouter.set(true);

    expect(migrateSettingsOnce(ls)).toBe(true);
    expect($primaryProvider.get()).toBe('openrouter');
    expect($isConnected.get()).toBe(true);
    expect(ls.getItem('selectedEmbeddingModel')).toBeNull();
    expect(ls.getItem('availableEmbeddingModels')).toBeNull();
    expect(ls.getItem('openrouterApiKey')).toBe('sk-or-1');
    expect(migrateSettingsOnce(ls)).toBe(false); // runs once
    checkInvariants();
  });
});

describe('diagnoseTextModelFailure: why a chat request failed with "Failed to fetch"', () => {
  async function setUp() {
    choosePrimaryProvider('openai');
    setProviderKey('openai', 'good-key');
    await checkProviderKey('openai');
  }

  it('a key the provider now rejects is named, marked invalid, and re-locks the setup', async () => {
    await setUp();
    // The key stops working (revoked) without the user editing it.
    $openaiApiKey.set('revoked-key');
    const cause = await diagnoseTextModelFailure('gpt-6-luna');
    expect(cause.type).toBe('AuthError');
    expect(cause.message).toMatch(/OpenAI rejected this key.*Settings > Models/);
    expect($keyStatus.get().openai).toBe('invalid');
    expect($isConnected.get()).toBe(false);
    checkInvariants();
  });

  it('a model the key cannot use is named', async () => {
    await setUp();
    const cause = await diagnoseTextModelFailure('gpt-6.3-astra');
    expect(cause).toEqual({
      type: 'ModelUnavailable',
      message: 'The model gpt-6.3-astra is not available with this key. Choose another model for this level in Settings > Models.',
    });
    expect($isConnected.get()).toBe(true);
  });

  it('a working key and a listed model: it really is the network (null)', async () => {
    await setUp();
    expect(await diagnoseTextModelFailure('gpt-6-luna')).toBeNull();
    expect($isConnected.get()).toBe(true);
  });
});

describe('random action sequences keep the Quint invariants', () => {
  // Small seeded PRNG so failures reproduce.
  const rng = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

  it('300 sequences of 25 actions', async () => {
    for (let run = 0; run < 300; run++) {
      reset();
      const r = rng(run + 1);
      const pick = (xs) => xs[Math.floor(r() * xs.length)];
      for (let step = 0; step < 25; step++) {
        const p = pick(PROVS);
        const action = Math.floor(r() * 7);
        if (action === 0) choosePrimaryProvider(p);
        else if (action === 1) setProviderKey(p, pick(['good-a', 'good-b', 'bad', '']));
        else if (action === 2) await checkProviderKey(p);
        else if (action === 3) setImageProviderOverride(pick(['', ...PROVS]));
        else if (action === 4) {
          const ids = [...PROVS.flatMap((q) => ($modelCatalog.get()[q]?.text || []).map((m) => m.id)), 'junk', ''];
          setLevelModel(pick(['ultra', 'high', 'medium', 'low', 'junk']), pick(ids));
        } else if (action === 5) {
          const ids = [...PROVS.flatMap((q) => ($modelCatalog.get()[q]?.image || []).map((m) => m.id)), 'junk', ''];
          setSelectedImageModel(pick(ids));
        } else {
          // A concurrent edit while a check is in flight: the stale result must be ignored.
          const pending = checkProviderKey(p);
          setProviderKey(p, pick(['good-c', 'bad-c']));
          await pending;
        }
        checkInvariants();
      }
    }
  }, 60000);

  it('SRS-20 AC-11 FR-10.2: 100 sequences of 25 actions with the Opinion type on keep the SRS-4 invariants and never check a provider that is not in use', async () => {
    // Bounds: 100 seeds x 25 steps; the Opinion type and Decisions switches are actions too; these actions must never start an OpenRouter request.
    for (let run = 0; run < 100; run++) {
      reset();
      $guardrailsV2.set(withTypeOn(emptyGuardrailsV2(), 'opinion', true));
      setDecisionsEnabled(true);
      const r = rng(run + 1001);
      const pick = (xs) => xs[Math.floor(r() * xs.length)];
      for (let step = 0; step < 25; step++) {
        const p = pick(PROVS);
        const action = Math.floor(r() * 9);
        if (action === 0) choosePrimaryProvider(p);
        else if (action === 1) setProviderKey(p, pick(['good-a', 'good-b', 'bad', '']));
        else if (action === 2) await checkProviderKey(p);
        else if (action === 3) setImageProviderOverride(pick(['', ...PROVS]));
        else if (action === 4) {
          const ids = [...PROVS.flatMap((q) => ($modelCatalog.get()[q]?.text || []).map((m) => m.id)), 'junk', ''];
          setLevelModel(pick(['ultra', 'high', 'medium', 'low', 'junk']), pick(ids));
        } else if (action === 5) {
          const ids = [...PROVS.flatMap((q) => ($modelCatalog.get()[q]?.image || []).map((m) => m.id)), 'junk', ''];
          setSelectedImageModel(pick(ids));
        } else if (action === 6) {
          $guardrailsV2.set(withTypeOn($guardrailsV2.get(), 'opinion', !typeOn($guardrailsV2.get(), 'opinion')));
        } else if (action === 7) {
          setDecisionsEnabled(!$decisionsEnabled.get());
        } else {
          // an edit, or the Opinion type going off, while a check is in flight
          const pending = checkProviderKey(p);
          if (r() < 0.5) setProviderKey(p, pick(['good-c', 'bad-c']));
          else $guardrailsV2.set(withTypeOn($guardrailsV2.get(), 'opinion', false));
          await pending;
        }
        checkInvariants();
        expect(strayOpenrouterCalls).toBe(0);
      }
    }
  }, 60000);
});
