// SRS-24 FR-10 to FR-12: every text of the AI review card and of Page check, in one place, for the views and their
// tests. None of these reaches a model (FR-12.6), except as the draft of a message the user reads and sends.

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** "1 issue, 2 warnings, 3 hints": the parts that are zero are left out. */
export const countsText = ({ issues = 0, warnings = 0, hints = 0 }) =>
  [[issues, 'issue'], [warnings, 'warning'], [hints, 'hint']].filter(([n]) => n > 0).map(([n, w]) => count(n, w)).join(', ');

/** "10:54 PM", with the date on another day than `now`. */
export function timeText(at, now = Date.now()) {
  const date = new Date(at);
  const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return date.toDateString() === new Date(now).toDateString()
    ? time
    : `${time} on ${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
}

const PROVIDERS = { openai: 'OpenAI', openrouter: 'OpenRouter' };
const failureText = (cause) => `${cause}, so there are no opinions on this screen. Your design is unchanged.`;

export const REVIEW = {
  title: (screen) => `AI review: ${screen}`,
  scope: ({ time, auto, cut }) => {
    const covers = `Covers ${cut && time ? 'the top part of ' : ''}this screen only`;
    if (!time) return `${covers}. AI opinions, so they can be wrong.`;
    const when = auto ? `. Ran after the agent changed it at ${time}` : `, as it looked at ${time}`;
    return `${covers}${when}. AI opinions, so they can be wrong.`;
  },
  changed: 'The page has changed since this review',
  maybeChanged: 'The page may have changed since this review',
  unconfirmed: 'Not confirmed by the latest review',
  carried: 'From an earlier review, not checked again',
  older: 'A newer review of this screen is further down',
  running: 'Reviewing this screen\u2026',
  stopped: 'Review stopped',
  noneAsked: 'Review stopped: no Opinion rule is on for this review.',
  partial: 'The review stopped early, so some questions have no answer',
  failed: (failure, provider) => {
    const who = PROVIDERS[provider] ?? 'The decision model';
    if (failure === 'timeout') return failureText(`${who} did not answer in time`);
    if (failure === 'limit') return failureText(`${who} refused the request because a limit of the account was reached`);
    if (failure === 'picture') return failureText('The picture of this screen could not be made');
    return failureText('The review did not finish');
  },
  empty: 'No issues or warnings on this screen.',
  emptyOpen: 'No open issues or warnings on this screen.',
  hidden: (n) => (n === 1 ? '1 finding is hidden by your Guardrails settings.' : `${n} findings are hidden by your Guardrails settings.`),
  notJudged: 'Not judged: the picture is almost empty.',
  showFindings: 'Show findings',
  hideFindings: 'Hide findings',
  showUnsure: (n) => `Show ${n} unsure ${n === 1 ? 'opinion' : 'opinions'}`,
  hideUnsure: 'Hide unsure opinions',
  showIgnored: (n) => `Show ${n} ignored`,
  hideIgnored: 'Hide ignored',
  showDismissed: (n) => `Dismissed by the agent (${n})`,
  hideDismissed: (n) => `Hide dismissed by the agent (${n})`,
  showDetails: 'Technical details',
  hideDetails: 'Hide technical details',
  confirmOnly: 'Review again to confirm these',
  reviewAgain: 'Review again',
  tryAgain: 'Try again',
  againDraft: (screen) => `Review the "${screen}" screen again.`,
  announceFinished: (screen, counts) => `AI review of ${screen} finished: ${counts || 'no issues or warnings'}.`,
  announceFailed: (screen) => `AI review of ${screen} did not finish.`,
  announceStopped: (screen) => `AI review of ${screen} stopped.`,
};

/** FR-10.10, FR-11.7: the label of the button that writes the request. */
export const askLabel = (total, listed, max) => {
  if (!listed) return '';
  if (total > max) return `Ask the agent to fix the first ${max}`;
  return listed === 1 ? 'Ask the agent to fix this one' : `Ask the agent to fix these ${listed}`;
};

const where = (selection, pageName) => (selection ? 'your selection' : pageName || 'this page');

export const PAGE = {
  name: 'Page check',
  row: ({ counts, selection, pageName }) => (selection
    ? `Page check: ${countsText(counts)} in your selection only`
    : `Page check: ${countsText(counts)} on ${where(false, pageName)}`),
  none: ({ selection, pageName }) => `Page check: no findings ${selection ? 'in' : 'on'} ${where(selection, pageName)}`,
  checking: ({ selection, pageName }) => `Page check: checking ${where(selection, pageName)}\u2026`,
  waiting: 'Page check: starts when the agent finishes',
  failed: ({ selection, pageName }) => `Page check did not finish on ${where(selection, pageName)}`,
  openList: (text) => `${text}, open the list`,
  checkAgain: 'Check again',
  tryAgain: 'Try again',
  heading: (pageName) => (pageName ? `Page check: ${pageName}` : 'Page check'),
  nothingYet: 'Nothing is measured on this page yet.',
  cutHint: 'Select a board to check the rest.',
  box: 'Not included here: AI reviews',
  boxIntro: (screens, findings) => `Each AI review covers one screen and stays in the chat. ${
    screens === 1 ? '1 screen has' : `${screens} screens have`} ${findings === 1 ? '1 open finding' : `${findings} open findings`}.`,
  boxLine: (screen, time) => `${screen}, ${time}`,
  showInChat: 'Show in chat',
  showInChatLabel: (screen) => `Show the AI review of ${screen} in the chat`,
};

const MEASURED = 'Measured by code, not AI, and updated after every change.';

/** FR-11.3: what the list covers. "Everything" is never said after a check that was cut off. */
export function scopeText({ hasResult, kind, truncated, dropped, selectionTotal }, maxSelection = 50) {
  if (!hasResult) return PAGE.nothingYet;
  const selection = kind === 'selection';
  const covers = () => {
    if (truncated === 'cap') return `Covers the first 4,000 shapes ${selection ? 'in your selection' : 'on this page'}.`;
    if (truncated) return `Covers part of ${selection ? 'your selection' : 'this page'}: the check stopped early to stay fast.`;
    if (selection && selectionTotal > maxSelection) return `Covers the first ${maxSelection} items of your selection only.`;
    if (selection) return 'Covers your selection only.';
    if (dropped > 0) return `Covers this page: ${dropped} more ${dropped === 1 ? 'finding is' : 'findings are'} not listed.`;
    return 'Covers everything on this page.';
  };
  return `${covers()} ${MEASURED}`;
}
