// SRS-12 FR-2: the selection in Penpot, as the panel knows it. Fed by SELECTION_CHANGE events and
// GET_SELECTION snapshots. Not saved: a reload starts empty and asks for a snapshot (FR-2.3).
import { atom } from 'nanostores';
import { ClientQueryType, PluginMessageType } from '@/types/types';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { isStandaloneMode } from '@/utils/standaloneUtils';
import { isFromPluginHost } from '@/utils/messageSource';

export const EMPTY_SELECTION = Object.freeze({ seq: -1, pageId: null, pageName: '', total: 0, shapes: [] });

export const $canvasSelection = atom(EMPTY_SELECTION);
// FR-3.5: "Leave out" pressed; the next message goes without the selection.
export const $selectionLeftOut = atom(false);

const sameSelection = (a, b) =>
  a.pageId === b.pageId
  && a.total === b.total
  && a.shapes.length === b.shapes.length
  && a.shapes.every((s, i) => s.id === b.shapes[i].id && s.name === b.shapes[i].name);

function normalize(payload) {
  const shapes = Array.isArray(payload?.shapes)
    ? payload.shapes
      .filter((s) => s && typeof s.id === 'string')
      .map((s) => ({
        id: s.id,
        name: String(s.name ?? ''),
        type: String(s.type ?? 'shape'),
        ...(Number.isInteger(s.layers) && s.layers > 0 && { layers: s.layers }), // SRS-44 FR-1.1
      }))
    : [];
  const total = Number.isInteger(payload?.total) && payload.total >= shapes.length ? payload.total : shapes.length;
  return {
    seq: payload.seq,
    pageId: payload?.pageId ?? null,
    pageName: String(payload?.pageName ?? ''),
    total,
    shapes,
  };
}

/**
 * FR-2.2: applies a selection message only if its seq is greater than the one shown (Quint guard
 * G_SEQ). A new selection brings the chip back after "Leave out" (FR-3.5, G_UNDISMISS).
 * @returns {boolean} whether it was applied
 */
export function applySelectionMessage(payload) {
  if (!payload || !Number.isInteger(payload.seq)) return false;
  const current = $canvasSelection.get();
  if (payload.seq <= current.seq) return false;
  const next = normalize(payload);
  if (!sameSelection(current, next)) $selectionLeftOut.set(false);
  $canvasSelection.set(next);
  return true;
}

/** FR-1.2: asks the plugin for the current selection. Standalone: stays empty (FR-2.4). */
export async function requestSelectionSnapshot() {
  if (isStandaloneMode) return;
  const response = await sendMessageToPlugin(ClientQueryType.GET_SELECTION, undefined);
  if (response?.success) applySelectionMessage(response.payload);
}

/** SRS-44 FR-1.1: a selected board that was empty may have layers now; nothing else of the chip can be stale. */
export function refreshSelectedBoards() {
  // a copy of a component that is a board has the number too
  if ($canvasSelection.get().shapes.some((s) => s.type === 'board' || s.type === 'component copy')) requestSelectionSnapshot();
}

/** FR-3.5: the chip's × button. */
export function leaveOutSelection() {
  if ($canvasSelection.get().total > 0) $selectionLeftOut.set(true);
}

/**
 * FR-4.1: what the chip shows now, to attach to a message (Quint guard G_SEND_SHOWN). Null when
 * the selection is empty or left out. Does not ask the plugin.
 */
export function selectionForMessage() {
  if ($selectionLeftOut.get()) return null;
  const { pageId, pageName, total, shapes } = $canvasSelection.get();
  if (!total || !shapes.length) return null;
  return { pageId, pageName, total, shapes: shapes.map((s) => ({ ...s })) };
}

/** FR-3.5: "Leave out" applies to one message only (Quint guard G_RESET_DISMISS). */
export function selectionSent() {
  $selectionLeftOut.set(false);
}

/** Tests only. */
export function resetCanvasSelection() {
  $canvasSelection.set(EMPTY_SELECTION);
  $selectionLeftOut.set(false);
}

let listening = false;
/** Called once from main.jsx: listens for selection messages and asks for a snapshot. */
export function initCanvasSelection() {
  if (listening || typeof window === 'undefined' || isStandaloneMode) return;
  listening = true;
  window.addEventListener('message', (event) => {
    if (!isFromPluginHost(event)) return;
    const { type, payload } = event.data ?? {};
    if (type === PluginMessageType.SELECTION_CHANGE) applySelectionMessage(payload);
    else if (type === PluginMessageType.FILE_CHANGE && payload?.event === 'filechange') requestSelectionSnapshot();
  });
  requestSelectionSnapshot();
}
