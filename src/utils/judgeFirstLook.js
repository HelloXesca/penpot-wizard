// SRS-24 FR-9: the first-look questions of J-1 and the reading of their answers. Pure: no store, no network.
import { QUESTION_SET } from '../assets/judgeQuestions';
import { readNoul, judgeOfVerdict, agreeChoice, weakAgreeChoice } from './judgeCombine';
import { readInventory, knownKind } from './judgeInventory';

/** FR-8.2 (SRS-16 plan R-3): the options in the reverse order, `other` stays last. */
export function reverseOptions(criteria) {
  const keys = Object.keys(criteria);
  const real = keys.filter((k) => k !== 'other').reverse();
  const order = keys.includes('other') ? [...real, 'other'] : real;
  return Object.fromEntries(order.map((k) => [k, criteria[k]]));
}

const ask = (q, instructions = q.instructions, criteria = q.criteria) => ({ type: q.type, instructions, criteria });
const NOT_ON_CUT = ['has_footer', 'has_screen']; // FR-9.11

/**
 * The first-look questions of one request. `findingIds`: the finding questions whose rule runs. `cut`: the picture is
 * the first screen of a longer page, so `cut_off`, `has_footer` and `has_screen` are left out (FR-9.7, FR-9.11).
 * `inventory`: false switches the 39 off (FR-9.14). The picture questions go with every first request (FR-9.9).
 */
export function firstLookQuestions({ findingIds, cut = false, inventory = true }) {
  const { findings, picture, inventory: rows } = QUESTION_SET.firstLook;
  const out = {};
  for (const q of findings) {
    if (!findingIds.includes(q.id) || (cut && q.id === 'cut_off')) continue;
    out[q.id] = ask(q);
    if (q.second) out[q.second.id] = ask(q, q.second.instructions, reverseOptions(q.criteria));
  }
  for (const q of picture) out[q.id] = ask(q);
  if (inventory) for (const q of rows) if (!(cut && NOT_ON_CUT.includes(q.id))) out[q.id] = ask(q);
  return out;
}

/** FR-9.11, FR-9.12: the context of the first request. */
export function firstContext(ctxText, cut = false) {
  const { context, cutContext } = QUESTION_SET.firstLook;
  return `${context} ${ctxText}${cut ? ` ${cutContext}` : ''}`;
}

const isNum = Number.isFinite;

/**
 * FR-9.4: the visible layers of the screen inside the picture, counted up to `stopAt`; null without a tree or when the
 * screen is not in it. A layer is a leaf under the screen that is not hidden, has an opacity and a size above 0 and
 * overlaps the picture's box. A container without such a child counts as one. Doubt counts: a box without numbers is
 * inside, and a node whose children were not read counts as `stopAt`, so the run goes on.
 */
export function visibleLayers(tree, screenId, pic, stopAt = 3) {
  if (!tree || typeof tree !== 'object') return null;
  const stack = [tree];
  let screen = null;
  while (stack.length && !screen) {
    const n = stack.pop();
    if (!n || typeof n !== 'object') continue;
    if (n.id === screenId) screen = n;
    else if (Array.isArray(n.children)) stack.push(...n.children);
  }
  if (!screen) return null;
  const width = pic?.cut ? pic.shown?.width : screen.width;
  const height = pic?.cut ? pic.shown?.height : screen.height;
  const inside = (n) => {
    if (![n.x, n.y, n.width, n.height].every(isNum)) return true;
    if (!(n.width > 0 && n.height > 0)) return false;
    if (![screen.x, screen.y, width, height].every(isNum)) return true;
    return n.x < screen.x + width && n.x + n.width > screen.x && n.y < screen.y + height && n.y + n.height > screen.y;
  };
  const count = (n) => {
    if (!n || typeof n !== 'object' || n.hidden || n.opacity <= 0) return 0;
    if (n.cut) return stopAt;
    let sum = 0;
    for (const c of Array.isArray(n.children) ? n.children : []) {
      sum += count(c);
      if (sum >= stopAt) return stopAt;
    }
    return sum > 0 ? sum : inside(n) ? 1 : 0;
  };
  if (screen.cut) return stopAt;
  let total = 0;
  for (const c of Array.isArray(screen.children) ? screen.children : []) {
    total += count(c);
    if (total >= stopAt) return stopAt;
  }
  return total;
}

/**
 * What the first-look answers say. A finding row reads like a breaker; `main_action` needs both readings to agree
 * (FR-2.4). Two readings with the same fault, both from 0.5 and below 0.8, make a `weak` row, which is Unsure (FR-9.8,
 * D-15); otherwise it is not answered. An unsure `blank`, `wireframe` or `screen_kind` counts as no answer (FR-9.8).
 */
export function readFirstLook(answers, { findingIds, cut = false, inventory = true, medium, tree = null, truncated = false, screenId, pic }) {
  const { findings, inventory: rows } = QUESTION_SET.firstLook;
  const a = answers ?? {};
  let mainAction = null;
  const read = findings.filter((q) => findingIds.includes(q.id) && !(cut && q.id === 'cut_off')).map((q) => {
    const answer = a[q.id] ?? null;
    if (q.type === 'choice') {
      const second = a[q.second.id] ?? null;
      const strict = agreeChoice(answer, second, q);
      const hinted = strict === null ? weakAgreeChoice(answer, second, q) : null;
      const weak = hinted !== null && q.flags.includes(hinted);
      mainAction = strict; // the inventory, the information lines and the log read the sure answer only
      const option = strict ?? (weak ? hinted : null);
      const judge = strict === null ? 'unsure' : q.flags.includes(strict) ? 'flags' : 'fine';
      return {
        id: q.id, type: q.type, answer, second, option, weak, verdict: 'unsure', judge0: judge, confirm: null, judge,
        answered: option !== null,
      };
    }
    const verdict = readNoul(answer);
    const judge0 = judgeOfVerdict(verdict, 'flags');
    return { id: q.id, type: q.type, answer, verdict, judge0, confirm: null, judge: judge0, answered: answer !== null };
  });
  const blankAnswer = a.blank ?? null;
  const layers = visibleLayers(tree, screenId, pic);
  // a lint that was cut off may have left the screen out: doubt counts as a layer, so the run goes on
  const blank = readNoul(blankAnswer) !== 'yes' ? null : (layers === null ? !truncated : layers < 3) ? 'ended' : 'seen';
  const wire = readNoul(a.wireframe);
  const asked = inventory ? rows.map((q) => q.id).filter((id) => !(cut && NOT_ON_CUT.includes(id))) : [];
  return {
    asked: true, cut, inventoryAsked: !!inventory, findings: read, blankAnswer, blank, layers,
    wireframe: wire === 'yes' ? true : wire === 'no' ? false : null,
    kind: knownKind(a.screen_kind, medium), mainAction, ...readInventory(a, asked),
  };
}

// ---------------------------------------------------------------- routes (FR-9.6)

/** SRS-24 FR-9.6, D-10: off until S-2 shows that kind and wireframe are right in at least 9 of 10 screens. */
export const ROUTES_ON = false;

export const KIND_CATEGORY = Object.freeze({
  landing: 'landing page', listing: 'list page', form: 'form', dashboard: 'dashboard', detail: 'detail page',
  message: 'message screen', promo: 'ad or poster', tool: 'working tool',
});

/**
 * What a first look changes for the second request: main questions left out, finding questions that give no finding,
 * and the category (the agent's stays). Never a lint finding, a breaker or a J-3 check. Empty while routes are off.
 */
export function routeOf(look, { on = ROUTES_ON, category = '' } = {}) {
  if (!on || !look) return { skipPairs: [], mute: [], category: '' };
  const skip = new Set();
  const mute = [];
  if (look.wireframe === true) {
    for (const id of ['engagement', 'colour', 'craft']) skip.add(id);
    mute.push('placeholder');
  }
  if (look.kind === 'collection') {
    skip.add('focal_point');
    mute.push('main_action');
  }
  if (look.kind === 'message') skip.add('engagement');
  // the category of the kind only when the agent gave none
  const own = !category && Object.hasOwn(KIND_CATEGORY, look.kind ?? '') ? KIND_CATEGORY[look.kind] : '';
  return { skipPairs: [...skip], mute, category: own };
}
