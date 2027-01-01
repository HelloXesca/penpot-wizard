// SRS-25 §9.4: what the plugin answers about a move while relocation is not built. vite.config.plugin.js puts this in
// place of moveHandlers and moveLockPart, so that the users' plugin.js holds none of their code.
import { ClientQueryType as T } from '../types/types';
import { fail, ok, pp } from './api10/common';

const refused = () => fail('off', { reason: 'off' });

export const moveRunning = () => false;

export const moveHandlers = {
  [T.MOVE_BEGIN]: { run: refused, gate: {} },
  [T.MOVE_BOARD]: { run: refused, gate: { pageWrite: true, undo: true } },
  [T.MOVE_UNIT]: { run: refused, gate: { undo: true } },
  [T.MOVE_MEND]: { run: refused, gate: { undo: true } },
  [T.MOVE_BACK]: { run: refused, gate: { undo: true } },
  [T.MOVE_END]: { run: () => ok('Move', { cleared: false }), gate: {} },
};

// READ_DS part `lock`: nothing of a move was ever written, so there is none to read
export const lockPart = () => ({ file: null, stale: false, old: false, session: pp().currentUser?.sessionId ?? null, fileId: pp().currentFile.id, reads: null });
