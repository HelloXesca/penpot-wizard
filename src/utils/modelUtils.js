import { createOpenAI } from '@ai-sdk/openai';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import {
  $selectedImageModel,
  $availableModels,
  $availableImageModels,
  $primaryProvider,
  $openaiApiKey,
  $openrouterApiKey,
  $isValidatedOpenai,
  $isValidatedOpenrouter,
  getLevelModelId,
} from '../stores/settingsStore';

// SRS-7 NFR-1: one instance per provider, key and model id, so switching levels builds nothing new
// after the first use. The key is part of the cache key, so an edited key never reuses an old one.
const textModelCache = new Map();

/**
 * Creates (or reuses) the text model instance for `modelId`.
 * @param {string} [modelId] - defaults to the model of the level in the picker (SRS-7 FR-3)
 * @returns The configured model instance
 * @throws Error if there is no model, the API key is not available or the provider is not supported
 */
export function createModelInstance(modelId = getLevelModelId()) {
  if (!modelId) {
    throw new Error('No text model: finish the AI setup in Settings');
  }
  // Text always comes from the primary provider (SRS-4 FR-4.1); the list entry says so too.
  const listed = $availableModels.get().find((model) => model.id === modelId);
  const provider = listed?.provider || $primaryProvider.get();

  switch (provider) {
    case 'openai': {
      const apiKey = $openaiApiKey.get();
      if (!apiKey || !$isValidatedOpenai.get()) {
        throw new Error('OpenAI API key not available or not validated');
      }
      const cacheKey = `openai\u0000${apiKey}\u0000${modelId}`;
      if (!textModelCache.has(cacheKey)) textModelCache.set(cacheKey, createOpenAI({ apiKey })(modelId));
      return textModelCache.get(cacheKey);
    }

    case 'openrouter': {
      const apiKey = $openrouterApiKey.get();
      if (!apiKey || !$isValidatedOpenrouter.get()) {
        throw new Error('OpenRouter API key not available or not validated');
      }
      const cacheKey = `openrouter\u0000${apiKey}\u0000${modelId}`;
      if (!textModelCache.has(cacheKey)) textModelCache.set(cacheKey, createOpenRouter({ apiKey })(modelId));
      return textModelCache.get(cacheKey);
    }

    default:
      throw new Error(`Unsupported provider: ${provider}`);
  }
}

/**
 * Creates an image model instance based on the selected image model from settingsStore
 * @returns The configured image model instance
 * @throws Error if API key is not available or provider is not supported
 */
export function createImageModelInstance() {
  const selectedImageModel = $selectedImageModel.get();
  const availableImageModels = $availableImageModels.get();
  const openaiApiKey = $openaiApiKey.get();
  const openrouterApiKey = $openrouterApiKey.get();
  const isValidatedOpenai = $isValidatedOpenai.get();
  const isValidatedOpenrouter = $isValidatedOpenrouter.get();
  
  // Find the selected image model in available image models to get the provider
  const selectedModel = availableImageModels.find(model => model.id === selectedImageModel);
  
  if (!selectedModel) {
    throw new Error(`Selected image model '${selectedImageModel}' not found in available image models`);
  }
  
  // Determine provider and create model instance
  switch (selectedModel.provider) {
    case 'openai': {
      if (!openaiApiKey || !isValidatedOpenai) {
        throw new Error('OpenAI API key not available or not validated');
      }
      const openai = createOpenAI({
        apiKey: openaiApiKey,
      });

      return openai.image(selectedImageModel);
    }
      
    case 'openrouter': {
      if (!openrouterApiKey || !isValidatedOpenrouter) {
        throw new Error('OpenRouter API key not available or not validated');
      }
      const openrouter = createOpenAI({
        apiKey: openrouterApiKey,
        baseURL: 'https://openrouter.ai/api/v1',
      });

      return openrouter.image(selectedImageModel);
    }
      
    default:
      throw new Error(`Unsupported provider: ${selectedModel.provider}`);
  }
}

