// SRS-12: text for a selection: the chip's label and tooltip (FR-3.1, FR-3.3, FR-4.3) and the
// block the agent receives (FR-5.1, FR-5.2).

export const NAME_MAX_CHARS = 80;
export const TOOLTIP_MAX_NAMES = 10;

/** A name as shown in the panel: one line; "Unnamed <type>" when empty. */
export function displayName(shape) {
  const name = String(shape?.name ?? '').replace(/\s+/g, ' ').trim();
  return name || `Unnamed ${shape?.type || 'object'}`;
}

/** FR-3.1: "Primary button" or "Primary button + 2 more". */
export function selectionLabel(sel) {
  if (!sel?.shapes?.length) return '';
  const first = displayName(sel.shapes[0]);
  const more = (sel.total ?? sel.shapes.length) - 1;
  return more > 0 ? `${first} + ${more} more` : first;
}

/** FR-3.3: up to 10 names, one per line, then "and n more". */
export function selectionTooltip(sel) {
  if (!sel?.shapes?.length) return '';
  const names = sel.shapes.slice(0, TOOLTIP_MAX_NAMES).map(displayName);
  const rest = (sel.total ?? sel.shapes.length) - names.length;
  return [...names, ...(rest > 0 ? [`and ${rest} more`] : [])].join('\n');
}

/**
 * FR-5.2: a name is data. One line, at most 80 characters, no angle brackets or double quotes,
 * so it cannot close the block or the quotes around it.
 */
export function safeName(value) {
  let s = String(value ?? '')
    // eslint-disable-next-line no-control-regex -- line breaks and control characters become spaces
    .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ')
    .replace(/</g, '‹')
    .replace(/>/g, '›')
    .replace(/"/g, '\u201d')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length > NAME_MAX_CHARS) s = s.slice(0, NAME_MAX_CHARS - 1) + '…';
  return s;
}

export const safeId = (id) => String(id ?? '').replace(/[^A-Za-z0-9_-]/g, '');

// SRS-44 FR-1: how full a board on the page is. "Empty" is never said: the number is from the moment of the selection.
const fill = ({ layers }) => (Number.isInteger(layers) && layers > 0 ? layers : 0);
const filled = (s) => (fill(s) ? `, ${fill(s)} ${fill(s) > 1 ? 'layers' : 'layer'} in it` : '');
export const NEW_SCREEN = 'A new screen gets its own board, not a selected one that has layers.';

/** FR-5.1: the block put before a user message's text for the agent. Empty for no selection. */
export function selectionBlock(sel) {
  if (!sel?.shapes?.length) return '';
  const lines = sel.shapes.map((s) => `- "${safeName(s.name) || 'Unnamed'}" (${safeName(s.type) || 'object'}, id ${safeId(s.id)}${filled(s)})`);
  const rest = (sel.total ?? sel.shapes.length) - sel.shapes.length;
  if (rest > 0) lines.push(`and ${rest} more (call get-selected-shapes if you need them, but the selection may have changed)`);
  return [
    `<penpot-selection page="${safeName(sel.pageName)}">`,
    'When the user sent this message, they had these objects selected in Penpot:',
    ...lines,
    ...(sel.shapes.some(fill) ? [NEW_SCREEN] : []), // SRS-44 FR-1.3
    '</penpot-selection>',
  ].join('\n');
}

/** FR-5.1: the user's text with the block before it. */
export function withSelectionBlock(text, sel) {
  const block = selectionBlock(sel);
  return block ? `${block}\n\n${text ?? ''}` : (text ?? '');
}
