// Files from export-shapes and code from generate-code (SRS-10 FR-8, NFR-5), keyed by tool call id.
// In memory only: the bytes and the full code stay in the browser and never reach the model or
// localStorage. After a reload the chat says the files were not kept.
import { atom } from 'nanostores';

export const MAX_CHAT_EXPORTS = 20;

/** toolCallId -> { files: [{ name, size, mediaType, blob }] } */
export const $exportFiles = atom({});

/** toolCallId -> { markupType: 'html' | 'svg', markup, css, fontFaces?, baseName } */
export const $generatedCode = atom({});

function putCapped(store, key, value) {
  if (!key) return;
  const next = { ...store.get() };
  delete next[key]; // re-adding moves it to the newest position
  next[key] = value;
  const keys = Object.keys(next);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_CHAT_EXPORTS))) delete next[k];
  store.set(next);
}

/** Bytes from postMessage arrive as a Uint8Array; tests and older paths may send a plain object. */
export function toBytes(data) {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (Array.isArray(data)) return new Uint8Array(data);
  if (data && typeof data === 'object') return new Uint8Array(Object.values(data));
  return new Uint8Array(0);
}

export function addExportFiles(toolCallId, files) {
  putCapped($exportFiles, toolCallId, {
    files: (files ?? []).map((f) => ({
      name: f.name,
      size: f.size,
      mediaType: f.mediaType || 'application/octet-stream',
      blob: new Blob([toBytes(f.data)], { type: f.mediaType || 'application/octet-stream' }),
    })),
  });
}

export function addGeneratedCode(toolCallId, code) {
  putCapped($generatedCode, toolCallId, code);
}

export function clearExports() {
  $exportFiles.set({});
  $generatedCode.set({});
}

/** "512 bytes", "12 KB", "1.4 MB". */
export function formatBytes(n) {
  const size = Number(n) || 0;
  if (size < 1024) return `${size} bytes`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Starts a browser download through a blob link. Returns false when the browser refused it.
 * Penpot's plugin iframe drops downloads silently without the allow:downloads permission (S-3),
 * so the UI always shows what to do if no file appears.
 */
export function downloadBlob(blob, fileName) {
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return true;
  } catch {
    return false;
  }
}
