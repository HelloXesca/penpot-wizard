// SRS-26 FR-3: runs a fix from a button, only on the user's click (FR-3.12). Only the plugin is asked.
import { atom } from 'nanostores';
import { $beautyLint, $beautyPage, $designWatch, checkAgain, sendFromPanel } from '@/stores/beautyLintStore';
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

const names = (choice) => ({ pageName: pageName(), libraryName: choice?.libraryName, asset: choice });

const message = (action, asset) => ({
  kind: action.kind,
  pageId: action.pageId,
  targets: action.targets,
  expects: action.expects,
  asset,
  args: KIND_TEXTS[action.kind].args(asset, action),
});

async function ask(type, action, asset) {
  try {
    const res = await sendFromPanel(type, message(action, asset));
    if (res?.success) return res.payload;
    return { reason: res?.payload?.outcomeUnknown ? 'lost' : res?.payload?.reason ?? 'bad' };
  } catch {
    return { reason: 'lost' };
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
      // a preview writes nothing, so a lost answer is told as any other failed read
      refusal: reply.reason ? resultText(action, reply.reason === 'lost' ? { reason: 'bad' } : reply, names(choice)) : null,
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
    watch = null;
    set({ result: text });
    return text;
  }
  if (needsPreview(action) && !fromPreview) {
    await openPreview(action, choice);
    return null;
  }
  // running until the list is checked again: the old button must not run twice (FR-3.7)
  set({ running: actionId(action), result: null });
  // counted from before the change, as the fix's own save may arrive while the list is checked again
  const after = { saves: 0, seen: null };
  watch = after;
  let reply;
  try {
    reply = await ask(ClientQueryType.APPLY_FIX, action, choice);
    set({ preview: null });
    const stale = reply.reason === 'asset-gone' || reply.reason === 'asset-changed';
    await checkAgain({ freshLibraries: stale });
  } finally {
    set({ running: null });
  }
  // FR-3.10: a lossy fix that found the design changed shows a new preview instead
  if (!action.lossless && !reply.reason && !reply.fixed?.length && !reply.failed?.length && !reply.unknown?.length) {
    await openPreview(action, choice);
    return null;
  }
  const text = resultText(action, reply, names(choice));
  // Penpot saves the change of the fix once; a save after that is a change that undo would take back first
  after.own = reply.fixed?.length || reply.unknown?.length || reply.reason === 'lost' ? 1 : 0;
  after.seen = $beautyLint.get().result;
  set({ result: after.saves > after.own ? null : text });
  return text;
}

// FR-3.10: the text goes at the first change of the design after the fix that is not the fix itself
let watch = null;
$designWatch.listen(() => {
  if (!watch) return;
  watch.saves += 1;
  if (watch.seen && watch.saves > watch.own && $fix.get().result) set({ result: null });
});
// a check that finds something else than the one after the fix means the same, as after an undo
$beautyLint.listen(({ result }) => {
  if (watch?.seen && result && result !== watch.seen && $fix.get().result) set({ result: null });
});

$beautyPage.listen(() => set({ preview: null, result: null }));
