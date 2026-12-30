// Dev-only: seeds the provider keys and the model choice into the persistent settings for automated
// browser runs. Only imported from main.jsx when import.meta.env.MODE === 'e2e', and seeds only when the
// UI is served from this computer. Never log or throw a key or a provider's error.
//
// Variables (.env.e2e.local): VITE_E2E_OPENAI_KEY, VITE_E2E_OPENROUTER_KEY, VITE_E2E_PROVIDER
// (openai | openrouter), VITE_E2E_MODEL, VITE_E2E_OPENAI_MODEL, VITE_E2E_OPENROUTER_MODEL,
// VITE_E2E_DECISION_MODEL (luna | jev, Jev needs OpenRouter). The judge (Opinion rules) is turned off.
import {
  $primaryProvider,
  $imageProviderOverride,
  $openaiApiKey,
  $openrouterApiKey,
  $levelModels,
  $isValidatedOpenai,
  $isValidatedOpenrouter,
  $decisionModel,
  $guardrailsV2,
  setDecisionModel,
  checkApiKeys,
} from '@/stores/settingsStore';
import { withTypeOn } from '@/utils/guardrailSettings';

// Model ids are stored exactly as OpenAI returns them (see buildOpenaiModels).
const DEFAULT_E2E_MODEL = 'gpt-4o-mini';
export const NO_SEED_KEY = 'e2e-no-seed';
const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

const clean = (value) => (value || '').trim();

export function seedE2ESettings() {
  // Fail closed: a build that is served from anywhere else must not use the inlined keys.
  if (!LOCAL_HOSTS.includes(globalThis.location?.hostname)) return false;
  // A check of what is kept over a reload sets this, so that the seed does not write over it.
  if (globalThis.localStorage?.getItem(NO_SEED_KEY) === '1') return false;

  const keys = {
    openai: clean(import.meta.env.VITE_E2E_OPENAI_KEY),
    openrouter: clean(import.meta.env.VITE_E2E_OPENROUTER_KEY),
  };
  const provider = clean(import.meta.env.VITE_E2E_PROVIDER) || (keys.openai ? 'openai' : 'openrouter');
  if (!Object.hasOwn(keys, provider) || !keys[provider]) return false;

  const own = {
    openai: clean(import.meta.env.VITE_E2E_OPENAI_MODEL) || DEFAULT_E2E_MODEL,
    openrouter: clean(import.meta.env.VITE_E2E_OPENROUTER_MODEL),
  };
  const model = clean(import.meta.env.VITE_E2E_MODEL) || own[provider];
  const decisionModel = clean(import.meta.env.VITE_E2E_DECISION_MODEL);

  if (keys.openai) $openaiApiKey.set(keys.openai);
  if (keys.openrouter) $openrouterApiKey.set(keys.openrouter);
  $isValidatedOpenai.set(false);
  $isValidatedOpenrouter.set(false);
  $imageProviderOverride.set('');
  $primaryProvider.set(provider);
  // SRS-7: every level uses the E2E model, so runs do not depend on the picker. Without a model,
  // OpenRouter keeps each level's default (FR-3).
  $levelModels.set(model ? { ultra: model, high: model, medium: model, low: model } : {});
  // After the provider: the store takes Jev only with OpenRouter.
  $decisionModel.set('luna');
  if (decisionModel) setDecisionModel(decisionModel);
  // The judge is on by default and costs money, so automated runs start without it.
  $guardrailsV2.set(withTypeOn($guardrailsV2.get(), 'opinion', false));

  // Validates the key in use and fills the model catalogue so $isConnected becomes true.
  // A level whose model is not listed falls back to its default (SRS-7 FR-3.3).
  checkApiKeys().catch(() => {});

  console.log('E2E seed applied');
  return true;
}
