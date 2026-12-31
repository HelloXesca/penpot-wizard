// TURN_BEGIN and TURN_END (SRS-10 FR-2.6, FR-9.4). Sent by the UI around each turn.
import { API10_QUERY_TYPES as Q } from './queryTypes';
import { ok } from './common';
import { beginTurn, endTurn } from './turnState';

export const turnHandlers = {
  [Q.TURN_BEGIN]: {
    run: (payload) => ok('Turn started', beginTurn({ label: payload?.label, turnId: payload?.turnId, rootTurnId: payload?.rootTurnId, review: payload?.review, health: payload?.health })),
    gate: {},
  },
  [Q.TURN_END]: {
    run: (payload) => ok('Turn ended', endTurn({ turnId: payload?.turnId })),
    gate: {},
  },
};
