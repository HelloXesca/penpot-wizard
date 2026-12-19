// Dev-only: seeds the OpenAI key and model into the persistent settings for automated
// browser runs. Only imported from main.jsx when import.meta.env.MODE === 'e2e'.
import {
  $primaryProvider,
  $openaiApiKey,
  $levelModels,
  $isValidatedOpenai,
  checkApiKeys,
} from '@/stores/settingsStore';

// Model ids are stored exactly as OpenAI returns them (see buildOpenaiModels).
const DEFAULT_E2E_MODEL = 'gpt-4o-mini';

export function seedE2ESettings() {
  const key = (import.meta.env.VITE_E2E_OPENAI_KEY || '').trim();
  if (!key) return false;

  const model = (import.meta.env.VITE_E2E_OPENAI_MODEL || '').trim() || DEFAULT_E2E_MODEL;
  $primaryProvider.set('openai');
  $openaiApiKey.set(key);
  // SRS-7: every level uses the E2E model, so runs do not depend on the picker.
  $levelModels.set({ ultra: model, high: model, medium: model, low: model });
  $isValidatedOpenai.set(false);

  // Validates the key and fills the model catalogue so $isConnected becomes true.
  // A level whose model is not listed falls back to its default (SRS-7 FR-3.3).
  checkApiKeys().catch(() => {});

  console.log('E2E seed applied');
  return true;
}
