// Pure helpers for the guided AI setup (SRS-4). No atoms, no network: unit-testable.
//
// Capabilities: text and image (embeddings were removed from the setup, SRS-4 D-1).
// Providers: 'openai' | 'openrouter'.

export const PROVIDERS = ['openai', 'openrouter'];

// FR-4.2a: the cheapest model of the latest generation, per provider and capability, in
// fallback order. Checked against the providers' price pages on 2026-12-18 (SRS-4 §8.2).
// Update the table by hand when a new generation ships; the IDs are not discoverable at
// run time for OpenAI (its /v1/models has no prices or generations).
export const DEFAULT_MODELS = {
  openai: {
    text: ['gpt-6-luna', 'gpt-6.1-terra'],
    image: ['gpt-image-2.6-flare', 'gpt-image-2.5-flare'],
  },
  openrouter: {
    text: ['openai/gpt-6-luna', '~openai/gpt-luna-latest'],
    image: ['google/gemini-3.1-flash-lite-image'],
  },
};

// OpenAI: image models are split from the rest of the list by id.
const OPENAI_IMAGE_PATTERN = /^(gpt-image|dall-e|chatgpt-image)/i;
// Not chat models: embeddings, moderation, audio and realtime endpoints.
const OPENAI_NON_CHAT_PATTERN = /(embedding|moderation|whisper|tts|transcribe|realtime|audio)/i;

/** OpenAI /v1/models data -> { text, image }, newest first. */
export function buildOpenaiModels(apiModels = []) {
  const sorted = [...apiModels].sort((a, b) => (b.created || 0) - (a.created || 0));
  const toModel = (m) => ({ id: m.id, name: m.id, provider: 'openai' });
  return {
    text: sorted
      .filter((m) => !OPENAI_IMAGE_PATTERN.test(m.id) && !OPENAI_NON_CHAT_PATTERN.test(m.id))
      .map(toModel),
    image: sorted.filter((m) => OPENAI_IMAGE_PATTERN.test(m.id)).map(toModel),
  };
}

const perMillion = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n * 1e6 : NaN;
};

/** OpenRouter /api/v1/models data -> { text, image }, sorted by name, with a price per 1M tokens. */
export function buildOpenrouterModels(apiModels = []) {
  const toModel = (m) => ({
    id: m.id,
    name: m.name || m.id,
    provider: 'openrouter',
    price: perMillion(m.pricing?.prompt) + perMillion(m.pricing?.completion),
    // Whether the model reads images (render-preview sends one). OpenAI lists have no such field.
    vision: (m.architecture?.input_modalities || []).includes('image'),
  });
  const byName = (a, b) => a.name.localeCompare(b.name);
  return {
    text: apiModels
      .filter((m) => {
        const params = m.supported_parameters || [];
        return params.includes('structured_outputs')
          && params.includes('tools')
          && (m.architecture?.input_modalities || []).includes('text');
      })
      .map(toModel)
      .sort(byName),
    image: apiModels
      .filter((m) => (m.architecture?.output_modalities || []).includes('image'))
      .map(toModel)
      .sort(byName),
  };
}

/**
 * FR-4.2: default model for a capability.
 * 1. The first entry of DEFAULT_MODELS that is in the fetched list (FR-4.2a).
 * 2. Else, for OpenRouter, the cheapest priced model, leaving out batch variants and routers (FR-4.2b).
 * 3. Else the first model of the list (OpenAI lists are newest first).
 */
export function pickDefaultModel(provider, capability, list = []) {
  if (!list.length) return '';
  const ids = new Set(list.map((m) => m.id));
  const fromTable = (DEFAULT_MODELS[provider]?.[capability] || []).find((id) => ids.has(id));
  if (fromTable) return fromTable;
  if (provider === 'openrouter') {
    const priced = list.filter((m) => Number.isFinite(m.price) && m.price >= 0 && !m.id.endsWith(':batch'));
    if (priced.length) {
      return [...priced].sort((a, b) => a.price - b.price || a.id.localeCompare(b.id))[0].id;
    }
  }
  return list[0].id;
}

/** The provider that serves images: the override, or the primary provider. */
export function imageProviderOf(primary, imageOverride) {
  return imageOverride && imageOverride !== primary ? imageOverride : primary;
}

/** FR-3.1: a provider is in use when it serves text or images. */
export function isProviderInUse(provider, primary, imageOverride) {
  if (!primary) return false;
  return provider === primary || provider === imageProviderOf(primary, imageOverride);
}

const parseJson = (raw, fallback) => {
  if (raw == null || raw === '') return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};

/**
 * FR-8: migrate settings stored by the old page (one merged list per capability, no provider
 * choice) to the new shape. Takes and returns plain values; keys are never touched (FR-8.3).
 *
 * @param {object} raw  localStorage strings: openaiApiKey, openrouterApiKey, isValidatedOpenai,
 *                      isValidatedOpenrouter, selectedLanguageModel, selectedImageModel,
 *                      availableModels, availableImageModels
 * @returns {{ primary, imageOverride, catalog, selectedText, selectedImage }}
 */
export function migrateLegacySettings(raw = {}) {
  const valid = {
    openai: Boolean(raw.openaiApiKey?.trim()) && raw.isValidatedOpenai === 'true',
    openrouter: Boolean(raw.openrouterApiKey?.trim()) && raw.isValidatedOpenrouter === 'true',
  };
  const text = parseJson(raw.availableModels, []);
  const image = parseJson(raw.availableImageModels, []);
  const textModel = text.find((m) => m.id === raw.selectedLanguageModel);
  const imageModel = image.find((m) => m.id === raw.selectedImageModel);

  // FR-8.1: provider of the selected text model, else a validated key (OpenAI first), else unset.
  let primary = '';
  if (textModel && PROVIDERS.includes(textModel.provider)) primary = textModel.provider;
  else if (valid.openai) primary = 'openai';
  else if (valid.openrouter) primary = 'openrouter';

  // FR-8.2: an image model from the other provider stays as an override only if that key is valid.
  let imageOverride = '';
  let selectedImage = imageModel ? imageModel.id : '';
  if (imageModel && primary && imageModel.provider !== primary) {
    if (valid[imageModel.provider]) imageOverride = imageModel.provider;
    else selectedImage = '';
  }
  if (!primary) selectedImage = '';

  // Keep the lists already fetched for providers in use with a valid key, so a working setup
  // stays working with no action (NFR-4).
  const catalog = {};
  for (const p of PROVIDERS) {
    if (valid[p] && isProviderInUse(p, primary, imageOverride)) {
      catalog[p] = {
        text: text.filter((m) => m.provider === p),
        image: image.filter((m) => m.provider === p),
      };
    }
  }

  const selectedText = textModel && textModel.provider === primary ? textModel.id : '';
  return { primary, imageOverride, catalog, selectedText, selectedImage };
}
