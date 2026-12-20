// PYA VULN-008: a ceiling on the work one user message can start. Depth and cycles of delegation
// are bounded elsewhere (utils/delegation.js); this bounds breadth: how many sub-agent calls and
// scripts one turn may run in total, across every agent in it. The limits sit well above what a
// normal turn uses, so they only stop runaway or steered loops that would bill the user's key.
// Leaf module: no imports, so the tool modules can use it without import cycles.

export const TURN_LIMITS = {
  delegations: 40,
  scripts: 80,
  lookAts: 8, // SRS-15 FR-24.9: look-at pictures per user message (the review turn it starts included)
  judgeRuns: 2, // SRS-16 FR-5.4: judge runs per user message (the review round's run included)
};

let used = { delegations: 0, scripts: 0, lookAts: 0, judgeRuns: 0 };

/**
 * Called when a turn starts. `keepLookAts` (the name is kept) means the turn belongs to the same
 * user message (the review turn, SRS-15 A-10): look-at pictures and judge runs (SRS-16) carry over.
 */
export const resetTurnBudget = ({ keepLookAts = false } = {}) => {
  used = {
    delegations: 0,
    scripts: 0,
    lookAts: keepLookAts ? used.lookAts : 0,
    judgeRuns: keepLookAts ? used.judgeRuns : 0,
  };
};

/** Gives back one unit of `kind` (a call that failed and made no picture). */
export function refundTurnBudget(kind) {
  if (used[kind] > 0) used[kind] -= 1;
}

export const getTurnBudgetUse = () => ({ ...used });

/**
 * Takes one unit of `kind`. Returns null when allowed, or the refusal for the agent when the
 * turn's limit is reached.
 */
export function takeTurnBudget(kind) {
  const limit = TURN_LIMITS[kind];
  if (limit == null) return null;
  if (used[kind] >= limit) {
    if (kind === 'lookAts') return `look-at limit reached (${limit} pictures per user message).`;
    if (kind === 'judgeRuns') return `Limit reached: ${limit} judge runs per message.`;
    const what = kind === 'delegations' ? 'calls to other agents' : 'scripts';
    return `This turn reached its limit of ${limit} ${what}. Stop here, tell the user what is done and what is left, and let them send another message to continue.`;
  }
  used[kind] += 1;
  return null;
}
