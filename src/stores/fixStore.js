// SRS-26 FR-3: runs a fix from a button, only on the user's click (FR-3.12). Only the plugin is asked.
import { atom } from 'nanostores';
import { $beautyLint, $beautyPage, checkAgain, sendFromPanel } from '@/stores/beautyLintStore';
import { $isStreaming } from '@/stores/streamingMessageStore';
import { actionId, KIND_TEXTS, needsPreview, previewOf, refusalText, resultText } from '@/utils/fixActions';
import { ClientQueryType } from '@/types/types';

/** running: the id of the action being applied; preview: { id, action, choice, parts, refusal }; result: the last text. */
export const $fix = atom({ running: null, preview: null, result: null });

const set = (patch) => $fix.set({ ...$fix.get(), ...patch });
const pageName = () => $beautyLint.get().result?.scope.pageName ?? '';

export const clearFixResult = () => set({ result: null });
export const closePreview = () => set({ preview: null });

/** The reason the panel itself refuses with, or null (FR-3.7). */
export function refusalOf(action, { streaming = $isStreaming.get(), running = $fix.get().running, page = $beautyPage.get() } = {}) {
  if (streaming) return 'turn';
  if (running) return 'busy';
  if (action.pageId !== null && page.pageId && page.pageId !== action.pageId) return 'page';
  return null;
}

export const refusalOfText = (action, code) => refusalText(code, { pageName: pageName(), libraryName: action.asset?.libraryName });

const message = (action, asset) => ({
  kind: action.kind,
  pageId: action.pageId,
  targets: action.targets,
  expects: action.expects,
  asset,
  args: KIND_TEXTS[action.kind].args(asset),
});

async function ask(type, action, asset) {
  try {
    const res = await sendFromPanel(type, message(action, asset));
    return res?.success ? res.payload : { reason: res?.payload?.reason ?? 'bad' };
  } catch {
    return { reason: 'bad' };
  }
}

/** FR-3.4: the preview is read from Penpot each time it opens. */
export async function openPreview(action, choice = action.asset) {
  const id = actionId(action);
  set({ preview: { id, action, choice, parts: null, refusal: null }, result: null });
  const reply = await ask(ClientQueryType.CHECK_FIX, action, choice);
  if ($fix.get().preview?.id !== id) return;
  set({
    preview: {
      id, action, choice,
      parts: reply.reason ? null : previewOf(action, reply, choice),
      refusal: reply.reason ? resultText(action, reply, { pageName: pageName(), libraryName: choice.libraryName }) : null,
    },
  });
}

/**
 * One click (or the button of the preview). Then the list is checked again and says what happened (FR-4.4).
 * @returns the text that is announced, or null when a preview opened instead
 */
export async function runFix(action, { choice = action.asset, fromPreview = false } = {}) {
  const why = refusalOf(action);
  if (why) {
    const text = refusalOfText(action, why);
    set({ result: text });
    return text;
  }
  if (needsPreview(action) && !fromPreview) {
    await openPreview(action, choice);
    return null;
  }
  set({ running: actionId(action), result: null });
  const reply = await ask(ClientQueryType.APPLY_FIX, action, choice);
  set({ running: null, preview: null });
  await checkAgain();
  // FR-3.10: a lossy fix that found the design changed shows a new preview instead
  if (!action.lossless && !reply.reason && !reply.fixed?.length && !reply.failed?.length) {
    await openPreview(action, choice);
    return null;
  }
  const text = resultText(action, reply, { pageName: pageName(), libraryName: choice.libraryName });
  set({ result: text });
  return text;
}

$beautyPage.listen(() => set({ preview: null, result: null }));
