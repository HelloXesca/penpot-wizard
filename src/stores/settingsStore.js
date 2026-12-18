import { atom, computed } from 'nanostores';
import { persistentAtom } from '@nanostores/persistent';
import OpenAI from 'openai';

// Image generation models are split from the rest of the list returned by the OpenAI API
const OPENAI_IMAGE_PATTERN = /^(gpt-image|dall-e|chatgpt-image)/i;
const OPENAI_EMBEDDING_PATTERN = /embedding/i;

// Build the model lists straight from what the API returns for this key, newest first
const buildOpenaiModels = (apiModels) => {
  const sorted = [...apiModels].sort((a, b) => (b.created || 0) - (a.created || 0));
  const toModel = (m) => ({ id: m.id, name: m.id, provider: 'openai' });
  return {
    chat: sorted.filter((m) => !OPENAI_IMAGE_PATTERN.test(m.id) && !OPENAI_EMBEDDING_PATTERN.test(m.id)).map(toModel),
    image: sorted.filter((m) => OPENAI_IMAGE_PATTERN.test(m.id)).map(toModel),
    embedding: sorted.filter((m) => OPENAI_EMBEDDING_PATTERN.test(m.id)).map(toModel),
  };
};

export const $openaiApiKey = persistentAtom('openaiApiKey', '');
export const $openrouterApiKey = persistentAtom('openrouterApiKey', '');
export const $selectedLanguageModel = persistentAtom('selectedLanguageModel', '');
export const $selectedEmbeddingModel = persistentAtom('selectedEmbeddingModel', 'text-embedding-ada-002');
export const $selectedImageModel = persistentAtom('selectedImageModel', '');

export const $availableModels = persistentAtom('availableModels', [], {
  encode: JSON.stringify,
  decode: JSON.parse,
});
export const $availableImageModels = persistentAtom('availableImageModels', [], {
  encode: JSON.stringify,
  decode: JSON.parse,
});
export const $availableEmbeddingModels = persistentAtom('availableEmbeddingModels', [], {
  encode: JSON.stringify,
  decode: JSON.parse,
});
export const $isValidatedOpenai = persistentAtom('isValidatedOpenai', false, {
  encode: (value) => value.toString(),
  decode: (value) => value === 'true',
});
export const $isValidatedOpenrouter = persistentAtom('isValidatedOpenrouter', false, {
  encode: (value) => value.toString(),
  decode: (value) => value === 'true',
});
export const $lastFetchTime = persistentAtom('lastFetchTime', null, {
  encode: (value) => value?.toString() ?? '',
  decode: (value) => value ? parseInt(value, 10) : null,
});

// Runtime atoms (not persisted)
export const $isLoadingModels = atom(false);
export const $openaiError = atom(null);
export const $openrouterError = atom(null);

// Derived atoms - user is connected when they have a valid OpenAI OR OpenRouter key
// and have selected a language model that uses that key
export const $isConnected = computed(
  [
    $openaiApiKey,
    $openrouterApiKey,
    $isValidatedOpenai,
    $isValidatedOpenrouter,
    $availableModels,
    $selectedLanguageModel,
  ],
  (
    openaiApiKey,
    openrouterApiKey,
    isValidatedOpenai,
    isValidatedOpenrouter,
    availableModels,
    selectedLanguageModel
  ) => {
    const hasValidKey = (openaiApiKey?.trim() && isValidatedOpenai) || (openrouterApiKey?.trim() && isValidatedOpenrouter);
    const hasSelectedModel = selectedLanguageModel && availableModels.some((model) => model.id === selectedLanguageModel);
    return Boolean(hasValidKey && hasSelectedModel);
  }
);

// Action functions
export const setOpenaiApiKey = (key) => {
  $openaiApiKey.set(key);
  $isValidatedOpenai.set(false);
  $openaiError.set(null);
};

export const setOpenrouterApiKey = (key) => {
  $openrouterApiKey.set(key);
  $isValidatedOpenrouter.set(false);
  $openrouterError.set(null);
};

export const setSelectedLanguageModel = (model) => {
  $selectedLanguageModel.set(model);
};

export const setSelectedImageModel = (model) => {
  $selectedImageModel.set(model);
};

export const clearErrors = () => {
  $openaiError.set(null);
  $openrouterError.set(null);
};

// Async action function for fetching models
export const fetchModels = async () => {
  const openaiApiKey = $openaiApiKey.get();
  const openrouterApiKey = $openrouterApiKey.get();
  
  let models = [];
  let imageModels = [];
  let embeddingModels = [];
  let openaiValidated = false;
  let openrouterValidated = false;
  let openaiError = null;
  let openrouterError = null;
  
  $isLoadingModels.set(true);
  $openaiError.set(null);
  $openrouterError.set(null);
  
  try {
    // Validate OpenAI API key and add supported models
    if (openaiApiKey?.trim()) {
      try {
        const openaiClient = new OpenAI({ apiKey: openaiApiKey, dangerouslyAllowBrowser: true });
        
        // Test API key validity by making a simple request
        const openaiList = await openaiClient.models.list();
        const { chat, image, embedding } = buildOpenaiModels(openaiList?.data || []);
        
        models = [...models, ...chat];
        imageModels = [...imageModels, ...image];
        embeddingModels = [...embeddingModels, ...embedding];
        openaiValidated = true;
      } catch (error) {
        openaiError = `Failed to validate OpenAI API key: ${error}`;
      }
    }
    
    // Fetch OpenRouter models if API key is provided
    if (openrouterApiKey?.trim()) {
      try {
        const response = await fetch('https://openrouter.ai/api/v1/models', {
          headers: {
            'Authorization': `Bearer ${openrouterApiKey}`,
            'Content-Type': 'application/json',
          },
        });
        
        if (response.ok) {
          const data = await response.json();
          // Filter language models (text input/output with structured outputs)
          const openrouterModelList = data.data
            .filter((model) => {
              return model.supported_parameters.includes('structured_outputs')
              && model.supported_parameters.includes('tools')
              && model.architecture.input_modalities.includes('text')
            })
            .map((model) => ({
              id: model.id,
              name: model.name || model.id,
              provider: 'openrouter'
            }))
            .sort((a, b) => a.name.localeCompare(b.name));
          
          // Filter image generation models (output modality: image)
          const openrouterImageModelList = data.data
            .filter((model) => {
              return model.architecture.output_modalities?.includes('image')
            })
            .map((model) => ({
              id: model.id,
              name: model.name || model.id,
              provider: 'openrouter'
            }))
            .sort((a, b) => a.name.localeCompare(b.name));
          
          // Embedding models live on their own OpenRouter endpoint
          try {
            const embeddingsResponse = await fetch('https://openrouter.ai/api/v1/embeddings/models', {
              headers: { 'Authorization': `Bearer ${openrouterApiKey}` },
            });
            if (embeddingsResponse.ok) {
              const embeddingsData = await embeddingsResponse.json();
              const openrouterEmbeddingList = (embeddingsData.data || [])
                .map((model) => ({ id: model.id, name: model.name || model.id, provider: 'openrouter' }))
                .sort((a, b) => a.name.localeCompare(b.name));
              embeddingModels = [...embeddingModels, ...openrouterEmbeddingList];
            }
          } catch (embeddingsError) {
            console.warn('Failed to fetch OpenRouter embedding models:', embeddingsError);
          }
          
          models = [...models, ...openrouterModelList];
          imageModels = [...imageModels, ...openrouterImageModelList];
          openrouterValidated = true;
        } else {
          const errorData = await response.json().catch(() => ({}));
          const errorMessage = errorData?.error?.message || `HTTP ${response.status}: ${response.statusText}`;
          throw new Error(errorMessage);
        }
      } catch (error) {
        console.warn('Failed to fetch OpenRouter models:', error);
        openrouterError = `Failed to validate OpenRouter API key: ${error}`;
      }
    }
    
    // Only update models if we have at least one successful validation
    if (models.length > 0) {
      $availableModels.set(models);
      
      // If current selected model is not available, select the first one
      const currentModel = $selectedLanguageModel.get();
      const isCurrentModelAvailable = models.some(model => model.id === currentModel);
      if (!isCurrentModelAvailable) {
        $selectedLanguageModel.set(models[0].id);
      }
    }
    
    // Update image models if we have any
    if (imageModels.length > 0) {
      $availableImageModels.set(imageModels);
      
      // If current selected image model is not available, select the first one
      const currentImageModel = $selectedImageModel.get();
      const isCurrentImageModelAvailable = imageModels.some(model => model.id === currentImageModel);
      if (!isCurrentImageModelAvailable) {
        $selectedImageModel.set(imageModels[0].id);
      }
    }
    
    // Update embedding models if we have any
    if (embeddingModels.length > 0) {
      $availableEmbeddingModels.set(embeddingModels);
      
      const currentEmbeddingModel = $selectedEmbeddingModel.get();
      if (!embeddingModels.some(model => model.id === currentEmbeddingModel)) {
        $selectedEmbeddingModel.set(embeddingModels[0].id);
      }
    }
    
    // Update validation states and errors
    $isValidatedOpenai.set(openaiValidated);
    $isValidatedOpenrouter.set(openrouterValidated);
    $openaiError.set(openaiError);
    $openrouterError.set(openrouterError);
    
  } catch (error) {
    console.error('Error fetching models:', error);
  } finally {
    $isLoadingModels.set(false);
    $lastFetchTime.set(Date.now());
  }
};

// Check API keys action
export const checkApiKeys = async () => {
  const openaiApiKey = $openaiApiKey.get();
  const openrouterApiKey = $openrouterApiKey.get();
  
  // Only proceed if at least one API key is provided
  if (!openaiApiKey?.trim() && !openrouterApiKey?.trim()) {
    console.warn('No API keys provided');
    return;
  }
  
  // Call the fetchModels function directly
  await fetchModels();
};

