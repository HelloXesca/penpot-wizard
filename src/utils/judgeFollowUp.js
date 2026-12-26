// SRS-24 FR-1 to FR-3, FR-5: the follow-up of a judge run. Which findings are problems and which are asked about, the
// parts of a picture that get a mark, where the tags go, the cause and place questions and the reading of their
// answers, the zoom, and the impact questions of Opinion findings (asked with the questions themselves, FR-4.2).
// Pure: no store, no canvas, no clock, no network. Layer names, texts and ids never go into a question (FR-3.9).
//
// Models: specs/lean/srs24/Srs24/FollowUp.lean (followed, screenQuestions), Zoom.lean (mergeZoom, zoomQuestions),
// FirstLook.lean (agreeChoice, used for cause and place).
import { QUESTION_SET, FOLLOW_UP_SET } from '../assets/judgeQuestions';
import { pickStacks, pickSurfaceParents, siblingItems, encloses, overlaps } from './surfaceTree';
import { agreeChoice } from './judgeCombine';
import { MERGES, findNode } from './judgeBlock';
import { safeName } from './selectionContext';
import { cleanLine } from './beautySuggestions';

const { context, cause, place, limits, questions: TEXTS, impact } = FOLLOW_UP_SET;
export const TAG = 22; // picture px, the side of a mark's tag
const GAP = 2; // between a tag and the edge of its part
const WALK_MAX = 4000;
const ROUNDS_MAX = 8;
const OPEN_BELOW = 5; // with fewer parts than this, a part that takes most of the picture is opened
const PATH_MAX = 3;

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

// ---------------------------------------------------------------- problems (FR-1.2, FR-1.4)

const isProblem = (row) => row?.outcome === 'breaker' || row?.outcome === 'perceptual';

/**
 * The problems of a run in the order of FR-1.4: breakers, `uneven`, the main questions, the other finding questions.
 * A problem that SRS-24 FR-9.7 merges into another problem of the run is left out, so one fault is asked once.
 * Rows carry their `outcome`.
 */
export function followOrder({ breakers = [], pairs = [], findingQuestions = [] } = {}) {
  const found = new Map();
  const add = (rows, kind) => {
    for (const row of rows) if (isProblem(row)) found.set(row.id, { id: row.id, kind, ...(row.option ? { option: row.option } : {}) });
  };
  add(breakers, 'breaker');
  add(pairs, 'pair');
  add(findingQuestions, 'finding');
  const order = [
    ...QUESTION_SET.breakers.map((b) => b.id),
    'uneven',
    ...QUESTION_SET.main.map((q) => q.id),
    ...QUESTION_SET.firstLook.findings.map((f) => f.id).filter((id) => id !== 'uneven'),
  ];
  return order.filter((id) => found.has(id) && !MERGES.some(([from, to]) => from === id && found.has(to))).map((id) => found.get(id));
}

export const followed = (problems) => problems.slice(0, limits.problems);

// ---------------------------------------------------------------- the parts of a picture (FR-3.1)

const numbers = (n) => n && [n.x, n.y, n.width, n.height].every(isNum);
const boxOfNode = (n) => ({ x: n.x, y: n.y, width: n.width, height: n.height });
const visible = (n) => !!n && typeof n === 'object' && !n.hidden && (n.opacity ?? 1) > 0 && numbers(n) && n.width > 0 && n.height > 0;
const kidsOf = (n) => (Array.isArray(n?.children) ? n.children : []).filter(visible);
const hasVisibleFill = (n) => (Array.isArray(n.fills) ? n.fills : [])
  .some((f) => f && (f.kind !== 'solid' || (f.opacity ?? 1) > 0));
const intersect = (a, b) => {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return { x, y, width: Math.min(a.x + a.width, b.x + b.width) - x, height: Math.min(a.y + a.height, b.y + b.height) - y };
};
const toPx = (b, { crop, scale }) =>
  ({ x: (b.x - crop.x) * scale, y: (b.y - crop.y) * scale, width: b.width * scale, height: b.height * scale });

/** The visible nodes with these ids, in the order of the tree (bottom first). */
function nodesOf(tree, ids) {
  const wanted = new Set(ids);
  const out = [];
  const stack = [tree];
  while (stack.length && out.length < wanted.size) {
    const n = stack.pop();
    if (!n || typeof n !== 'object') continue;
    if (wanted.has(n.id)) out.push(n);
    const kids = Array.isArray(n.children) ? n.children : [];
    for (let i = kids.length - 1; i >= 0; i -= 1) stack.push(kids[i]);
  }
  return out.filter(visible);
}

/** One level: the background and what the picture does not show is left out, then SRS-21's surface rule. */
function partsOf(level, parentBox, frame) {
  const behind = intersect(parentBox, frame.crop);
  const kept = level.filter((n) => {
    const box = boxOfNode(n);
    if (!kidsOf(n).length && encloses(box, behind, 2)) return false; // a background
    if (!overlaps(box, frame.crop)) return false;
    const seen = intersect(box, frame.crop);
    return Math.max(seen.width, seen.height) * frame.scale >= limits.minMarkPx;
  });
  // the adapter: SRS-21 reads top-most first, `box` and `paint`; the lint tree is bottom first
  const top = [...kept].reverse();
  const items = siblingItems(top.map((n) => ({
    type: n.type, component: n.component, paint: hasVisibleFill(n), box: boxOfNode(n), children: n.children,
  })), parentBox);
  const stacks = pickStacks(items.map((it, i) => (kidsOf(top[i]).length ? { ...it, container: false } : it)));
  const member = (i) => stacks[i] !== -1 && stacks[i] !== i;
  const surface = pickSurfaceParents(items.map((it, i) => (member(i) ? { box: null, z: it.z, container: false } : it)));
  const rootOf = (i) => {
    let j = member(i) ? stacks[i] : i;
    for (let n = 0; surface[j] !== -1 && n < top.length; n += 1) j = surface[j];
    return j;
  };
  const members = new Map();
  top.forEach((n, i) => {
    const root = rootOf(i);
    if (root !== i) members.set(root, [n.id, ...(members.get(root) ?? [])]);
  });
  // back to the order of the tree
  return top.map((n, i) => ({ node: n, memberIds: members.get(i) ?? [], root: rootOf(i) === i })).filter((p) => p.root).reverse();
}

/**
 * The parts of `node` whose own layers are `level`. While one part is left, it is opened; the opened names are the
 * `path` of the parts.
 */
function partsInside(tree, node, level, frame, path) {
  const names = [...path];
  let parts = partsOf(level, boxOfNode(node), frame);
  for (let round = 0; round < ROUNDS_MAX && parts.length === 1; round += 1) {
    const [only] = parts;
    const next = ownLayers(tree, only.node, only.memberIds);
    if (!next.length) break;
    names.push(cleanLine(safeName(only.node.name)));
    parts = partsOf(next, boxOfNode(only.node), frame);
  }
  return parts.map((p) => ({ ...p, path: names }));
}

/** Its children, or for a surface drawn as a loose shape the layers on it. */
function ownLayers(tree, node, memberIds) {
  const kids = kidsOf(node);
  return kids.length || !memberIds?.length ? kids : nodesOf(tree, memberIds);
}

/**
 * With few parts, one that is as large as all the others together hides what it holds (a header and the content):
 * its own parts take its place, as long as the marks stay within their number. Equal parts stay as they are.
 */
function openLarge(tree, parts, frame) {
  const area = (p) => {
    const b = intersect(boxOfNode(p.node), frame.crop);
    return b.width * b.height;
  };
  let out = parts;
  while (out.length >= 2 && out.length < OPEN_BELOW) {
    const big = out.reduce((a, b) => (area(b) > area(a) ? b : a));
    if (area(big) < out.reduce((sum, p) => sum + area(p), 0) - area(big)) break;
    const sub = partsInside(tree, big.node, ownLayers(tree, big.node, big.memberIds), frame,
      [...big.path, cleanLine(safeName(big.node.name))]);
    if (sub.length < 2 || out.length - 1 + sub.length > limits.marks) break;
    out = out.flatMap((p) => (p === big ? sub : [p]));
  }
  return out;
}

/**
 * The parts of `root` (the screen, or for a zoom one part with the layers on it) that a picture shows, in the order of
 * their numbers: top to bottom, then left to right. [] when fewer than 2.
 * frame: { crop, scale }: the box of the design that the picture shows, and picture px per design px.
 */
export function pickParts(tree, root, frame) {
  if (!tree || typeof tree !== 'object' || !numbers(frame?.crop) || !(frame.scale > 0)) return [];
  const node = findNode(tree, root?.id);
  if (!node || !numbers(node)) return [];
  const parts = openLarge(tree, partsInside(tree, node, ownLayers(tree, node, root.memberIds), frame, []), frame);
  const found = parts.map((p, order) => {
    const box = intersect(boxOfNode(p.node), frame.crop);
    return { p, box, order };
  });
  const out = [...found].sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height || a.order - b.order)
    .slice(0, limits.marks)
    .sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x || a.order - b.order)
    .map(({ p, box }) => ({
      id: p.node.id, name: cleanLine(safeName(p.node.name)), path: [...p.path, cleanLine(safeName(p.node.name))].slice(-PATH_MAX),
      box, px: toPx(box, frame), memberIds: p.memberIds,
    }));
  return out.length < 2 ? [] : out;
}

/**
 * The boxes of every visible text under `rootId` (the screen) that the picture shows, in picture px; null when a text
 * could be missed.
 */
export function textBoxes(tree, rootId, frame) {
  const root = tree && typeof tree === 'object' ? findNode(tree, rootId) : null;
  if (!root) return null;
  const out = [];
  const stack = [root];
  let walked = 0;
  while (stack.length) {
    const n = stack.pop();
    if (!n || typeof n !== 'object' || n.hidden || n.opacity <= 0) continue;
    walked += 1;
    if (walked > WALK_MAX || n.cut) return null;
    if (n.type === 'text') {
      const b = numbers(n.textBounds) ? n.textBounds : n;
      if (!numbers(b)) return null;
      if (overlaps(b, frame.crop)) out.push(toPx(b, frame));
    }
    if (Array.isArray(n.children)) stack.push(...n.children);
  }
  return out;
}

// ---------------------------------------------------------------- the tags (FR-3.2)

const around = ({ x, y, width, height }) => {
  const right = x + width;
  const bottom = y + height;
  const out = [
    [x, y - GAP - TAG], [x - GAP - TAG, y], [right - TAG, y - GAP - TAG], [right + GAP, y], [x, bottom + GAP],
    [right - TAG, bottom + GAP],
  ];
  // inside only where the tag leaves most of the part in sight
  if (width >= 2 * TAG && height >= 2 * TAG) {
    out.push([x + GAP, y + GAP], [right - GAP - TAG, y + GAP], [x + GAP, bottom - GAP - TAG], [right - GAP - TAG, bottom - GAP - TAG]);
  }
  return out.map(([tx, ty]) => ({ x: Math.round(tx), y: Math.round(ty), width: TAG, height: TAG }));
};

/**
 * A numbered tag per part, next to it when there is room and else in one of its corners. A tag is always inside the
 * picture and touches no text, no other tag and no other part; a part without such a place gets none and is no option.
 * [] when fewer than 2 parts can be marked, or without the text boxes. The result is a list of plain copies (FR-3.3).
 */
export function placeTags(parts, { width, height, texts } = {}) {
  if (!texts || !(width > 0 && height > 0)) return [];
  const tags = [];
  const marked = [];
  for (const part of parts) {
    const others = parts.filter((p) => p !== part).map((p) => p.px);
    const tag = around(part.px).find((t) => t.x >= 0 && t.y >= 0 && t.x + t.width <= width && t.y + t.height <= height
      && !texts.some((b) => overlaps(t, b)) && !tags.some((b) => overlaps(t, b)) && !others.some((b) => overlaps(t, b)));
    if (!tag) continue;
    tags.push(tag);
    marked.push({ part, tag });
  }
  if (marked.length < 2) return [];
  return marked.map(({ part, tag }, i) => ({
    n: i + 1, key: `part_${i + 1}`, id: part.id, name: part.name, path: [...part.path], memberIds: [...part.memberIds],
    outline: { ...part.px }, tag: { x: tag.x, y: tag.y, size: TAG },
  }));
}

// ---------------------------------------------------------------- cause and place (FR-2, FR-3.4)

const textsOf = (problem) => (problem.id === 'main_action' ? TEXTS.main_action.options[problem.option] : TEXTS[problem.id]);
const causesOf = (problem) => TEXTS[problem.id]?.causes ?? null;

// the option of `main_action` is in the name, since the names are what the cache key holds of the questions
const keyOf = ({ id, option }) => (option ? `${id}_${option}` : id);
export const followNames = (problem) => {
  const key = keyOf(problem);
  return { cause: `cause_${key}`, causeB: `cause_${key}_b`, place: `place_${key}`, placeB: `place_${key}_b` };
};

/** The options in the reverse order; `keep` stay at the end, in their order. */
function reversedKeeping(criteria, keep) {
  const keys = Object.keys(criteria);
  const order = [...keys.filter((k) => !keep.includes(k)).reverse(), ...keep.filter((k) => keys.includes(k))];
  return Object.fromEntries(order.map((k) => [k, criteria[k]]));
}

const choiceOf = (instructions, criteria) => ({ type: 'choice', instructions, criteria });

function causePair(problem, texts) {
  const criteria = { ...causesOf(problem), other: cause.other };
  return [
    choiceOf(cause.first.replace('<now>', texts.now), criteria),
    choiceOf(cause.second.replace('<then>', texts.then), reversedKeeping(criteria, ['other'])),
  ];
}

function placePair(texts, marks) {
  const criteria = Object.fromEntries([
    ...marks.map((m) => [m.key, place.part.replace('<n>', String(m.n))]), ['whole', place.whole], ['other', place.other],
  ]);
  return [
    choiceOf(place.first.replace('<now>', texts.now), criteria),
    choiceOf(place.second.replace('<problem>', texts.problem), reversedKeeping(criteria, ['whole', 'other'])),
  ];
}

/** The screen request (FR-5.2): per problem two cause questions when it has a list, two place questions with marks. */
export function followQuestions(problems, marks) {
  const out = {};
  for (const problem of problems) {
    const texts = textsOf(problem);
    if (!texts) continue;
    const names = followNames(problem);
    if (causesOf(problem)) [out[names.cause], out[names.causeB]] = causePair(problem, texts);
    if (marks.length >= 2) [out[names.place], out[names.placeB]] = placePair(texts, marks);
  }
  return out;
}

/** What two equal readings say (FR-2.4), per problem. `answers` null (a failed request): everything is unknown. */
export function readFollow(answers, problems, marks) {
  const out = {};
  const a = answers ?? {};
  for (const problem of problems) {
    const texts = textsOf(problem);
    const names = followNames(problem);
    const known = causesOf(problem) && texts
      ? agreeChoice(a[names.cause], a[names.causeB], causePair(problem, texts)[0]) : null;
    const key = marks.length >= 2 && texts ? agreeChoice(a[names.place], a[names.placeB], placePair(texts, marks)[0]) : null;
    const mark = marks.find((m) => m.key === key);
    out[problem.id] = {
      cause: known,
      place: mark ? { id: mark.id, name: mark.name, path: [...mark.path] } : null,
      whole: key === 'whole',
      sharper: false,
    };
  }
  return out;
}

export const followContext = (ctxText, { marked = false, zoom = false } = {}) =>
  `${ctxText}${marked ? ` ${context.marked}` : ''}${zoom ? ` ${context.zoom}` : ''}`;

// ---------------------------------------------------------------- the zoom (FR-3.6, FR-3.7)

const RANK = { high: 3, medium: 2, low: 1 };

/**
 * The part to zoom into: the highest impact of the problems that point at it, then the most problems, then the first
 * problem in the order of FR-1.4. null without a known part. `marks`: the list of the screen request.
 */
export function pickZoom(asked, details, marks) {
  const parts = new Map();
  asked.forEach((problem, index) => {
    const d = details[problem.id];
    const mark = d?.place && marks.find((m) => m.id === d.place.id);
    if (!mark) return;
    let p = parts.get(mark.id);
    if (!p) parts.set(mark.id, (p = { mark, rank: 0, first: index, problems: [] }));
    p.rank = Math.max(p.rank, RANK[d.impact] ?? 0);
    p.problems.push(problem);
  });
  const [best] = [...parts.values()].sort((a, b) => b.rank - a.rank || b.problems.length - a.problems.length || a.first - b.first);
  if (!best) return null;
  const { id, name, path, memberIds } = best.mark;
  return { id, name, path, memberIds, problems: best.problems };
}

/** The zoom request (FR-5.2): the place again, and the cause again where it is unclear. No impact. */
export function zoomQuestions(problems, details, marks) {
  const out = {};
  for (const problem of problems) {
    const texts = textsOf(problem);
    if (!texts) continue;
    const names = followNames(problem);
    [out[names.place], out[names.placeB]] = placePair(texts, marks);
    if (causesOf(problem) && !details[problem.id]?.cause) [out[names.cause], out[names.causeB]] = causePair(problem, texts);
  }
  return out;
}

/** FR-3.7: a zoom fills an unclear cause or makes the place more exact; it never removes or replaces what is known. */
export function mergeZoom(old, read) {
  const inner = read?.place ?? null;
  return {
    ...old,
    cause: old.cause ?? read?.cause ?? null,
    place: inner && old.place ? { id: inner.id, name: inner.name, path: [...old.place.path, ...inner.path] } : old.place,
    sharper: !!(inner && old.place),
  };
}

// ---------------------------------------------------------------- the impact of an Opinion finding (FR-4.1, FR-4.2)

export const impactName = (id, option) => `impact_${keyOf({ id, option })}`;

/**
 * The impact questions that go with these questions, in their own request (§8.7): one per question that may give a
 * finding, `main_action` one per option that is one. Read only when the finding exists.
 */
export function opinionImpactQuestions(ids) {
  const out = {};
  for (const id of ids) {
    if (!Object.hasOwn(TEXTS, id)) continue;
    const options = TEXTS[id].options;
    for (const [option, texts] of options ? Object.entries(options) : [[null, TEXTS[id]]]) {
      out[impactName(id, option ?? undefined)] = {
        type: 'score', instructions: impact.instructions.replace('<problem>', texts.problem), criteria: [...impact.criteria],
      };
    }
  }
  return out;
}
