// SRS-24 FR-11.1: what the list under the message box showed of the Opinion findings is now on the AI review card. This
// draws the card of one screen from what $opinionList holds, so the store tests can still say what a person sees.
import { reviewCardView } from '@/utils/aiReviewView';

export function cardOfList(opinion, { file, v2, screenId = null, info = [], latest = true }) {
  const all = Object.values(opinion.items);
  const id = screenId ?? all[0]?.screenId ?? 'u1';
  const items = all.filter((e) => e.screenId === id);
  const record = {
    id: 'rv', auto: false, session: 's', epoch: 0, fileId: null, pageId: items[0]?.pageId ?? null, screenId: id,
    screenName: items[0]?.screenName ?? '', pictureAt: 1, cut: false, status: 'finished', failure: null, reason: null,
    notJudged: false, items,
  };
  const watch = { session: 's', epoch: 0, fileId: null, lastEditAt: 0 };
  return reviewCardView(record, { latest, lastOfScreen: true, watch, file, v2, info, now: 2 });
}
