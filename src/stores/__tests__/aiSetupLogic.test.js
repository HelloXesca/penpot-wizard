import { describe, it, expect } from 'vitest';
import {
  buildOpenaiModels,
  buildOpenrouterModels,
  pickDefaultModel,
  imageProviderOf,
  isProviderInUse,
  migrateLegacySettings,
} from '@/stores/aiSetupLogic';

describe('buildOpenaiModels', () => {
  it('splits image models, drops non-chat models, newest first', () => {
    const { text, image } = buildOpenaiModels([
      { id: 'gpt-6-luna', created: 3 },
      { id: 'gpt-image-2.6-flare', created: 2 },
      { id: 'text-embedding-3-small', created: 5 },
      { id: 'whisper-1', created: 6 },
      { id: 'gpt-6.1-terra', created: 4 },
    ]);
    expect(text.map((m) => m.id)).toEqual(['gpt-6.1-terra', 'gpt-6-luna']);
    expect(image.map((m) => m.id)).toEqual(['gpt-image-2.6-flare']);
    expect(text.every((m) => m.provider === 'openai')).toBe(true);
  });
});

describe('buildOpenrouterModels', () => {
  const api = [
    { id: 'a/text', name: 'A', supported_parameters: ['tools', 'structured_outputs'], architecture: { input_modalities: ['text'], output_modalities: ['text'] }, pricing: { prompt: '0.000001', completion: '0.000002' } },
    { id: 'b/notools', name: 'B', supported_parameters: ['structured_outputs'], architecture: { input_modalities: ['text'], output_modalities: ['text'] } },
    { id: 'c/image', name: 'C', supported_parameters: [], architecture: { input_modalities: ['text'], output_modalities: ['image', 'text'] }, pricing: { prompt: '0.0000005', completion: '0.0000015' } },
  ];
  it('keeps tool-capable text models and image-output models, with a price per 1M tokens', () => {
    const { text, image } = buildOpenrouterModels(api);
    expect(text.map((m) => m.id)).toEqual(['a/text']);
    expect(text[0].price).toBeCloseTo(3);
    expect(image.map((m) => m.id)).toEqual(['c/image']);
  });
});

describe('pickDefaultModel (FR-4.2)', () => {
  it('uses the first table entry that is in the list (FR-4.2a)', () => {
    const list = [{ id: 'gpt-image-2.5-flare' }, { id: 'gpt-image-2.6-flare' }];
    expect(pickDefaultModel('openai', 'image', list)).toBe('gpt-image-2.6-flare');
    expect(pickDefaultModel('openai', 'image', [{ id: 'x' }, { id: 'gpt-image-2.5-flare' }])).toBe('gpt-image-2.5-flare');
  });
  it('OpenRouter falls back to the cheapest priced model, without batch variants or routers (FR-4.2b)', () => {
    const list = [
      { id: 'z/pricey', price: 10 },
      { id: 'y/cheap:batch', price: 0.1 },
      { id: 'openrouter/auto', price: -2 },
      { id: 'x/cheap', price: 0.5 },
    ];
    expect(pickDefaultModel('openrouter', 'text', list)).toBe('x/cheap');
  });
  it('OpenAI falls back to the first (newest) model; empty list gives ""', () => {
    expect(pickDefaultModel('openai', 'image', [{ id: 'dall-e-3' }, { id: 'dall-e-2' }])).toBe('dall-e-3');
    expect(pickDefaultModel('openai', 'image', [])).toBe('');
  });
});

describe('providers in use (FR-3.1, FR-5)', () => {
  it('images follow the primary provider unless overridden', () => {
    expect(imageProviderOf('openai', '')).toBe('openai');
    expect(imageProviderOf('openai', 'openrouter')).toBe('openrouter');
    expect(imageProviderOf('openai', 'openai')).toBe('openai');
    expect(isProviderInUse('openrouter', 'openai', '')).toBe(false);
    expect(isProviderInUse('openrouter', 'openai', 'openrouter')).toBe(true);
    expect(isProviderInUse('openai', '', '')).toBe(false);
  });
});

describe('migrateLegacySettings (FR-8)', () => {
  const models = JSON.stringify([
    { id: 'gpt-4o-mini', provider: 'openai' },
    { id: 'openai/gpt-6-luna', provider: 'openrouter' },
  ]);
  const images = JSON.stringify([
    { id: 'gpt-image-1', provider: 'openai' },
    { id: 'google/x-image', provider: 'openrouter' },
  ]);

  it('OpenRouter-only user keeps a working setup (AC-7, NFR-4)', () => {
    const m = migrateLegacySettings({
      openrouterApiKey: 'sk-or-1', isValidatedOpenrouter: 'true',
      selectedLanguageModel: 'openai/gpt-6-luna', selectedImageModel: 'google/x-image',
      availableModels: models, availableImageModels: images,
    });
    expect(m.primary).toBe('openrouter');
    expect(m.imageOverride).toBe('');
    expect(m.selectedText).toBe('openai/gpt-6-luna');
    expect(m.selectedImage).toBe('google/x-image');
    expect(Object.keys(m.catalog)).toEqual(['openrouter']);
    expect(m.catalog.openrouter.text.map((x) => x.id)).toEqual(['openai/gpt-6-luna']);
  });

  it('primary comes from the text model; an image model of the other provider becomes an override only with a valid key (FR-8.2)', () => {
    const base = {
      openaiApiKey: 'sk-1', isValidatedOpenai: 'true',
      selectedLanguageModel: 'gpt-4o-mini', selectedImageModel: 'google/x-image',
      availableModels: models, availableImageModels: images,
    };
    const withKey = migrateLegacySettings({ ...base, openrouterApiKey: 'sk-or', isValidatedOpenrouter: 'true' });
    expect(withKey.primary).toBe('openai');
    expect(withKey.imageOverride).toBe('openrouter');
    expect(withKey.selectedImage).toBe('google/x-image');
    expect(Object.keys(withKey.catalog).sort()).toEqual(['openai', 'openrouter']);

    const withoutKey = migrateLegacySettings(base);
    expect(withoutKey.imageOverride).toBe('');
    expect(withoutKey.selectedImage).toBe('');
    expect(Object.keys(withoutKey.catalog)).toEqual(['openai']);
  });

  it('no model and no valid key leaves the provider unset (FR-8.1)', () => {
    const m = migrateLegacySettings({ openaiApiKey: 'sk-1', isValidatedOpenai: 'false' });
    expect(m).toEqual({ primary: '', imageOverride: '', catalog: {}, selectedText: '', selectedImage: '' });
  });

  it('with no model but two valid keys, OpenAI is chosen first', () => {
    const m = migrateLegacySettings({ openaiApiKey: 'a', isValidatedOpenai: 'true', openrouterApiKey: 'b', isValidatedOpenrouter: 'true' });
    expect(m.primary).toBe('openai');
  });
});
