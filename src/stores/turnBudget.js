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
  guardrailPictures: 4, // SRS-20 FR-7.3: guardrail pictures per user message, 1 kept for the end-of-turn message
};
export const GUARDRAIL_PICTURES_TURN = 3; // tool blocks during the turn: at most 3 of the 4 (D-8)

let used = { delegations: 0, scripts: 0, lookAts: 0, judgeRuns: 0, guardrailPictures: 0, guardrailPicturesEnd: 0 };

// SRS-20 FR-7.7: a guardrail picture of this user message ran out of time, so no other one is tried
let pictureSlow = false;
export const markPictureSlow = () => { pictureSlow = true; };
export const isPictureSlow = () => pictureSlow;

// SRS-38 FR-5: what the user said no to in this user message. It holds for every agent of the turn.
let declined = [];

/** `what` is said to the calling agent; `keys` name the objects, so no second card asks for them. */
export const noteDeclined = (what, keys = []) => { declined.push({ what, keys }); };

/** What was declined that holds one of `keys`. */
export const declinedBefore = (keys) => declined.filter((d) => d.keys.some((k) => keys.includes(k)));

/** SRS-38 FR-5.4: or the agent tells the user that Penpot declined it. `button` is the one on the card. */
export const sayWhoseNo = (button = 'Don’t allow') =>
  `It was the user who said no, with the ${button} button of the card, not Penpot. ` +
  `Tell them, in their language: "I did not do it, because you chose ${button}."`;

/**
 * Wraps the result of a call to other agents: `mark()` before the call, `say(result)` after it. The
 * words of the sub-agent do not count, so a no also holds through several levels of delegation.
 */
export function declinedWatch() {
  const from = declined.length;
  return (result) => {
    const what = [...new Set(declined.slice(from).map((d) => d.what))];
    if (!what.length) return result;
    return {
      ...result,
      declinedByUser: what,
      message: `${result.message} The user said no to this: ${what.join(' ')} It was not done. Do not pass it to another agent and do not try another way in this turn; tell the user that it was not done because they said no, not that Penpot refused.`,
    };
  };
}

/**
 * Called when a turn starts. `keepLookAts` (the name is kept) means the turn belongs to the same
 * user message (the review turn, SRS-15 A-10): look-at pictures and judge runs (SRS-16) carry over.
 */
export const resetTurnBudget = ({ keepLookAts = false } = {}) => {
  if (!keepLookAts) {
    pictureSlow = false;
    declined = []; // the review turn is still the same user message
  }
  used = {
    delegations: 0,
    scripts: 0,
    lookAts: keepLookAts ? used.lookAts : 0,
    judgeRuns: keepLookAts ? used.judgeRuns : 0,
    guardrailPictures: keepLookAts ? used.guardrailPictures : 0,
    guardrailPicturesEnd: keepLookAts ? used.guardrailPicturesEnd : 0,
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

/**
 * SRS-20 FR-7.3: takes one guardrail picture. slot 'turn' (tool blocks) is allowed while the turn
 * slots used are under 3; 'end' (the review message) while it has not had its one and the total is
 * under 4. Returns true when taken.
 */
export function takeGuardrailPicture(slot) {
  const total = used.guardrailPictures;
  if (slot === 'end') {
    if (used.guardrailPicturesEnd >= 1 || total >= TURN_LIMITS.guardrailPictures) return false;
    used.guardrailPictures += 1;
    used.guardrailPicturesEnd += 1;
    return true;
  }
  if (total - used.guardrailPicturesEnd >= GUARDRAIL_PICTURES_TURN) return false;
  used.guardrailPictures += 1;
  return true;
}

/** Gives back a picture taken with takeGuardrailPicture(slot) that was not made. */
export function refundGuardrailPicture(slot) {
  if (slot === 'end') {
    if (used.guardrailPicturesEnd <= 0) return;
    used.guardrailPicturesEnd -= 1;
  } else if (used.guardrailPictures - used.guardrailPicturesEnd <= 0) return;
  used.guardrailPictures -= 1;
}
