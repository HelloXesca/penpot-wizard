// SRS-24 FR-10 to FR-12: what an AI review card and the box of Page check show, from the stored record and the file's
// ignores and dismissals. Pure: no store, no clock. Mirrors specs/quint/srs24_two_places.qnt (isOpen, actions).
import { entriesOf, isFinished, latestIds, sameFile, shownStatus, changedTag } from './aiReview';
import { opinionCard, opinionCards } from './opinionList';
import { routeShow, showWanted } from './guardrailRouting';
import { highFirst } from './judgeImpact';
import { fixRequest } from './beautySuggestions';
import { REVIEW, timeText, countsText } from '../assets/reviewTexts';

const isCounted = (level) => level === 'issue' || level === 'warning';

// FR-10.3, FR-10.9: Issues, then Warnings, High impact first inside a level; every unconfirmed one last in the card
function ordered(cards) {
  const byImpact = highFirst(cards, () => '', (c) => c.impact === 'high');
  const at = (level) => byImpact.filter((c) => c.level === level);
  const all = [...at('issue'), ...at('warning')];
  return [...all.filter((c) => !c.unconfirmed), ...all.filter((c) => c.unconfirmed)];
}

function noteOf(record, state) {
  if (state === 'running') return REVIEW.running;
  if (state === 'failed') return REVIEW.failed(record.failure, record.provider);
  if (state === 'stopped') return record.reason === 'none-asked' ? REVIEW.noneAsked : REVIEW.stopped;
  return record.status === 'partial' ? REVIEW.partial : null;
}

/**
 * @param {object} record a review record (aiReview.js)
 * @param {{ latest: boolean, lastOfScreen: boolean, watch: object, file: { ignored, dismissed }, v2: object,
 *           toggle?: boolean, info?: string[], now?: number }} o
 */
export function reviewCardView(record, { latest, lastOfScreen, watch, file, v2, toggle, info = [], now = Date.now() }) {
  const status = shownStatus(record, watch);
  const state = status === 'partial' ? 'finished' : status;
  const finished = state === 'finished';
  // FR-10.6: ignores are stored per file, so a card of another file is read only
  const fileHere = sameFile(record, watch);
  const actions = { show: fileHere, ignore: fileHere && latest, restore: fileHere && latest };

  const hidden = [];
  const open = [];
  const ignored = [];
  const dismissed = [];
  for (const e of finished ? entriesOf(record) : []) {
    if (!routeShow(v2, e.rule, e.level)) { hidden.push(e); continue; }
    if (fileHere && file.ignored[e.ignoreKey]) ignored.push({ ...opinionCard(e), ignoredReason: file.ignored[e.ignoreKey].reason });
    else if (fileHere && file.dismissed[e.key]) dismissed.push({ ...opinionCard(e), dismissReason: file.dismissed[e.key].reason });
    else open.push(e);
  }
  const cards = ordered(opinionCards(open.filter((e) => isCounted(e.level))));
  const hints = opinionCards(open.filter((e) => e.level === 'hint'));
  const hiddenCount = hidden.filter((e) => isCounted(e.level)).length;

  const changed = changedTag(record, watch); // FR-10.7: every card, whatever its state
  const tag = changed === 'changed' ? REVIEW.changed : changed === 'maybe' ? REVIEW.maybeChanged : null;

  let emptyText = null;
  if (finished) {
    if (record.notJudged) emptyText = REVIEW.notJudged;
    else if (!cards.length) {
      const closed = [...ignored, ...dismissed].some((c) => isCounted(c.level));
      emptyText = hiddenCount ? REVIEW.hidden(hiddenCount) : closed ? REVIEW.emptyOpen : REVIEW.empty;
    }
  }
  // FR-9.5, FR-9.11: what was seen, on the latest card while the page is as it was and Opinion findings are shown at all
  const lines = latest && finished && changed === null && showWanted(v2, 'opinion') ? info.filter((l) => l !== emptyText) : [];

  // FR-10.5: collapsed when it ran by itself or a newer review replaced it, unless the user chose
  const canToggle = finished && cards.length + hints.length + ignored.length + dismissed.length + lines.length > 0;
  const isOpen = toggle ?? (!record.auto && latest);

  const request = latest && fileHere && finished ? fixRequest(cards, 'review') : null;
  const ask = request?.list.length ? { label: request.label, text: request.text } : null;
  const confirmOnly = latest && fileHere && !ask && cards.some((c) => c.unconfirmed);

  return {
    id: record.id,
    title: REVIEW.title(record.screenName),
    state,
    scope: REVIEW.scope({
      time: record.pictureAt != null && state !== 'running' ? timeText(record.pictureAt, now) : null,
      auto: record.auto,
      cut: record.cut,
    }),
    tag,
    note: noteOf(record, state),
    older: finished && !latest,
    open: isOpen,
    canToggle,
    countText: countsText({
      issues: cards.filter((c) => c.level === 'issue').length,
      warnings: cards.filter((c) => c.level === 'warning').length,
    }),
    emptyText,
    info: lines,
    cards, hints, ignored, dismissed, actions, ask, confirmOnly,
    reviewAgain: latest && fileHere && finished && (changed !== null || confirmOnly),
    tryAgain: state === 'failed' && lastOfScreen && fileHere,
    againText: REVIEW.againDraft(record.screenName),
  };
}

/**
 * FR-11.6: the latest reviews of the chat with open Issues or Warnings on the page on screen, one line per screen.
 * `list` = the records of the chat in chat order.
 */
export function aiBox(list, { watch, file, v2, pageId = null, now = Date.now() }) {
  const latest = latestIds(list);
  const lines = list
    .filter((r) => latest.has(r.id) && isFinished(r) && sameFile(r, watch) && (pageId === null || r.pageId === null || r.pageId === pageId))
    .map((r) => ({
      id: r.id,
      screenName: r.screenName,
      time: timeText(r.pictureAt ?? r.startedAt, now),
      open: reviewCardView(r, { latest: true, lastOfScreen: true, watch, file, v2, now }).cards.length,
    }))
    .filter((l) => l.open > 0);
  return { lines, screens: lines.length, findings: lines.reduce((n, l) => n + l.open, 0) };
}
