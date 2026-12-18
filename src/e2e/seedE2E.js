// Dev-only: seeds the OpenAI key and model into the persistent settings for automated
// browser runs. Only imported from main.jsx when import.meta.env.MODE === 'e2e'.
import {
  $primaryProvider,
  $openaiApiKey,
  $selectedLanguageModel,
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
  $selectedLanguageModel.set(model);
  $isValidatedOpenai.set(false);

  // Validates the key and fills the model catalogue so $isConnected becomes true.
  // The settings store keeps the model when listed, otherwise picks the newest listed one.
  checkApiKeys().catch(() => {});

  console.log('E2E seed applied');
  return true;
}
