// SRS-26 FR-3: runs a fix from a button, only on the user's click (FR-3.12). Only the plugin is asked.
import { atom } from 'nanostores';
import { $beautyFile, $beautyLint, $beautyPage, checkAgain, levelHiddenKeys, sendFromPanel } from '@/stores/beautyLintStore';
import { $guardrailsV2 } from '@/stores/settingsStore';
import { $isStreaming } from '@/stores/streamingMessageStore';
import { actionId, needsPreview, textsOf, previewOf, refusalText, resultText } from '@/utils/fixActions';
import { fixNowBuilt } from '@/utils/fixNowSwitch';
import { lintRuleIds } from '@/utils/guardrailRouting';
import { effectiveIgnored } from '@/utils/reuseIgnore';
import { FIX_NOW, fixNowText } from '@/assets/reviewTexts';
import { ClientQueryType } from '@/types/types';

export const FIX_NOW_ID = 'fix-now';

/** running: the id of the action being applied, or FIX_NOW_ID; preview: { id, action, choice, parts, refusal }; result: the last text. */
export const $fix = atom({ running: null, preview: null, result: null });

const set = (patch) => $fix.set({ ...$fix.get(), ...patch });
const pageName = () => $beautyLint.get().result?.scope.pageName ?? '';

const layersListeners = new Set();
/** Called after a fix that added or removed layers; returns how to stop. */
export const onLayersChanged = (fn) => {
  layersListeners.add(fn);
  return () => layersListeners.delete(fn);
};

/** SRS-25: true while a design system move runs; set by dsMoveStore, so that neither starts beside the other. */
export const $moveRunning = atom(false);

export const clearFixResult = () => set({ result: null });
export const closePreview = () => set({ preview: null });

/** The reason the panel itself refuses with, or null (FR-3.7). */
export function refusalOf(action, {
  streaming = $isStreaming.get(), running = $fix.get().running, page = $beautyPage.get(), moving = $moveRunning.get(),
} = {}) {
  if (streaming) return 'turn';
  if (running) return 'busy';
  if (moving) return 'move';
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
  args: textsOf(action).args(asset, action),
});

async function ask(type, action, asset) {
  try {
    const res = await sendFromPanel(type, message(action, asset));
    if (res?.success) return res.payload;
    if (res?.payload?.notSent) return { reason: 'stopped' }; // SRS-37 FR-5.3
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
  repaired = null;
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
  // what the open preview read is what the click compares and applies, not what the check read
  const open = $fix.get().preview;
  const send = fromPreview && open?.id === actionId(action) ? open.parts?.send : null;
  const applied = send ? { ...action, targets: send.targets, expects: send.expects } : action;
  const asset = send ? { ...choice, value: send.value } : choice;
  // running until the list is checked again: the old button must not run twice (FR-3.7)
  set({ running: actionId(action), result: null });
  let reply;
  try {
    reply = await ask(ClientQueryType.APPLY_FIX, applied, asset);
    if (reply.why) console.warn('fix: did not match', reply.why);
    if (action.kind === 'replace-with-component' && reply.fixed?.length) layersListeners.forEach((fn) => fn());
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
  const text = reply.reason === 'stopped' ? FIX_NOW.stopped : resultText(action, reply, names(choice));
  // the text goes when a later check lists what was fixed again, as after an undo (FR-3.10)
  fixed = { ids: new Set(reply.fixed ?? []), asset: action.asset?.id ?? null, seen: $beautyLint.get().result };
  set({ result: text });
  return text;
}

/**
 * What the user ignored, a group of a library asset included, what an agent dismissed (SRS-34 FR-9.3), and the findings
 * the list hides because their level is off. By key, so a new finding of a hidden level still counts as harm.
 */
function leftAlone() {
  const { ignored, dismissed } = $beautyFile.get();
  const result = $beautyLint.get().result;
  const found = [...(result?.findings ?? []), ...(result?.cut ?? [])];
  return new Set([...Object.keys(effectiveIgnored(ignored, found, result?.scope.pageId)), ...Object.keys(dismissed), ...levelHiddenKeys()]);
}

const listed = () => {
  const result = $beautyLint.get().result;
  return [...(result?.findings ?? []), ...(result?.cut ?? [])].map((f) => f.key);
};
/** The findings the last Fix now repaired, and the check that showed it. */
let repaired = null;

/**
 * SRS-34 FR-9.1: one click fixes what code can work out, on what the list covers. One write, one undo step, checked on
 * the real page (utils/fixRun.js). It stops when a turn starts or the page or file changes (FR-9.8).
 */
export async function fixNow() {
  const why = refusalOf({ pageId: null });
  if (!fixNowBuilt() || why) return;
  const controller = new AbortController();
  const abort = () => controller.abort();
  const { fileId } = $beautyFile.get();
  const stop = [
    $isStreaming.listen((streaming) => { if (streaming) abort(); }),
    $beautyPage.listen(abort),
    $beautyFile.listen((file) => { if (file.fileId !== fileId) abort(); }),
  ];
  fixed = null;
  repaired = null;
  const before = listed();
  set({ running: FIX_NOW_ID, preview: null, result: null });
  let text;
  try {
    const { runFix: fixByCode } = await import('@/utils/fixRun');
    const scope = $beautyLint.get().result?.scope;
    text = fixNowText(await fixByCode({
      shapeIds: scope?.kind === 'selection' ? scope.shapeIds : undefined,
      rules: lintRuleIds($guardrailsV2.get()),
      skipKeys: leftAlone(),
      signal: controller.signal,
      fromPanel: true,
    }));
  } catch (error) {
    console.warn('fix now did not run', error);
    text = fixNowText({ status: 'failed' });
  }
  try {
    await checkAgain();
  } finally {
    stop.forEach((off) => off());
    const now = new Set(listed());
    repaired = { keys: new Set(before.filter((key) => !now.has(key))), seen: $beautyLint.get().result };
    set({ running: null, result: text });
  }
}

let fixed = null;
// as after an undo (SRS-26 FR-3.10): what Fix now repaired is listed again, so its line goes
$beautyLint.listen(({ result }) => {
  if (!repaired || !result || result === repaired.seen || !$fix.get().result) return;
  if (listed().some((key) => repaired.keys.has(key))) set({ result: null });
});

$beautyLint.listen(({ result }) => {
  if (!fixed || !result || result === fixed.seen || !$fix.get().result) return;
  const back = result.findings.some((f) => (f.action?.asset?.id ?? null) === fixed.asset && f.action?.targets.some((t) => fixed.ids.has(t.id)));
  if (back) set({ result: null });
});

$beautyPage.listen(() => set({ preview: null, result: null }));
