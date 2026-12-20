import { recordImageCall } from '@/utils/usageRecorder';
import { generateImage } from 'ai';
import { createImageModelInstance } from '@/utils/modelUtils';
import {
  $availableImageModels,
  $selectedImageModel,
  $openrouterApiKey,
} from '@/stores/settingsStore';

/**
 * Get the currently selected image model from settings.
 * @returns {Object|null} The selected model or null
 */
function getSelectedImageModel() {
  const selectedImageModel = $selectedImageModel.get();
  const availableImageModels = $availableImageModels.get();
  return availableImageModels.find((model) => model.id === selectedImageModel) || null;
}

/**
 * Generate an image using OpenRouter's chat completions API (modalities: image).
 * @param {string} prompt - Text description for the image
 * @param {string} apiKey - OpenRouter API key
 * @param {string} modelId - Model ID (e.g. openai/flux-1.1-pro)
 * @returns {Promise<{uint8Array: Uint8Array, mediaType: string}>}
 */
async function generateOpenRouterImage(prompt, apiKey, modelId) {
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: modelId,
      messages: [{ role: 'user', content: prompt }],
      modalities: ['image', 'text'],
      stream: false,
    }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const errorMessage =
      errorData?.error?.message || `HTTP ${response.status}: ${response.statusText}`;
    throw new Error(`OpenRouter image generation failed: ${errorMessage}`);
  }

  const data = await response.json();
  // SRS-14 FR-1.5: OpenRouter reports what the image cost.
  recordImageCall({
    modelId,
    provider: 'openrouter',
    usage: { inputTokens: data?.usage?.prompt_tokens, outputTokens: data?.usage?.completion_tokens },
    reportedCost: data?.usage?.cost,
    generationId: typeof data?.id === 'string' ? data.id : undefined,
  });
  const images = data?.choices?.[0]?.message?.images;
  const imageUrl = images?.[0]?.image_url?.url || images?.[0]?.imageUrl?.url;

  if (!imageUrl || typeof imageUrl !== 'string') {
    throw new Error('OpenRouter image response did not include image data');
  }

  if (!imageUrl.startsWith('data:')) {
    throw new Error('OpenRouter image response is not a data URL');
  }

  const [header, base64Data] = imageUrl.split(',');
  const mediaTypeMatch = header.match(/^data:(.*);base64$/);
  const mediaType = mediaTypeMatch?.[1] || 'image/png';

  const binaryString = atob(base64Data);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  return { uint8Array: bytes, mediaType };
}

// OpenAI image endpoints accept only a few fixed sizes, and newer models also reject anything
// below a minimum pixel budget (e.g. 512x512). The image fill keeps its aspect ratio and Penpot
// scales it to the shape, so we only need the shape's orientation, not its pixel size.
const SIZES_BY_MODEL = [
  { match: /dall-e-2/i, square: '1024x1024', landscape: '1024x1024', portrait: '1024x1024' },
  { match: /dall-e-3/i, square: '1024x1024', landscape: '1792x1024', portrait: '1024x1792' },
];
const DEFAULT_SIZES = { square: '1024x1024', landscape: '1536x1024', portrait: '1024x1536' }; // gpt-image-*

/**
 * Supported size closest to the requested shape: square, landscape or portrait.
 * @param {number} width
 * @param {number} height
 * @param {string} [modelId]
 * @returns {string} e.g. '1536x1024'
 */
export function pickImageSize(width, height, modelId = '') {
  const sizes = SIZES_BY_MODEL.find((m) => m.match.test(modelId)) || DEFAULT_SIZES;
  const ratio = width > 0 && height > 0 ? width / height : 1;
  if (ratio >= 1.2) return sizes.landscape;
  if (ratio <= 1 / 1.2) return sizes.portrait;
  return sizes.square;
}

/**
 * Generate an image from a text prompt using the configured image model.
 * Uses OpenRouter or OpenAI based on settings.
 *
 * @param {string} prompt - Text description for the image to generate
 * @param {Object} [options] - Optional generation options
 * @param {string} [options.size] - Size string for non-OpenRouter models (e.g. '1024x1024')
 * @returns {Promise<{uint8Array: Uint8Array, mediaType: string}>}
 */
export async function generateImageFromPrompt(prompt, options = {}) {
  const { width = 1024, height = 1024 } = options;
  const selectedModel = getSelectedImageModel();

  if (!selectedModel) {
    throw new Error('Selected image model not found. Configure an image model in settings.');
  }

  if (selectedModel.provider === 'openrouter') {
    const openrouterApiKey = $openrouterApiKey.get();
    if (!openrouterApiKey?.trim()) {
      throw new Error('OpenRouter API key not available');
    }
    return generateOpenRouterImage(prompt, openrouterApiKey, selectedModel.id);
  }

  const imageModelInstance = createImageModelInstance();
  const result = await generateImage({
    model: imageModelInstance,
    prompt,
    size: pickImageSize(width, height, selectedModel.id),
  });
  // SRS-14 FR-1.5, FR-3.7: OpenAI returns the tokens; the cost is tokens × the hardcoded price.
  recordImageCall({ modelId: selectedModel.id, provider: 'openai', usage: result.usage });

  const imagePayload = result.image;
  if (!imagePayload?.uint8Array) {
    throw new Error('Image generation did not return valid image data');
  }

  return {
    uint8Array: imagePayload.uint8Array,
    mediaType: imagePayload.mimeType || imagePayload.mediaType || 'image/png',
  };
}
