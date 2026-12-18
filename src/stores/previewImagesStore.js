// Preview images shown in the chat (SRS-5 FR-6): what render-preview sent to the model.
// In memory only: conversations live in localStorage (about 5 MB), so images are not saved;
// after a reload the chat says the preview was not kept.
import { atom } from 'nanostores';

export const MAX_CHAT_PREVIEWS = 20;

/** toolCallId -> { url: data URL, name, width, height } */
export const $previewImages = atom({});

export function addPreviewImage(toolCallId, { base64, mediaType, name, width, height }) {
  if (!toolCallId || !base64) return;
  const next = { ...$previewImages.get() };
  delete next[toolCallId]; // re-adding moves it to the newest position
  next[toolCallId] = { url: `data:${mediaType || 'image/png'};base64,${base64}`, name, width, height };
  const keys = Object.keys(next);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_CHAT_PREVIEWS))) delete next[k];
  $previewImages.set(next);
}

export function clearPreviewImages() {
  $previewImages.set({});
}
