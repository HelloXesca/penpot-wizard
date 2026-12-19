// SRS-10 FR-7.2, FR-7.3, FR-7.5: edit and remove interactions by index, edit flows by name,
// open the viewer.
import { API10_QUERY_TYPES as Q } from './queryTypes';
import { fail, notApplied, ok, pp } from './common';
import { buildAction } from '../drawHandlers/interactionHandlers';
import { serializeInteractions } from '../utils';

function interactionAt(shapeId, index) {
  const shape = pp().currentPage.getShapeById(shapeId);
  if (!shape) return { error: `Shape ${shapeId} not found on the open page.` };
  const list = Array.from(shape.interactions ?? []);
  if (!Number.isInteger(index) || index < 0 || index >= list.length) {
    return {
      error: list.length
        ? `Shape "${shape.name}" has ${list.length} interaction(s) (index 0 to ${list.length - 1}); there is no index ${index}.`
        : `Shape "${shape.name}" has no interactions.`,
    };
  }
  return { shape, interaction: list[index], count: list.length };
}

export function handleRemoveInteraction(payload) {
  const { shapeId, index } = payload ?? {};
  const found = interactionAt(shapeId, index);
  if (found.error) return fail(found.error);
  const { shape, interaction, count } = found;
  shape.removeInteraction(interaction);
  const after = Array.from(pp().currentPage.getShapeById(shapeId)?.interactions ?? []);
  if (after.length !== count - 1) return notApplied(`removing interaction ${index} of "${shape.name}"`);
  return ok(`Interaction ${index} removed from "${shape.name}". The other interactions are renumbered.`, {
    shapeId,
    interactions: serializeInteractions(pp().currentPage.getShapeById(shapeId)),
  });
}

export function handleModifyInteraction(payload) {
  const { shapeId, index, trigger, delay, action } = payload ?? {};
  if (trigger === undefined && delay === undefined && action === undefined) return fail('Give trigger, delay or action to change.');
  const found = interactionAt(shapeId, index);
  if (found.error) return fail(found.error);
  const { shape, interaction } = found;
  const newTrigger = trigger ?? interaction.trigger;
  if (newTrigger === 'after-delay' && delay === undefined && (interaction.delay === undefined || interaction.delay === null)) {
    return fail('The after-delay trigger needs delay (ms).');
  }
  const built = action ? buildAction({ action }) : null;
  if (trigger !== undefined) interaction.trigger = trigger;
  if (delay !== undefined) interaction.delay = delay;
  if (built) interaction.action = built;

  const now = serializeInteractions(pp().currentPage.getShapeById(shapeId))[index];
  if (!now) return notApplied(`the change to interaction ${index}`);
  if (trigger !== undefined && now.trigger !== trigger) return notApplied(`the trigger "${trigger}"`);
  if (delay !== undefined && now.delay !== delay) return notApplied(`the delay ${delay}`);
  if (action && now.action?.type !== action.type) return notApplied(`the ${action.type} action`);
  if (action?.destinationBoardId && now.action?.destinationBoardId !== action.destinationBoardId) {
    return notApplied(`the destination board ${action.destinationBoardId}`);
  }
  return ok(`Interaction ${index} of "${shape.name}" changed.`, { shapeId, interaction: now });
}

/** FR-7.3: flows have no id; they are found by name, and a name used twice is refused. */
export function handleModifyFlow(payload) {
  const { flowName, name, startingBoardId } = payload ?? {};
  if (name === undefined && startingBoardId === undefined) return fail('Give name or startingBoardId to change.');
  const page = pp().currentPage;
  const flows = Array.from(page.flows ?? []);
  const matches = flows.filter((f) => f.name === flowName);
  if (!matches.length) {
    return fail(`Flow "${flowName}" not found on page "${page.name}". Flows here: ${flows.map((f) => `"${f.name}"`).join(', ') || 'none'}.`);
  }
  if (matches.length > 1) return fail(`${matches.length} flows on page "${page.name}" are named "${flowName}". Rename them in Penpot first.`);
  if (name !== undefined && name !== flowName && flows.some((f) => f.name === name)) {
    return fail(`A flow named "${name}" already exists on page "${page.name}".`);
  }
  let board = null;
  if (startingBoardId !== undefined) {
    board = page.getShapeById(startingBoardId);
    if (!board || board.type !== 'board') return fail(`Board ${startingBoardId} not found on page "${page.name}".`);
  }
  const flow = matches[0];
  if (board) flow.startingBoard = board;
  if (name !== undefined) flow.name = name;

  const finalName = name ?? flowName;
  const after = Array.from(pp().currentPage.flows ?? []).find((f) => f.name === finalName);
  if (!after) return notApplied(`renaming flow "${flowName}" to "${finalName}"`);
  if (board && after.startingBoard?.id !== board.id) return notApplied(`starting flow "${finalName}" at board "${board.name}"`);
  return ok(`Flow "${finalName}" updated.`, { flowName: finalName, startingBoardId: after.startingBoard?.id ?? null });
}

/** FR-7.5: the API opens the viewer on the current page; it cannot pick a flow. */
export function handleOpenPrototype() {
  pp().openViewer();
  return ok('Opened the prototype viewer for the current page.', {});
}

const write = { pageWrite: true, undo: true };

export const prototypeHandlers = {
  [Q.REMOVE_INTERACTION]: { run: handleRemoveInteraction, gate: write },
  [Q.MODIFY_INTERACTION]: { run: handleModifyInteraction, gate: write },
  [Q.MODIFY_FLOW]: { run: handleModifyFlow, gate: write },
  [Q.OPEN_PROTOTYPE]: { run: handleOpenPrototype, gate: {} },
};
