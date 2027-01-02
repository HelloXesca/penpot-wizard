// Review handlers: let agents check a design the way a person sees it.
//   CHECK_LAYOUT   -> layer-order / clipping / overlap issues (layoutCheck.js)
//   RENDER_PREVIEW -> PNG of a shape, exported by Penpot itself
import { analyzeLayout, clippedMarks, toLayoutNode } from './layoutCheck';
import { waitForLayout } from './layoutWait';
import { withNaturalOrder } from './beautyTree';
import { looseParts } from './looseParts';
import { turnCreated } from './api10/touched';
import { turnOff } from './offScreen';

// SRS-15 FR-1.6: how long check-layout waits for Penpot's layout.
const LAYOUT_WAIT_MS = 1000;
const LAYOUT_NOTES = {
  timeout: ' Penpot had not finished the layout, so some sizes may be old: check again.',
  // Penpot before 2.18 cannot be asked
  missing: ' In this Penpot version, whether the layout was finished is unknown.',
};

const errorResponse = (prefix, error) => {
  const msg = error instanceof Error ? error.message : String(error);
  return { success: false, message: `${prefix}: ${msg}`, payload: { error: msg } };
};

function buildTree(shape, budget) {
  if (budget.left <= 0) return null;
  budget.left -= 1;
  const node = toLayoutNode(shape);
  const children = 'children' in shape && Array.isArray(shape.children) ? shape.children : [];
  node.children = children.map((c) => buildTree(c, budget)).filter(Boolean);
  return node;
}

function resolveTarget(shapeId) {
  if (shapeId) {
    const shape = penpot.currentPage?.getShapeById(shapeId);
    if (!shape) throw new Error(`Shape with ID ${shapeId} not found`);
    return shape;
  }
  const root = penpot.currentPage?.root;
  if (!root) throw new Error('No current page');
  return root;
}

export async function handleCheckLayout(payload = {}) {
  try {
    // Text drawn just before is 1 x 1 until the layout is done.
    const layout = await waitForLayout(LAYOUT_WAIT_MS); // 'ok' | 'timeout' | 'missing'
    const target = resolveTarget(payload.shapeId);
    const tree = withNaturalOrder(penpot, () => buildTree(target, { left: 4000 }));
    const result = analyzeLayout(tree, { maxIssues: 40 });
    // SRS-41 FR-3.3: after the issues of SRS-5, which keep their 40 places
    const marks = clippedMarks(tree, new Set(result.issues.filter((i) => i.type === 'clipped').map((i) => i.shape.id)));
    result.issues.push(...marks.slice(0, 10));
    result.counts.warnings += marks.length;
    result.truncated ||= marks.length > 10;
    const { errors, warnings } = result.counts;
    // SRS-42 FR-1.6: parts of this turn that are loose over the screen, or over any when the page is checked
    const root = penpot.currentPage?.root;
    const whole = target.id === root?.id;
    const loose = payload.loose === true && (whole || (target.type === 'board' && target.parent?.id === root?.id))
      ? looseParts(penpot, turnCreated(), undefined, whole ? undefined : target.id) : [];
    result.issues.push(...loose.slice(0, 5).map(({ id, name, screens }) => ({
      type: 'loose-part',
      severity: 'warning',
      shape: { id, name },
      screens,
      fix: 'Put it into the screen it belongs to (appendChild, or parentId of a modify or clone tool; in a flex or grid board with layoutChild.absolute in the same modify call), unless meant.',
    })));
    result.counts.warnings += loose.length;
    if (loose.length > 5) {
      result.truncated = true;
      result.looseMore = loose.length - 5;
    }
    // SRS-43 FR-1.4: what the agent left hidden, and is still there; not what is a `clipped` error already
    const off = payload.off === true ? turnOff(whole ? null : target)
      .filter((o) => !result.issues.some((i) => i.type === 'clipped' && i.shape.id === o.id)) : [];
    for (const { id, name, x, y, board } of off.slice(0, 5)) {
      result.issues.push({ type: 'off-screen', severity: 'warning', shape: { id, name }, board, at: { x, y }, fix: 'Move it back into the board unless meant.' });
    }
    result.counts.warnings += off.length;
    result.truncated ||= off.length > 5;
    const summary = errors + warnings + loose.length + off.length === 0
      // SRS-37 FR-9.1: a check without findings must not sound like "all that was asked for is there"
      ? `No layout issues found in "${target.name}" (${result.checked} shapes checked). Missing parts are not checked.`
      : `${errors} error(s) and ${result.counts.warnings} warning(s) in "${target.name}". Fix the errors, then check again.`;
    return {
      success: true,
      message: `${summary}${marks.length ? ' Repair each mark-clipped unless meant.' : ''}${loose.length ? ' Repair each loose-part unless meant.' : ''}${off.length ? ' Repair each off-screen unless meant.' : ''}${LAYOUT_NOTES[layout] ?? ''}`,
      payload: {
        shapeId: target.id,
        name: target.name,
        ...result,
        ...(layout === 'timeout' && { layoutSettled: false }),
        ...(layout === 'missing' && { layoutSettled: 'unknown' }),
      },
    };
  } catch (error) {
    return errorResponse('Error checking layout', error);
  }
}

/** Export scale so the longest side is about `maxSize` px (never above 2x). */
export function previewScale(width, height, maxSize = 1024) {
  const longest = Math.max(width || 0, height || 0);
  if (!(longest > 0)) return 1;
  return Math.min(2, Math.max(0.05, maxSize / longest));
}

export async function handleRenderPreview(payload = {}) {
  try {
    const target = resolveTarget(payload.shapeId);
    if (!payload.shapeId) throw new Error('shapeId is required (a board to render)');
    const scale = previewScale(target.width, target.height, payload.maxSize);
    const data = await target.export({ type: 'png', scale });
    if (!data || !data.length) throw new Error('Penpot returned an empty image');
    return {
      success: true,
      message: `Rendered "${target.name}"`,
      payload: {
        shapeId: target.id,
        name: target.name,
        width: Math.round(target.width * scale),
        height: Math.round(target.height * scale),
        scale,
        mediaType: 'image/png',
        data,
      },
    };
  } catch (error) {
    return errorResponse('Error rendering preview', error);
  }
}
