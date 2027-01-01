import { ingestOpenrouterModels } from '@/utils/usagePricing';
import { SWITCHES } from '@/utils/switches';
// AI settings: guided setup (SRS-4). Provider first, then key, then models.
//
// State (mirrors specs/quint/srs4_ai_setup.qnt):
//   $primaryProvider       '' | 'openai' | 'openrouter'   serves text, and images unless overridden
//   $imageProviderOverride '' | provider                   images from the other provider (FR-5)
//   keys + $isValidated*   per-provider key and "valid" flag
//   $modelCatalog          per-provider fetched lists { text, image } (absent = not fetched)
//   selections             $levelModels (SRS-7: text model override per intelligence level),
//                          $selectedImageModel (model id)
//   $intelligenceLevel     the level the next message is sent with (SRS-7 FR-1)
//
// Public atoms used elsewhere keep their names: $availableModels / $availableImageModels are now
// derived (only the serving provider's models, FR-4.1), $isConnected means "setup complete" (FR-6.1).
// SRS-7 replaced the single text model ($selectedLanguageModel) with a model per level.
import { atom, computed } from 'nanostores';
import { persistentAtom } from '@nanostores/persistent';
import OpenAI from 'openai';
import {
  PROVIDERS,
  buildOpenaiModels,
  buildOpenrouterModels,
  pickDefaultModel,
  resolveAllLevels,
  levelOverridesFromLegacy,
  isLevel,
  DEFAULT_LEVEL,
  imageProviderOf,
  isProviderInUse,
  migrateLegacySettings,
  decodeLevelEnabled,
  LEVEL_ENABLED_DEFAULT,
  startLevelOf,
  withLevelEnabled,
  pickerAfterLevelChange,
  decisionModelFor,
  imagesEnabledFromLegacy,
} from './aiSetupLogic';
import { GUARDRAILS_V2_KEY, emptyGuardrailsV2, decodeGuardrailsV2, migrateGuardrails, unlockShow, newRulesFollow, newHintFollows, hintShowOnce } from '@/utils/guardrailSettings';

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

export const $selectedImageModel = persistentAtom('selectedImageModel', '');

/** SRS-7 FR-2.3: { [level]: modelId } chosen in Settings. A missing level uses its default. */
export const $levelModels = persistentAtom('levelModels', {}, {
  encode: JSON.stringify,
  decode: (raw) => {
    try {
      const v = JSON.parse(raw);
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch {
      return {};
    }
  },
});

// --- Runtime state ----------------------------------------------------------------------
/** SRS-7 FR-1.3: the level of the next message. Starts at the start level (SRS-20 FR-8.3) and returns to it after each turn. */
export const $intelligenceLevel = atom(DEFAULT_LEVEL);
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

/** SRS-7 FR-3: the model each level uses now, { ultra, high, medium, low } ('' with no list). */
export const $levelModelIds = computed(
  [$primaryProvider, $availableModels, $levelModels],
  (primary, models, overrides) => resolveAllLevels(primary, models, overrides)
);

/**
 * SRS-4 FR-6.1 as changed by SRS-7 FR-5.1: setup is complete when the primary key is valid and its
 * text list is not empty (every level then resolves to a model of that list).
 */
export const $isConnected = computed(
  [$primaryProvider, $isValidatedOpenai, $isValidatedOpenrouter, $availableModels],
  (primary, ov, rv, models) => {
    if (!primary) return false;
    const valid = primary === 'openai' ? ov : rv;
    return Boolean(valid && models.length > 0);
  }
);

/** The model id a level uses now ('' when setup is not complete). */
export const getLevelModelId = (level = $intelligenceLevel.get()) =>
  $levelModelIds.get()[isLevel(level) ? level : startLevelOf($levelEnabled.get())] || '';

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
  if ($primaryProvider.get() === provider) $levelModels.set({});
  if ($imageProvider.get() === provider) $selectedImageModel.set('');
}

/**
 * FR-4.2: fill an empty or out-of-list image selection with the provider's default. Text needs
 * nothing: each level resolves to its default when it has no override (SRS-7 FR-3).
 */
function applyDefaults() {
  const imageProvider = $imageProvider.get();
  const catalog = $modelCatalog.get();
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
      return { ok: false, status: error?.status, error: describeKeyError('openai', error?.status, error) };
    }
  }
  const keyCheck = await checkOpenrouterKey(key);
  if (!keyCheck.ok) return keyCheck;
  try {
    const res = await fetch('https://openrouter.ai/api/v1/models', {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!res.ok) return { ok: false, status: res.status, error: describeKeyError('openrouter', res.status) };
    const data = await res.json();
    ingestOpenrouterModels(data?.data || []); // SRS-14 FR-3.1: the same list fills the price cache
    return { ok: true, models: buildOpenrouterModels(data?.data || []) };
  } catch (error) {
    return { ok: false, error: describeKeyError('openrouter', undefined, error) };
  }
}

/** The OpenRouter key request alone (the model list is public, so the key is checked first). */
async function checkOpenrouterKey(key) {
  try {
    const keyRes = await fetch('https://openrouter.ai/api/v1/key', {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!keyRes.ok) return { ok: false, status: keyRes.status, error: describeKeyError('openrouter', keyRes.status) };
    return { ok: true };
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
  $levelModels.set({});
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
  if (!PROVIDERS.includes(provider)) return false;
  if (!inUse(provider)) return false;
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

/**
 * Why did a chat request fail with no readable answer? OpenAI's /v1/responses sends its errors
 * (bad key, no credit, unknown model) without CORS headers, so the browser only says "Failed to
 * fetch". The model list does send CORS headers, so ask it instead.
 * Returns { type, message } for a cause it can name, or null (then it really is the network).
 * A key the provider rejects is marked invalid, as a failed key check does (FR-7.1).
 */
export async function diagnoseTextModelFailure(modelId) {
  const provider = $primaryProvider.get();
  const key = keyAtom[provider]?.get()?.trim();
  if (!provider || !key) return null;
  const result = await fetchProviderModels(provider, key);
  if (!result.ok) {
    if (result.status === 401 || result.status === 403) {
      if (keyAtom[provider].get()?.trim() === key) {
        validAtom[provider].set(false);
        errorAtom[provider].set(result.error);
        dropCatalog(provider);
        clearSelectionsOf(provider);
      }
      return { type: 'AuthError', message: `${result.error} Add a working key in Settings > Models.` };
    }
    if (result.status === 402 || result.status === 429) return { type: 'QuotaExceeded', message: result.error };
    if (result.status >= 500) return { type: 'ProviderUnavailable', message: result.error };
    return null;
  }
  if (modelId && !(result.models.text || []).some((m) => m.id === modelId)) {
    return {
      type: 'ModelUnavailable',
      message: `The model ${modelId} is not available with this key. Choose another model for this level in Settings > Models.`,
    };
  }
  return null;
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

/**
 * SRS-7 FR-2.2, FR-2.3: choose the model of a level. '' goes back to the default; any other id must
 * be in the primary provider's text list.
 */
export function setLevelModel(level, id) {
  if (!isLevel(level)) return;
  const current = $levelModels.get();
  if (id === '') {
    if (!(level in current)) return;
    const next = { ...current };
    delete next[level];
    $levelModels.set(next);
    return;
  }
  if ($availableModels.get().some((m) => m.id === id)) $levelModels.set({ ...current, [level]: id });
}

/** SRS-7 FR-1: the level of the next message. Unknown values are ignored. */
export function setIntelligenceLevel(level) {
  if (!isLevel(level) || !$levelEnabled.get()[level]) return; // SRS-20 FR-8.4
  $intelligenceLevel.set(level);
  levelChosen = true;
}

/** SRS-7 FR-1.3 as changed by SRS-20 FR-8.3: back to the start level once a turn ends. */
export function resetIntelligenceLevel() {
  levelTurnRunning = false;
  levelChosen = false;
  $intelligenceLevel.set(startLevelOf($levelEnabled.get()));
}

/** FR-4.1: only a model of the image provider. '' clears the choice; off is `$imagesEnabled` (SRS-20 FR-9.1). */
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
    $levelModels.set(levelOverridesFromLegacy(m.selectedText, m.catalog[m.primary]?.text));
    $selectedImageModel.set(m.selectedImage);
  }
  for (const k of LEGACY_KEYS) storage.removeItem(k); // FR-8.4
  storage.setItem(MIGRATION_KEY, '2');
  return hadLegacy;
}

/**
 * SRS-7 FR-5.2: the single text model chosen under SRS-4 becomes the default level's override
 * when it was not the old default. Then the old key is removed. Runs when the key exists.
 */
export function migrateTextModelToLevels(storage = globalThis.localStorage) {
  if (!storage) return false;
  const selected = storage.getItem('selectedLanguageModel');
  if (selected == null) return false;
  const list = $modelCatalog.get()[$primaryProvider.get()]?.text || [];
  const overrides = levelOverridesFromLegacy(selected, list);
  if (Object.keys(overrides).length && !Object.keys($levelModels.get()).length) $levelModels.set(overrides);
  storage.removeItem('selectedLanguageModel');
  return true;
}

migrateSettingsOnce();
migrateTextModelToLevels();

// --- Legacy guardrails settings (SRS-15, SRS-16). Decoding only, kept for migrateGuardrailsOnce until the D-15 deletion. ---
export const GUARDRAILS_DEFAULTS = Object.freeze({
  suggest: true, // FR-23.2 master: give suggestions to the agent
  reviewAfterTurn: false, // FR-23.3 (the review round reads it)
  includeHints: false, // FR-23.3
  attachPicture: false, // legacy key, kept only so old saved settings decode (SRS-20 FR-7: the picture is always sent)
  showRow: true, // FR-10.1
  showHints: true, // FR-10.2
  judge: false, // SRS-16 FR-11.2: the design judge (only active while `suggest` is on)
  judgeInReview: true, // SRS-16 FR-11.7: also in the review round
  judgeIncludeUnsure: true, // SRS-16 FR-11.7: give "Unsure" judgements to the agent
  judgeModel: 'luna', // SRS-16 D-2a: 'jev' | 'luna'
  rules: Object.freeze({}), // overrides only: { [ruleId]: { show?: boolean, suggest?: boolean } }
});

const GUARDRAIL_BOOLEANS = ['suggest', 'reviewAfterTurn', 'includeHints', 'attachPicture', 'showRow', 'showHints', 'judge', 'judgeInReview', 'judgeIncludeUnsure'];
export const JUDGE_MODELS_SETTING = ['jev', 'luna'];

export function decodeGuardrails(raw) {
  let v;
  try {
    v = JSON.parse(raw);
  } catch {
    return { ...GUARDRAILS_DEFAULTS, rules: {} };
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ...GUARDRAILS_DEFAULTS, rules: {} };
  const out = { ...GUARDRAILS_DEFAULTS, rules: {} };
  for (const k of GUARDRAIL_BOOLEANS) if (typeof v[k] === 'boolean') out[k] = v[k];
  if (JUDGE_MODELS_SETTING.includes(v.judgeModel)) out.judgeModel = v.judgeModel;
  if (v.rules && typeof v.rules === 'object' && !Array.isArray(v.rules)) {
    for (const [id, o] of Object.entries(v.rules)) {
      if (!o || typeof o !== 'object') continue;
      const entry = {};
      if (typeof o.show === 'boolean') entry.show = o.show;
      if (typeof o.suggest === 'boolean') entry.suggest = o.suggest;
      if (Object.keys(entry).length) out.rules[id] = entry;
    }
  }
  return out;
}

// --- SRS-20 Guardrails v2 and Models switches (FR-11). P5 reads the Models atoms (P2 and P4 read the rest). ---
// Keys: guardrails.v2, decisionModel, decisionsEnabled, imagesEnabled, levelEnabled.
const boolOn = { encode: (v) => String(v), decode: (v) => v !== 'false' };

/** FR-11.1: only the deltas from the registry defaults are stored. */
export const $guardrailsV2 = persistentAtom(GUARDRAILS_V2_KEY, emptyGuardrailsV2(), { encode: JSON.stringify, decode: decodeGuardrailsV2 });
/** FR-11.6, FR-11.4: which decision model answers the Opinion rules. */
export const $decisionModel = persistentAtom('decisionModel', 'luna', { encode: (v) => String(v), decode: (v) => (v === 'jev' ? 'jev' : 'luna') });
export const $decisionsEnabled = persistentAtom('decisionsEnabled', true, boolOn);
/** SRS-34 FR-11.9: the user's switch of fast edits, on at first while they are built in (part 6.16). A stored "off" stays. */
export const $fastEditsEnabled = persistentAtom('fastEditsEnabled', SWITCHES.fastEdits, bool);
/** SRS-24 FR-9.14: "Describe what the reviewer sees". Its own key: guardrails.v2 holds rule switches only. */
export const $describeSeen = persistentAtom('guardrails.describe', true, boolOn);
export const $imagesEnabled = persistentAtom('imagesEnabled', true, boolOn);
export const $levelEnabled = persistentAtom('levelEnabled', { ...LEVEL_ENABLED_DEFAULT }, { encode: JSON.stringify, decode: decodeLevelEnabled });

const OLD_GUARDRAILS_KEY = 'guardrails';

/**
 * A change made while the module loads, which must never stop loading (storage full). The persistent atom writes
 * storage before memory, and after a failed write it tries again at each mount, so the write is tried first; when it
 * fails only the atom's value changes, for this session.
 */
function setAtLoad(store, key, value, encoded) {
  try {
    globalThis.localStorage[key] = encoded; // the same write the atom does
  } catch {
    store.value = value;
    return;
  }
  store.set(value);
}

/**
 * SRS-20 FR-11.2, run once at load while `guardrails.v2` is absent. SRS-20 D-1 / FR-2.6 ("existing users keep their
 * setting"), reading recorded for the owner:
 *  - `guardrails` stored: migrate it.
 *  - none, but the user is already set up (a stored provider or API key): migrate the old defaults (Opinion off).
 *  - neither (a fresh install): write an empty v2, so a later load is never mistaken for an existing user.
 * The old key is only read, never written or removed (FR-11.5, D-15).
 */
export function migrateGuardrailsOnce() {
  const storage = globalThis.localStorage; // the same storage the atoms use
  if (!storage) return false;
  let oldRaw;
  let setUp = false;
  try {
    if (storage.getItem(GUARDRAILS_V2_KEY) != null) return false;
    oldRaw = storage.getItem(OLD_GUARDRAILS_KEY);
    setUp = ['aiPrimaryProvider', 'openaiApiKey', 'openrouterApiKey'].some((k) => (storage.getItem(k) ?? '').trim() !== '');
  } catch { return false; }
  let v2 = emptyGuardrailsV2();
  if (oldRaw != null || setUp) {
    const m = migrateGuardrails(decodeGuardrails(oldRaw), { primaryProvider: $primaryProvider.get() });
    v2 = m.v2;
    setAtLoad($decisionModel, 'decisionModel', m.decisionModel, m.decisionModel);
  }
  try { storage.setItem(GUARDRAILS_V2_KEY, JSON.stringify(v2)); } catch { /* quota: the atom below still holds it */ }
  setAtLoad($guardrailsV2, GUARDRAILS_V2_KEY, v2, JSON.stringify(v2));
  return true;
}

migrateGuardrailsOnce();

const GUARDRAILS_REV_KEY = 'guardrails.v2.rev';

/**
 * SRS-24 FR-6.8: the one-time changes that keep rules that are off, off. Rev 1: now that Show me is live (unlockShow).
 * Rev 2: the six new Opinion rules start off for a user with every older one off (newRulesFollow). Rev 3: the Hint level
 * of `main_action` starts off, per column, where its Warning or the older Opinion Hints were off (newHintFollows). Rev 4:
 * Show me of the Hint level goes on for every Opinion rule that runs (D-20, hintShowOnce). Each runs once, marked by
 * guardrails.v2.rev, so a user who later changes a switch keeps it. The order matters: only unlockShow can make "every
 * rule is off" true, and newHintFollows reads what newRulesFollow switched off. When the mark cannot be written (quota)
 * it runs again at the next load. Returns false when there was nothing to do.
 */
export function upgradeGuardrailsOnce() {
  const storage = globalThis.localStorage;
  if (!storage) return false;
  let rev;
  try {
    rev = Number(storage.getItem(GUARDRAILS_REV_KEY)) || 0;
  } catch { return false; }
  if (rev >= 4) return false;
  const now = $guardrailsV2.get();
  let next = now;
  if (rev < 1) next = unlockShow(next);
  if (rev < 2) next = newRulesFollow(next);
  if (rev < 3) next = newHintFollows(next);
  next = hintShowOnce(next);
  if (next !== now) setAtLoad($guardrailsV2, GUARDRAILS_V2_KEY, next, JSON.stringify(next));
  // the mark only once the change is stored, so it is made again at the next load otherwise
  try {
    if (next === now || storage[GUARDRAILS_V2_KEY] === JSON.stringify(next)) storage.setItem(GUARDRAILS_REV_KEY, '4');
  } catch { /* quota: runs again at the next load */ }
  return true;
}

upgradeGuardrailsOnce();

// --- SRS-20 P5: Models switches (FR-8, FR-9, FR-11.6) -----------------------------------------
/** FR-8.3: the lowest level that is on. */
export const $startLevel = computed($levelEnabled, startLevelOf);
export const getStartLevel = () => $startLevel.get();

// Runtime only (not persisted). Mirrors `chose` and `busy` of specs/quint/srs20_guardrails_settings.qnt.
let levelChosen = false; // the user picked a level since the last turn ended
let levelTurnRunning = false;

/** FR-8.6: a turn started; until resetIntelligenceLevel() the picker is not moved by level switches. */
export function beginLevelTurn() {
  levelTurnRunning = true;
}

/** FR-8.1, FR-8.2, FR-8.3: turn a text level on or off. The last level on stays on. Returns true when it changed. */
export function setLevelEnabled(level, on) {
  const cur = $levelEnabled.get();
  const next = withLevelEnabled(cur, level, on);
  if (next === cur) return false;
  $levelEnabled.set(next);
  if (!levelTurnRunning) {
    const p = pickerAfterLevelChange({ enabled: next, picker: $intelligenceLevel.get(), chosen: levelChosen });
    levelChosen = p.chosen;
    if (p.picker !== $intelligenceLevel.get()) $intelligenceLevel.set(p.picker);
  }
  return true;
}

/** FR-9.1: the Images switch. Turning it on fills an empty selection with the provider's default. */
export function setImagesEnabled(on) {
  if (typeof on !== 'boolean') return;
  $imagesEnabled.set(on);
  if (on) applyDefaults();
}

/** FR-9.2 */
export function setDecisionsEnabled(on) {
  if (typeof on === 'boolean') $decisionsEnabled.set(on);
}

/** SRS-34 FR-11.9 */
export function setFastEditsEnabled(on) {
  if (typeof on === 'boolean') $fastEditsEnabled.set(on);
}

/** FR-9.4: 'luna' or 'jev'; Jev only with OpenRouter as the primary provider (an image override does not count). Anything else does nothing. */
export function setDecisionModel(id) {
  if (id !== 'luna' && id !== 'jev') return;
  if (decisionModelFor(id, $primaryProvider.get()) !== id) return;
  $decisionModel.set(id);
}

// FR-9.4, inv_jevOpenRouter: whoever changes the primary provider (choosePrimaryProvider, checkApiKeys, a migration),
// the decision model goes back to Luna. Also normalises a stored 'jev' with another provider at load.
const keepJevOnOpenRouter = (p) => {
  if ($decisionModel.get() !== 'luna' && p !== 'openrouter') $decisionModel.set('luna');
};
$primaryProvider.listen(keepJevOnOpenRouter);
keepJevOnOpenRouter($primaryProvider.get());

// FR-8.3: the picker starts at the start level (the atom is created above with DEFAULT_LEVEL).
$intelligenceLevel.set(startLevelOf($levelEnabled.get()));

/**
 * FR-11.6, run once: while the `imagesEnabled` key is absent. A user who had turned image generation off
 * (selection '' with image models listed) gets the switch off and the provider's default as the kept choice.
 * Everyone else gets the key written as 'true', so a later load is never taken for the old "off".
 */
export function migrateImagesEnabledOnce() {
  const storage = globalThis.localStorage;
  if (!storage) return false;
  try { if (storage.getItem('imagesEnabled') != null) return false; } catch { return false; }
  const provider = $imageProvider.get();
  const list = (provider && $modelCatalog.get()[provider]?.image) || [];
  const on = imagesEnabledFromLegacy($selectedImageModel.get(), list);
  if (!on) $selectedImageModel.set(pickDefaultModel(provider, 'image', list));
  try { storage.setItem('imagesEnabled', String(on)); } catch { /* quota: the atom still holds it */ }
  $imagesEnabled.set(on);
  return true;
}
migrateImagesEnabledOnce();
