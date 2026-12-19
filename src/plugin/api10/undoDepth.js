// Counts undo blocks opened by a script run (scriptRunner, undoSession). While one is open, a
// single tool called from the script does not open its own block (FR-1.3): the run's block
// already groups it. No imports, so script/ and dispatch can both use it.
let depth = 0;

export const enterOuterUndo = () => {
  depth += 1;
};

export const leaveOuterUndo = () => {
  depth = Math.max(0, depth - 1);
};

export const outerUndoOpen = () => depth > 0;

/** Tests only. */
export const resetOuterUndo = () => {
  depth = 0;
};
