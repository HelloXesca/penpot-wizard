// SRS-24 FR-10 to FR-12: every text of the AI review card and of Page check, in one place, for the views and their
// tests. None of these reaches a model (FR-12.6), except as the draft of a message the user reads and sends.

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
/**
 * "1 issue, 2 warnings, 3 hints": the parts that are zero are left out. With `cut` the list stopped at
 * the lint's limit, so the last part (the lowest kind, cut first) is "N+".
 */
export const countsText = ({ issues = 0, warnings = 0, hints = 0 }, cut = false) =>
  [[issues, 'issue'], [warnings, 'warning'], [hints, 'hint']].filter(([n]) => parseInt(n, 10) > 0)
    .map(([n, w], i, parts) => {
      if (String(n).endsWith('+')) return `${n} ${w}s`; // SRS-26 FR-1.6: already a cut count
      return cut && i === parts.length - 1 ? `${n}+ ${w}s` : count(Number(n), w);
    }).join(', ');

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

/** SRS-26 FR-4.3: the line under a reply. The singular is a draft (D-4.3-3). */
export const REUSE_LINE = {
  text: (n) => (n === 1 ? 'This reply left 1 part that does not use your library.' : `This reply left ${n} parts that do not use your library.`),
  open: 'Open Page check',
  close: 'Dismiss',
};

export const PAGE = {
  name: 'Page check',
  row: ({ counts, selection, pageName, cut }) => (selection
    ? `Page check: ${countsText(counts, cut)} in your selection only`
    : `Page check: ${countsText(counts, cut)} on ${where(false, pageName)}`),
  // SRS-37 FR-9.1: the check measures what is there, never what was asked for
  none: ({ selection, pageName, health = '' }) => `Page check: no findings ${selection ? 'in' : 'on'} ${where(selection, pageName)}${health}. Missing parts are not checked.`,
  // SRS-15 FR-5.1: a page read in part is never said to have no findings
  partNone: ({ selection, pageName }) => `Page check: only part of ${where(selection, pageName)} was read`,
  partRow: ({ counts, selection, pageName, cut }) => `Page check: ${countsText(counts, cut)} in part of ${where(selection, pageName)}`,
  checking: ({ selection, pageName }) => `Page check: checking ${where(selection, pageName)}\u2026`,
  waiting: 'Page check: starts when the agent finishes',
  failed: ({ selection, pageName }) => `Page check did not finish on ${where(selection, pageName)}`,
  openList: (text) => `${text}, open the list`,
  checkAgain: 'Check again',
  tryAgain: 'Try again',
  // SRS-25 FR-4.8
  healthCount: (n) => ` \u00b7 ${n} in the design system`,
  healthHeading: 'Design system: from the agent\'s last turn',
  openReport: 'Open design system report',
  heading: (pageName) => (pageName ? `Page check: ${pageName}` : 'Page check'),
  nothingYet: 'Nothing is measured on this page yet.',
  cutHint: 'Select a board to check the rest.',
  box: 'Not included here: AI reviews',
  boxIntro: (screens, findings) => `Each AI review covers one screen and stays in the chat. ${
    screens === 1 ? '1 screen has' : `${screens} screens have`} ${findings === 1 ? '1 open finding' : `${findings} open findings`}.`,
  boxLine: (screen, time) => `${screen}, ${time}`,
  showInChat: 'Show in chat',
  showInChatLabel: (screen) => `Show the AI review of ${screen} in the chat`,
  // FR-11.4: groups
  groupTitle: (name, n) => `${name}, ${n} places`,
  // SRS-26 FR-1.6: a cut count is never said to be all
  showAll: (n) => (String(n).endsWith('+') ? `Show the ${n} places` : `Show all ${n} places`),
  showAllLabel: (name, n) => `Show ${String(n).endsWith('+') ? 'the' : 'all'} ${n} places of ${name} in Penpot`,
  listPlaces: (n) => `List the ${n} places`,
  hidePlaces: 'Hide the places',
  restoreAll: (n) => `Restore all ${n} places`,
  ignoreGroupAsk: 'Why ignore these places?',
  ignoreGroupLabel: (name, n) => `Ignore the ${n} places of ${name}`,
  // What a group says where the rule's description of Settings is not true for every finding of the group. The key is
  // the rule and the variant ('' for none).
  groupWhat: {
    'B-1|': 'Content sits slightly off the centre of its box.',
    'B-2|': 'Edges or centres that should line up are off by 2 px or less.',
    'B-5|': 'Two text sizes differ too little to read as different levels.',
    'B-6|': 'The gap between cards is not clearly larger than the gaps inside them.',
    'B-10T|': 'The main subject is not in the centre, nor near where the thirds lines cross.',
    'Q-9|': 'A text is smaller than 12 px, or a control on a mobile screen is smaller than 44 px.',
    'B-5|cpl': 'Lines of text are too long or too short to read well: 45 to 75 characters per line read best.',
    'B-5|lh': 'Line height is too tight or too loose: 1.2 to 2 reads best.',
    'B-5|spread': 'Type sizes follow no common ratio.',
    'B-9|many': 'One part of the design uses more different values than usual.',
    'B-9|grid': 'Values are off the pixel grid that the rest follows.',
    'B-9|icons': 'Icons that should match use different sizes or stroke widths.',
    'Q-1|centre': 'A wide part sits off centre in its box.',
  },
  groupRange: (label, lo, hi) => `${label}: from ${lo} to ${hi}.`,
  groupSame: (label, value) => `${label}: ${value} in every place.`,
  groupFixDiffers: 'The fix differs per place. List the places to see it.',
  // SRS-26 FR-4.2, FR-4.5
  reuseWhat: (n, hex, asset) => `${n} layers use ${hex} but are not linked to ${asset}.`,
  partsWhat: (n, asset) => `${n} parts look like the component ${asset} but are not linked to it.`,
  tokenWhat: (n, name) => `${n} values equal token ${name} but do not use it.`,
  styleWhat: (n, asset) => `${n} texts are close to ${asset} but do not use it.`,
  builtLikeWhat: (n, asset) => `${n} parts are built like ${asset}, but look different.`,
  detachedWhat: (n, asset) => `The agent detached ${n} parts from ${asset}. They no longer follow the component.`,
  ignoreOnPage: 'Ignore on this page',
  ignoreOnPageAsk: 'Why ignore these on this page? New ones will be hidden too.',
  ignoredGroupRow: (asset, n) => `${asset} on this page, ${n} ${n === 1 ? 'place' : 'places'}`,
  restoreOnPage: 'Restore on this page',
  someGone: 'Some of these places are no longer there. Showing the rest.',
  moreRows: (n) => `and ${n} more`,
};

/** FR-12.4: the note that is shown once. */
export const NOTE = {
  title: 'Two kinds of checks',
  reviewName: 'AI review',
  review: 'gives opinions on one screen. It runs when you ask, or after the agent draws, and stays in the chat.',
  pageName: 'Page check',
  page: 'measures the current page, or your selection. It updates as you work, under the message box.',
  close: 'Got it',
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

/** SRS-34 FR-9.1, FR-9.7: the button Fix now of the Page check list. Drafts for the product owner. */
export const FIX_NOW = Object.freeze({
  label: 'Fix now',
  running: 'Fixing\u2026',
  undo: 'Undo with Ctrl+Z (Cmd+Z on Mac).',
  nothing: 'Nothing here can be fixed by code.',
  notBetter: 'The fix did not make the page better, so it was undone.',
  changed: 'The page changed meanwhile. Try again.',
  yours: 'You changed the page meanwhile, so the fix was kept as it is.',
  tooLarge: 'The page is too large to fix at once.',
  layoutStale: 'Penpot is still laying out the page. Try again.',
  layoutUnavailable: 'This Penpot cannot check a fix, so nothing was changed.',
  busy: 'Something else is changing the page. Try again.',
  failed: 'The fix did not work, so nothing was changed.',
  stopped: 'Stopped. Nothing was changed.',
  unknown: 'The fix may be on the page. Look at it before you go on.',
  unchecked: 'The fix could not be checked.',
  gone: 'The fix did not help and could not be undone by the plugin.',
});

const WHY = {
  'not-better': 'notBetter', harm: 'notBetter', page: 'changed', changed: 'changed', 'too-large': 'tooLarge', time: 'tooLarge',
  'layout-stale': 'layoutStale', 'layout-unavailable': 'layoutUnavailable',
};
const findings = (n) => `${n} ${n === 1 ? 'finding' : 'findings'}`;

/** The line for a result of runFix (utils/fixRun.js). */
export function fixNowText({ status, why, unchecked, outcomeUnknown, edit }) {
  if (status === 'applied') {
    const left = edit.findingsLeft
      ? ` ${edit.findingsLeft} ${edit.findingsLeft === 1 ? 'is' : 'are'} left for you or the agent.` : '';
    return `Fixed ${findings(edit.findingsFixed)}.${left} ${unchecked ? `${FIX_NOW.unchecked} ` : ''}${FIX_NOW.undo}`;
  }
  if (status === 'kept') return why === 'user-changed' ? FIX_NOW.yours : FIX_NOW.gone;
  if (status === 'busy') return FIX_NOW.busy;
  if (status === 'stopped') return FIX_NOW.stopped;
  if (status === 'failed') return outcomeUnknown ? `${FIX_NOW.unknown} ${FIX_NOW.undo}` : FIX_NOW.failed;
  return FIX_NOW[WHY[why] ?? 'nothing'];
}
