// SRS-24 FR-9.5, FR-9.11, FR-9.13, FR-7.4: what the first request saw, as words: the kind of screen, what is seen on
// it, and what that kind usually needs and is not seen. Pure. No number, probability or question id is in a line.
// The comparison with the layers (second half of FR-9.13) has no recogniser and is not built.
import { QUESTION_SET } from '../assets/judgeQuestions';
import { classify } from './judgeCombine';

export const INFO_MAX = 600; // FR-7.4: the information lines together

export const BLANK_ENDED_LINE = 'Not judged: the picture is almost empty.';
export const BLANK_SEEN_LINE = 'The reviewer saw an almost empty picture. It may not show the design as it is.';

/** Words for people, one per inventory question. */
export const INVENTORY_LABEL = Object.freeze({
  has_screen: 'one whole screen', has_header: 'header', has_navigation: 'navigation', has_tabs: 'tabs',
  has_sidebar: 'side column', has_hero: 'hero', has_areas: 'separate areas', has_footer: 'footer',
  has_card: 'cards', has_list: 'list', has_table: 'table', has_dialog: 'dialog',
  has_button: 'button', has_cta: 'call to action', has_link: 'text link', has_icon_button: 'icon button',
  has_field: 'form field', has_search: 'search box', has_selector: 'selector',
  has_heading: 'heading', has_text: 'paragraph', has_picture: 'picture', has_text_on_picture: 'text on a picture',
  has_icon: 'icon', has_logo: 'logo', has_chart: 'chart', has_stat: 'key figure', has_price: 'price',
  has_avatar: 'user picture', has_media: 'media player', has_map: 'map',
  has_social_proof: 'rating or quote', has_contact: 'contact details', has_event_details: 'event details',
  has_badge: 'badge', has_notice: 'notice', has_progress: 'progress',
  has_device_frame: 'device frame', has_decoration: 'decorative shapes',
});

export const KIND_NOUN = Object.freeze({
  landing: 'a landing page', listing: 'a list page', form: 'a form', dashboard: 'a dashboard', detail: 'a detail page',
  message: 'a message screen', promo: 'an ad or poster', tool: 'a working screen', collection: 'a set of screens or parts',
});

/** FR-9.13: what a kind needs. One entry is missing when all of its questions are clearly not seen. */
export const NEEDS = Object.freeze({
  landing: [['has_heading'], ['has_cta']],
  form: [['has_field'], ['has_button']],
  listing: [['has_list']],
  dashboard: [['has_chart', 'has_table']],
  detail: [['has_heading']],
  message: [['has_heading']],
  promo: [['has_heading']],
});

/** The line of a missing part, by the first question of its need. */
export const NEED_LINES = Object.freeze({
  has_heading: 'No heading is seen.', has_cta: 'No call to action is seen.', has_field: 'No form field is seen.',
  has_button: 'No button is seen.', has_list: 'No list is seen.', has_chart: 'No chart or table is seen.',
});

/** FR-9.11: a yes from 0.8 is seen, a no from 0.2 down is not seen, anything else is left unclear. */
export function readInventory(answers, ids) {
  const out = { seen: [], notSeen: [], unclear: [] };
  for (const id of ids) {
    const a = answers?.[id];
    const verdict = a?.type === 'noul' ? classify(a.p) : 'unsure';
    out[verdict === 'yes' ? 'seen' : verdict === 'no' ? 'notSeen' : 'unclear'].push(id);
  }
  return out;
}

// FR-9.5, C-10: the kinds that contradict the medium the agent gave
const contradicts = (medium, kind) => ((medium === 'ad' || medium === 'poster') && kind !== 'promo' && kind !== 'collection')
  || ((medium === 'website' || medium === 'app') && kind === 'promo');

/** FR-9.5: the kind of screen, or null (`other`, under 0.8, not an option, or against the medium). */
export function knownKind(answer, medium) {
  if (answer?.type !== 'choice') return null;
  const { value, confidence } = answer;
  if (typeof value !== 'string' || !Object.hasOwn(KIND_NOUN, value)) return null;
  if (!(Number.isFinite(confidence) && confidence >= QUESTION_SET.thresholds.choiceConfidence && confidence <= 1)) return null;
  return contradicts(medium, value) ? null : value;
}

export function judgedAs(kind, wireframe) {
  const noun = kind ? KIND_NOUN[kind] : '';
  if (wireframe === true) return noun ? `Judged as: a wireframe of ${noun}` : 'Judged as: a wireframe';
  return noun ? `Judged as: ${noun}` : '';
}

/** The names of what is seen, in the order of Appendix C.4. */
export function seenSentence(seen) {
  const names = QUESTION_SET.firstLook.inventory.filter((q) => seen?.includes(q.id)).map((q) => INVENTORY_LABEL[q.id]);
  return names.length ? `Seen: ${names.join(', ')}` : '';
}

/** FR-9.13: one line per need of the kind that is clearly not seen. */
export function missingParts({ kind, notSeen = [], cut = false, hasCta = null, mainAction = null }) {
  if (!kind || cut || !Object.hasOwn(NEEDS, kind)) return [];
  // C-13: has_cta and main_action contradict each other
  if ((hasCta === 'notSeen' && ['one_clear', 'several_compete', 'hard_to_find'].includes(mainAction))
    || (hasCta === 'seen' && mainAction === 'none_needed')) return [];
  return NEEDS[kind].filter((ids) => ids.every((id) => notSeen.includes(id))).map((ids) => NEED_LINES[ids[0]]);
}

/** FR-7.4: the lines of a first look, at most `max` characters; comparisons are cut first, then what is seen. */
export function infoLines(look, max = INFO_MAX) {
  if (!look) return [];
  if (look.blank === 'ended') return [BLANK_ENDED_LINE];
  const hasCta = look.seen?.includes('has_cta') ? 'seen' : look.notSeen?.includes('has_cta') ? 'notSeen' : null;
  const parts = {
    blank: look.blank === 'seen' ? BLANK_SEEN_LINE : '',
    kind: judgedAs(look.kind, look.wireframe),
    seen: seenSentence(look.seen),
    missing: missingParts({ kind: look.kind, notSeen: look.notSeen, cut: look.cut, hasCta, mainAction: look.mainAction }),
  };
  const lines = () => {
    const first = [parts.kind, parts.seen].filter(Boolean).join('. ');
    return [parts.blank, first ? `${first}.` : '', ...parts.missing].filter(Boolean);
  };
  while (lines().join('\n').length > max) {
    if (parts.missing.length) parts.missing = parts.missing.slice(0, -1);
    else if (parts.seen) parts.seen = '';
    else if (parts.kind) parts.kind = '';
    else parts.blank = '';
  }
  return lines();
}
