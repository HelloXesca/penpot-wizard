// render-preview: show the model a picture of a board, as a person would see it.
//
// The PNG goes to the model only (AI SDK `toModelOutput` -> image-data part). `execute` returns a
// small JSON summary, which is what the chat shows and stores; the image bytes stay in a short
// in-memory cache keyed by tool call id. Not scriptable: scripts cannot return images to the model.
import { z } from 'zod';
import { ClientQueryType } from '@/types/types';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { $availableModels, getLevelModelId } from '@/stores/settingsStore';
import { getTurnModelId } from '@/stores/streamingMessageStore';
import { addPreviewImage } from '@/stores/previewImagesStore';

const CACHE_SIZE = 8;
const EXPORT_TIMEOUT_MS = 60_000;
const imageCache = new Map(); // toolCallId -> { data: base64, mediaType }

export function toBase64(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(Object.values(bytes || {}));
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < arr.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, arr.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

function remember(id, entry) {
  imageCache.set(id, entry);
  while (imageCache.size > CACHE_SIZE) imageCache.delete(imageCache.keys().next().value);
}

/** Test hook. */
export function clearPreviewCache() {
  imageCache.clear();
}

export async function renderPreview({ shapeId, maxSize }, { toolCallId } = {}) {
  if (!chatModelReadsImages()) {
    return {
      success: false,
      message: 'The selected chat model cannot read images. Use check-layout to review the layout.',
      payload: { error: 'Chat model has no image input' },
    };
  }
  const response = await sendMessageToPlugin(
    ClientQueryType.RENDER_PREVIEW,
    { shapeId, maxSize: maxSize ?? 1024, keepNotice: true },
    { timeoutMs: EXPORT_TIMEOUT_MS },
  ).catch((err) => ({ success: false, message: err.message, payload: { error: err.message } }));

  if (!response?.success || !response.payload?.data) {
    return {
      success: false,
      message: response?.message || 'Could not render the preview',
      payload: { error: response?.payload?.error || 'No image returned', hint: 'Use check-layout to review the layout without an image.' },
    };
  }

  const { data, mediaType, ...meta } = response.payload;
  const base64 = toBase64(data);
  if (toolCallId) {
    remember(toolCallId, { data: base64, mediaType: mediaType || 'image/png' });
    addPreviewImage(toolCallId, { base64, mediaType, name: meta.name, width: meta.width, height: meta.height });
  }
  return {
    success: true,
    message: `Preview of "${meta.name}" (${meta.width}x${meta.height}px) attached for the model.`,
    payload: { ...meta, imageBytes: (base64.length * 3) / 4 - (base64.match(/=*$/)[0].length) },
  };
}

/** False only when the model list says the chat model cannot read images (unknown counts as yes). */
export function chatModelReadsImages() {
  const id = getTurnModelId() || getLevelModelId(); // SRS-7: the model of the running turn
  const model = ($availableModels.get() || []).find((m) => m.id === id);
  return model?.vision !== false;
}

/** AI SDK toModelOutput: the summary text plus the image, when it is still cached. */
export function previewToModelOutput({ toolCallId, output }) {
  const cached = imageCache.get(toolCallId);
  if (!output?.success || !cached) {
    return { type: 'json', value: output ?? { success: false, message: 'No preview' } };
  }
  if (!chatModelReadsImages()) {
    return {
      type: 'json',
      value: { success: false, message: 'The selected chat model cannot read images, so the preview was not attached. Use check-layout instead.' },
    };
  }
  return {
    type: 'content',
    value: [
      { type: 'text', text: `${output.message} Look for: hidden or covered text, wrong layer order, overflow, misalignment, poor contrast, missing images.` },
      { type: 'image-data', data: cached.data, mediaType: cached.mediaType },
    ],
  };
}

export const previewTools = [
  {
    id: 'render-preview',
    name: 'renderPreview',
    description: `
      Render a board as an image and look at it, the way a person sees it in Penpot.
      Use it after building or changing a view, together with check-layout, to catch what the
      shape data hides: covered or cut-off text, wrong layer order, overflow, poor contrast,
      misalignment, missing images. Render the view board, not single small shapes.
      Each preview costs about 1-2k input tokens: render once per review round, not after every shape.
      Needs a chat model that accepts images; if it fails, rely on check-layout.
    `,
    inputSchema: z.object({
      shapeId: z.string().min(1).describe('ID of the board to render'),
      maxSize: z.number().int().min(256).max(2048).optional().describe('Longest side in pixels (default 1024)'),
    }),
    function: renderPreview,
    toModelOutput: previewToModelOutput,
  },
];
