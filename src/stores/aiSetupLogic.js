// Pure helpers for the guided AI setup (SRS-4). No atoms, no network: unit-testable.
//
// Capabilities: text and image (embeddings were removed from the setup, SRS-4 D-1).
// Providers: 'openai' | 'openrouter'.

export const PROVIDERS = ['openai', 'openrouter'];

// FR-4.2a: default image model per provider, in fallback order. Checked against the providers'
// price pages on 2026-12-18 (SRS-4 §8.2). Text models are chosen per intelligence level (SRS-7,
// defaultModelForLevel below). Update by hand when a new generation ships.
export const DEFAULT_MODELS = {
  openai: {
    image: ['gpt-image-2.6-flare', 'gpt-image-2.5-flare'],
  },
  openrouter: {
    image: ['google/gemini-3.1-flash-lite-image'],
  },
};

// --- SRS-7: intelligence levels -----------------------------------------------------------

/** Levels in display order, most capable first (FR-1.2). */
export const LEVELS = ['ultra', 'high', 'medium', 'low'];
/** FR-1.3: every message starts at Low. */
export const DEFAULT_LEVEL = 'low';
export const LEVEL_INFO = {
  ultra: { label: 'Ultra', hint: 'Hardest tasks, slowest, highest cost', tier: 'astra' },
  high: { label: 'High', hint: 'Harder tasks, slower', tier: 'sol' },
  medium: { label: 'Medium', hint: 'Most tasks', tier: 'terra' },
  low: { label: 'Low', hint: 'Quick edits, fastest, lowest cost', tier: 'luna' },
};
/** OpenAI GPT-6 text tiers, cheapest first (SRS-4 §8.2). */
export const TIERS = ['luna', 'terra', 'sol', 'astra'];

export const isLevel = (level) => LEVELS.includes(level);

/** SRS-20 FR-11.6: the levels shown in the picker; all on by default. */
export const LEVEL_ENABLED_DEFAULT = Object.freeze({ ultra: true, high: true, medium: true, low: true });

/** FR-11.6, FR-8.2: a stored value to the four booleans; a bad value, or every level off, reads as all on. */
export function decodeLevelEnabled(raw) {
  let v;
  try { v = JSON.parse(raw); } catch { return { ...LEVEL_ENABLED_DEFAULT }; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ...LEVEL_ENABLED_DEFAULT };
  const out = Object.fromEntries(LEVELS.map((l) => [l, typeof v[l] === 'boolean' ? v[l] : true]));
  return LEVELS.some((l) => out[l]) ? out : { ...LEVEL_ENABLED_DEFAULT };
}

/**
 * FR-11.6. Pure, NOT run in P1: P5 runs it once and then sets the selection to the provider's default
 * (`pickDefaultModel`). Running it now would change today's behaviour, because nothing reads `$imagesEnabled` yet.
 */
export const imagesEnabledFromLegacy = (selectedImageModel, imageList) =>
  !(selectedImageModel === '' && Array.isArray(imageList) && imageList.length > 0);

/** FR-1.2: text of one picker option, e.g. "High · Harder tasks, slower · gpt-6.3-sol". */
export const levelOptionText = (level, modelId) =>
  [LEVEL_INFO[level].label, LEVEL_INFO[level].hint, modelId].filter(Boolean).join(' · ');

// FR-3.1: gpt-<version>-<tier>, with an `openai/` prefix on OpenRouter.
const TIER_RE = /^(?:openai\/)?gpt-(\d+(?:\.\d+)?)-([a-z]+)$/;

/** [major, minor] of a tier model id, or null when the id is not a tier model of `provider`. */
function tierVersion(provider, id, tier) {
  const prefixed = id.startsWith('openai/');
  if (prefixed !== (provider === 'openrouter')) return null;
  const m = TIER_RE.exec(id);
  if (!m || m[2] !== tier) return null;
  const [major, minor = '0'] = m[1].split('.');
  return [Number(major), Number(minor)];
}

/** FR-3.1: the newest model of `tier` in the list (highest version), or ''. */
export function newestTierModel(provider, tier, list = []) {
  let best = '';
  let bestV = null;
  for (const { id } of list) {
    const v = tierVersion(provider, id, tier);
    if (v && (!bestV || v[0] > bestV[0] || (v[0] === bestV[0] && v[1] > bestV[1]))) {
      best = id;
      bestV = v;
    }
  }
  return best;
}

/** Used when the list has no tier model at all: the cheapest priced (OpenRouter), else the first. */
function fallbackTextModel(provider, list) {
  if (provider === 'openrouter') {
    const priced = list.filter((m) => Number.isFinite(m.price) && m.price >= 0 && !m.id.endsWith(':batch'));
    if (priced.length) return [...priced].sort((a, b) => a.price - b.price || a.id.localeCompare(b.id))[0].id;
  }
  return list[0]?.id || '';
}

/**
 * FR-3.1, FR-3.2: default model of a level. Its own tier; else the nearest lower tier; else the
 * nearest higher tier; else a fallback model of the list. '' only for an empty list.
 */
export function defaultModelForLevel(provider, level, list = []) {
  if (!list.length || !isLevel(level)) return '';
  const own = TIERS.indexOf(LEVEL_INFO[level].tier);
  const order = [
    ...TIERS.slice(0, own + 1).reverse(), // own tier, then lower ones, nearest first
    ...TIERS.slice(own + 1),             // then higher ones, nearest first
  ];
  for (const tier of order) {
    const id = newestTierModel(provider, tier, list);
    if (id) return id;
  }
  return fallbackTextModel(provider, list);
}

/** FR-3.3: the override when it is set and still in the list, else the default. */
export function resolveLevelModel(provider, list = [], overrides = {}, level = DEFAULT_LEVEL) {
  const o = overrides?.[level];
  if (o && list.some((m) => m.id === o)) return o;
  return defaultModelForLevel(provider, level, list);
}

/** Every level's model: { ultra, high, medium, low }. */
export function resolveAllLevels(provider, list = [], overrides = {}) {
  return Object.fromEntries(LEVELS.map((l) => [l, resolveLevelModel(provider, list, overrides, l)]));
}

/**
 * FR-5.2: the overrides that keep a text model the user chose before levels existed. A model in
 * the list that is not the old default becomes the override of the default level.
 */
export function levelOverridesFromLegacy(selectedText, list = []) {
  const OLD_DEFAULTS = ['gpt-6-luna', 'openai/gpt-6-luna'];
  if (!selectedText || OLD_DEFAULTS.includes(selectedText)) return {};
  if (!list.some((m) => m.id === selectedText)) return {};
  return { [DEFAULT_LEVEL]: selectedText };
}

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
 * FR-4.2: default image model (text models: defaultModelForLevel).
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
