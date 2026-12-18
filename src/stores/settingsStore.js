// AI settings: guided setup (SRS-4). Provider first, then key, then models.
//
// State (mirrors specs/quint/srs4_ai_setup.qnt):
//   $primaryProvider       '' | 'openai' | 'openrouter'   serves text, and images unless overridden
//   $imageProviderOverride '' | provider                   images from the other provider (FR-5)
//   keys + $isValidated*   per-provider key and "valid" flag
//   $modelCatalog          per-provider fetched lists { text, image } (absent = not fetched)
//   selections             $selectedLanguageModel, $selectedImageModel (model ids)
//
// Public atoms used elsewhere keep their names: $availableModels / $availableImageModels are now
// derived (only the serving provider's models, FR-4.1), $isConnected means "setup complete" (FR-6.1).
import { atom, computed } from 'nanostores';
import { persistentAtom } from '@nanostores/persistent';
import OpenAI from 'openai';
import {
  PROVIDERS,
  buildOpenaiModels,
  buildOpenrouterModels,
  pickDefaultModel,
  imageProviderOf,
  isProviderInUse,
  migrateLegacySettings,
} from './aiSetupLogic';

const json = { encode: JSON.stringify, decode: JSON.parse };
const bool = { encode: (v) => String(v), decode: (v) => v === 'true' };

// --- Persisted state --------------------------------------------------------------------
export const $openaiApiKey = persistentAtom('openaiApiKey', '');
export const $openrouterApiKey = persistentAtom('openrouterApiKey', '');
export const $isValidatedOpenai = persistentAtom('isValidatedOpenai', false, bool);
export const $isValidatedOpenrouter = persistentAtom('isValidatedOpenrouter', false, bool);

export const $primaryProvider = persistentAtom('aiPrimaryProvider', '');
export const $imageProviderOverride = persistentAtom('aiImageProviderOverride', '');
export const $modelCatalog = persistentAtom('aiModelCatalog', {}, json);

export const $selectedLanguageModel = persistentAtom('selectedLanguageModel', '');
export const $selectedImageModel = persistentAtom('selectedImageModel', '');

// --- Runtime state ----------------------------------------------------------------------
export const $keyChecking = atom({ openai: false, openrouter: false });
export const $openaiError = atom(null);
export const $openrouterError = atom(null);
export const $isLoadingModels = computed($keyChecking, (c) => c.openai || c.openrouter);

const keyAtom = { openai: $openaiApiKey, openrouter: $openrouterApiKey };
const validAtom = { openai: $isValidatedOpenai, openrouter: $isValidatedOpenrouter };
const errorAtom = { openai: $openaiError, openrouter: $openrouterError };

// --- Derived ----------------------------------------------------------------------------
export const $imageProvider = computed(
  [$primaryProvider, $imageProviderOverride],
  (primary, override) => imageProviderOf(primary, override)
);

/** FR-4.1: text models of the primary provider only. */
export const $availableModels = computed(
  [$modelCatalog, $primaryProvider],
  (catalog, primary) => (primary && catalog[primary]?.text) || []
);

/** FR-4.1: image models of the provider that serves images only. */
export const $availableImageModels = computed(
  [$modelCatalog, $imageProvider],
  (catalog, provider) => (provider && catalog[provider]?.image) || []
);

/** Per-provider key status for the UI (FR-2.2): empty | checking | valid | invalid. */
export const $keyStatus = computed(
  [$openaiApiKey, $openrouterApiKey, $isValidatedOpenai, $isValidatedOpenrouter, $keyChecking, $openaiError, $openrouterError],
  (ok, rk, ov, rv, checking, oe, re) => {
    const status = (key, valid, isChecking, error) => {
      if (isChecking) return 'checking';
      if (!key?.trim()) return 'empty';
      if (valid) return 'valid';
      return error ? 'invalid' : 'unchecked';
    };
    return {
      openai: status(ok, ov, checking.openai, oe),
      openrouter: status(rk, rv, checking.openrouter, re),
    };
  }
);

/** FR-6.1: setup is complete when the primary key is valid and a text model of that provider is selected. */
export const $isConnected = computed(
  [$primaryProvider, $isValidatedOpenai, $isValidatedOpenrouter, $availableModels, $selectedLanguageModel],
  (primary, ov, rv, models, selected) => {
    if (!primary) return false;
    const valid = primary === 'openai' ? ov : rv;
    return Boolean(valid && selected && models.some((m) => m.id === selected));
  }
);

// --- Internal helpers -------------------------------------------------------------------
const inUse = (p) => isProviderInUse(p, $primaryProvider.get(), $imageProviderOverride.get());

/** FR-3.2: drop the lists of providers that are no longer in use. */
function dropUnusedCatalogs() {
  const catalog = $modelCatalog.get();
  const next = {};
  for (const p of PROVIDERS) if (catalog[p] && inUse(p)) next[p] = catalog[p];
  if (Object.keys(next).length !== Object.keys(catalog).length) $modelCatalog.set(next);
}

function dropCatalog(provider) {
  const catalog = $modelCatalog.get();
  if (!catalog[provider]) return;
  const next = { ...catalog };
  delete next[provider];
  $modelCatalog.set(next);
}

/** Clear the selections served by `provider` (FR-2.4, FR-7.1). */
function clearSelectionsOf(provider) {
  if ($primaryProvider.get() === provider) $selectedLanguageModel.set('');
  if ($imageProvider.get() === provider) $selectedImageModel.set('');
}

/** FR-4.2: fill empty or out-of-list selections with the provider's default. */
function applyDefaults() {
  const primary = $primaryProvider.get();
  const imageProvider = $imageProvider.get();
  const catalog = $modelCatalog.get();
  if (primary && catalog[primary]) {
    const list = catalog[primary].text || [];
    if (!list.some((m) => m.id === $selectedLanguageModel.get())) {
      $selectedLanguageModel.set(pickDefaultModel(primary, 'text', list));
    }
  }
  if (imageProvider && catalog[imageProvider]) {
    const list = catalog[imageProvider].image || [];
    if (!list.some((m) => m.id === $selectedImageModel.get())) {
      $selectedImageModel.set(pickDefaultModel(imageProvider, 'image', list));
    }
  }
}

/** Short, actionable message for a failed key check (FR-2.2). */
export function describeKeyError(provider, status, error) {
  const name = provider === 'openai' ? 'OpenAI' : 'OpenRouter';
  if (status === 401 || status === 403) return `${name} rejected this key. Check that you copied the whole key.`;
  if (status === 402 || status === 429) return `${name} accepted the key but refused the request (no credit or rate limit). Check your ${name} account.`;
  if (status && status >= 500) return `${name} is having problems right now. Try again in a minute.`;
  const detail = error instanceof Error ? error.message : '';
  return `Couldn't reach ${name}. Check your connection and try again.${detail ? ` (${detail})` : ''}`;
}

async function fetchProviderModels(provider, key) {
  if (provider === 'openai') {
    try {
      const client = new OpenAI({ apiKey: key, dangerouslyAllowBrowser: true });
      const list = await client.models.list();
      return { ok: true, models: buildOpenaiModels(list?.data || []) };
    } catch (error) {
      return { ok: false, error: describeKeyError('openai', error?.status, error) };
    }
  }
  try {
    // The model list is public, so check the key itself first.
    const keyRes = await fetch('https://openrouter.ai/api/v1/key', {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!keyRes.ok) return { ok: false, error: describeKeyError('openrouter', keyRes.status) };
    const res = await fetch('https://openrouter.ai/api/v1/models', {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!res.ok) return { ok: false, error: describeKeyError('openrouter', res.status) };
    const data = await res.json();
    return { ok: true, models: buildOpenrouterModels(data?.data || []) };
  } catch (error) {
    return { ok: false, error: describeKeyError('openrouter', undefined, error) };
  }
}

// --- Actions ----------------------------------------------------------------------------

/** FR-1.1, FR-1.4: choose where the AI runs. Resets the image override and all selections; keeps keys. */
export function choosePrimaryProvider(provider) {
  if (!PROVIDERS.includes(provider) || provider === $primaryProvider.get()) return;
  $primaryProvider.set(provider);
  $imageProviderOverride.set('');
  $selectedLanguageModel.set('');
  $selectedImageModel.set('');
  dropUnusedCatalogs();
  if (validAtom[provider].get() && !$modelCatalog.get()[provider]) {
    checkProviderKey(provider);
  } else {
    applyDefaults();
  }
}

/** FR-2.4: editing a key discards what was fetched with the old one and the selections it served. */
export function setProviderKey(provider, value) {
  if (!PROVIDERS.includes(provider)) return;
  if (keyAtom[provider].get() === value) return;
  keyAtom[provider].set(value);
  validAtom[provider].set(false);
  errorAtom[provider].set(null);
  dropCatalog(provider);
  clearSelectionsOf(provider);
}

/** FR-2.1, FR-3.1: check a key and fetch its lists. Only for a provider in use. Never throws. */
export async function checkProviderKey(provider) {
  if (!PROVIDERS.includes(provider) || !inUse(provider)) return false;
  const key = keyAtom[provider].get()?.trim();
  if (!key) return false;

  $keyChecking.set({ ...$keyChecking.get(), [provider]: true });
  errorAtom[provider].set(null);
  const result = await fetchProviderModels(provider, key);
  $keyChecking.set({ ...$keyChecking.get(), [provider]: false });

  // A result for a key that was edited meanwhile, or for a provider no longer in use, is stale.
  if (keyAtom[provider].get()?.trim() !== key || !inUse(provider)) return false;

  if (!result.ok) {
    // FR-7.1: a key that stops working takes its lists and selections with it.
    validAtom[provider].set(false);
    errorAtom[provider].set(result.error);
    dropCatalog(provider);
    clearSelectionsOf(provider);
    return false;
  }
  validAtom[provider].set(true);
  $modelCatalog.set({ ...$modelCatalog.get(), [provider]: result.models });
  applyDefaults();
  return true;
}

/** FR-5: images from the other provider ('' or the primary provider = back to the primary). */
export function setImageProviderOverride(provider) {
  const primary = $primaryProvider.get();
  if (!primary) return;
  const next = provider && provider !== primary && PROVIDERS.includes(provider) ? provider : '';
  if (next === $imageProviderOverride.get()) return;
  $imageProviderOverride.set(next);
  $selectedImageModel.set('');
  dropUnusedCatalogs();
  const imageProvider = $imageProvider.get();
  if (validAtom[imageProvider].get() && !$modelCatalog.get()[imageProvider]) {
    checkProviderKey(imageProvider);
  } else {
    applyDefaults();
  }
}

/** FR-4.1: only a model of the primary provider can be the text model. */
export function setSelectedLanguageModel(id) {
  if (id === '' || $availableModels.get().some((m) => m.id === id)) $selectedLanguageModel.set(id);
}

/** FR-4.1: only a model of the image provider; '' turns image generation off (FR-6.2). */
export function setSelectedImageModel(id) {
  if (id === '' || $availableImageModels.get().some((m) => m.id === id)) $selectedImageModel.set(id);
}

/** Re-check every key in use (used by the E2E seed and on demand). */
export async function checkApiKeys() {
  if (!$primaryProvider.get()) {
    if ($openaiApiKey.get()?.trim()) $primaryProvider.set('openai');
    else if ($openrouterApiKey.get()?.trim()) $primaryProvider.set('openrouter');
    else return;
  }
  await Promise.all(PROVIDERS.filter(inUse).map((p) => checkProviderKey(p)));
}

// Kept for callers of the old API.
export const setOpenaiApiKey = (key) => setProviderKey('openai', key);
export const setOpenrouterApiKey = (key) => setProviderKey('openrouter', key);
export const fetchModels = checkApiKeys;

// --- Migration (FR-8) -------------------------------------------------------------------
const MIGRATION_KEY = 'aiSetupVersion';
const LEGACY_KEYS = ['availableModels', 'availableImageModels', 'selectedEmbeddingModel', 'availableEmbeddingModels', 'lastFetchTime'];

/** Runs once per browser. Infers the provider from the old settings and drops the old keys. */
export function migrateSettingsOnce(storage = globalThis.localStorage) {
  if (!storage || storage.getItem(MIGRATION_KEY) === '2') return false;
  const raw = {};
  for (const k of ['openaiApiKey', 'openrouterApiKey', 'isValidatedOpenai', 'isValidatedOpenrouter',
    'selectedLanguageModel', 'selectedImageModel', 'availableModels', 'availableImageModels']) {
    raw[k] = storage.getItem(k);
  }
  const hadLegacy = raw.availableModels != null || raw.openaiApiKey != null || raw.openrouterApiKey != null;
  if (hadLegacy && !$primaryProvider.get()) {
    const m = migrateLegacySettings(raw);
    $primaryProvider.set(m.primary);
    $imageProviderOverride.set(m.imageOverride);
    $modelCatalog.set(m.catalog);
    $selectedLanguageModel.set(m.selectedText);
    $selectedImageModel.set(m.selectedImage);
  }
  for (const k of LEGACY_KEYS) storage.removeItem(k); // FR-8.4
  storage.setItem(MIGRATION_KEY, '2');
  return hadLegacy;
}

migrateSettingsOnce();
