// SRS-20 FR-13.3: fixtures for the guardrail export. The lint findings come from running the real rules on small
// shape trees (so wording, numbers and fix texts are the plugin's own); the judge runs are built by hand.
// Relative imports only, no counters: the same input gives the same lines.
import { QUESTION_SET } from '../assets/judgeQuestions';
import { mathsOf } from './judgeCombine';
import { lintDesign } from '../plugin/beautyLint';
import { board, button, mapTree, page, rect, solid, text } from '../plugin/__tests__/beautyFixtures';
import { bare, card, filled, image } from '../plugin/__tests__/beautyP4Fixtures';
import { partSignature } from './reuseParts';
import { isHealthRule } from './beautyRulesInfo';
import { runHealth } from './health/rules';
import { toDs } from './health/sources';

// The lint findings are produced by running the real rules on small shape trees, so the messages, fix texts and
// numbers are the plugin's own. Keys are the rules' own (deterministic for a fixed tree). A tree that stops
// producing its finding makes the export throw.
const R = (id, x, y, w = 100, h = 40) => rect(id, x, y, w, h);
const scr = (children, extra, size = [400, 800]) => page([board('S', 0, 0, size[0], size[1], children, { name: 'Home', ...extra })]);
const colOf = (xs, w = 100) => xs.map((x, i) => R(String.fromCharCode(97 + i), x, 20 + i * 60, w));
const stack = (gaps, x = 16, y0 = 20, h = 40) => {
  let y = y0;
  const out = [R('p0', x, y, 100, h)];
  gaps.forEach((g, i) => { y += h + g; out.push(R(`p${i + 1}`, x, y, 100, h)); });
  return out;
};
const cardsRow = (between, inside, extra = {}) => page([bare('S', 0, 0, 1200, 600, [0, 1, 2].map((i) => card(`c${i}`, 20 + i * (120 + between), 20, { gap: inside, extra: { name: `Card ${i + 1}` } })), { name: 'Pricing', ...extra })]);
const halves = (c1, c2) => page([bare('S', 0, 0, 800, 600, [filled('l', 0, 0, 400, 600, c1), filled('r', 400, 0, 400, 600, c2)], { name: 'Home' })]);
const near = (a, b) => scr([filled('a', 0, 0, 100, 100, a), filled('b', 120, 0, 100, 100, b), filled('c', 240, 0, 100, 100, a)], {}, [1400, 800]);
const radii = (a, b) => page([bare('S', 0, 0, 1400, 800, [0, 120, 240, 360].map((x, i) => rect(`r${i}`, x, 20, 100, 60, { borderRadius: a })).concat(rect('re', 480, 20, 100, 60, { borderRadius: b })), { name: 'Home' })]);
const repCard = (n, x, y, { ty = 16 } = {}) => bare(`c${n}`, x, y, 200, 100, [
  text(`ti${n}`, x + 16, y + ty, 80, 20, { characters: 'Title', growType: 'fixed' }),
  text(`bo${n}`, x + 16, y + 56, 120, 20, { characters: 'Body', growType: 'fixed' }),
], { name: `Card ${n}` });
const spaceCard = (t, b, h = 123) => {
  const last = h - b - 20;
  const kids = [rect('Ka', 56, 40 + t, 100, 20), rect('Kb', 56, 40 + (t + last) / 2, 100, 20), rect('Kc', 56, 40 + last, 100, 20)];
  return scr([board('K', 40, 40, 300, h, kids, { name: 'Card', fills: [solid('#f2f2f2')] })], {}, [800, 800]);
};
const qPart = (id, type, x, y) => (type === 'text' ? text(id, x, y, 80, 16) : type === 'board' ? board(id, x, y, 60, 20, [], { fills: [solid('#dddddd')] }) : rect(id, x, y, 24, 24));
const qRep = (id, y, types) => board(id, 16, y, 200, 160, types.map((t, i) => qPart(`${id}p${i}`, t, 32, y + 12 + i * 28)), { name: id.toUpperCase(), fills: [solid('#f2f2f2')] });
const padCard = (id, x, pl) => board(id, x, 40, 200, 120, [R(`${id}a`, x + pl, 56, 100, 30), R(`${id}b`, x + pl, 96, 80, 30)], { name: id, fills: [solid('#f2f2f2')] });
const mob = (children) => page([board('S', 0, 0, 390, 844, children, { name: 'Home' })]);
const tap = (h) => board('b', 16, 100, 120, h, [text('bt', 56, 100 + (h - 20) / 2, 40, 20, { align: 'center', characters: 'Buy' })], { name: 'Buy', fills: [solid('#1f6fd1')] });

const TREES = {
  'B-1:warning': () => page([button('btn', { tx: 40 })]),
  'B-2:warning': () => scr([text('Title', 24, 20, 60, 20, { characters: 'Title' }), text('Price', 25, 60, 60, 20, { characters: 'Price' })], {}, [1000, 1000]),
  'B-3:warning': () => scr([R('c0', 20, 50, 100, 60), R('c1', 136, 50, 100, 60), R('c2', 252, 50, 100, 60), R('c3', 371, 50, 100, 60)], {}, [3000, 3000]),
  'B-4:warning': () => page([board('S', 0, 0, 400, 300, [text('t', 20, 20, 100, 20, { fills: [solid('#777777')] })])]),
  'B-5:hint': () => page([bare('S', 0, 0, 800, 600, [22, 24].map((fs, i) => text(`t${i}`, 20, 20 + i * 40, 200, 30, { fontSize: fs })), { name: 'Home' })]),
  'B-6:warning': () => cardsRow(8, 12),
  'B-6:hint': () => cardsRow(12, 8),
  'B-7:hint': () => page([board('B', 0, 0, 300, 200, [image('a', 86, 95, 16, 10), image('b', 145, 95, 10, 10)], { name: 'Hero' })]),
  'B-8:hint': () => halves('#1f6fd1', '#c21fd1'),
  'B-9:warning': () => near('#0b4f8a', '#0d518c'),
  'B-9:hint': () => radii(6, 7),
  'B-10:hint': () => page([bare('S', 0, 0, 600, 800, [24, 31, 40, 52, 24].map((x, i) => filled(`p${i}`, x, 20 + i * 60, 100, 40, '#cccccc')), { name: 'Home' })]),
  'B-10T:hint': () => page([bare('S', 0, 0, 600, 400, [image('subject', 30, -10, 140, 140), filled('dot', 5, 5, 4, 4, '#eeeeee')], { name: 'Hero' })]),
  'B-11:warning': () => page([bare('S', 0, 0, 1000, 800, [repCard(1, 20, 100), repCard(2, 300, 400), repCard(3, 600, 120, { ty: 17 })], { name: 'Pricing' })]),
  'Q-1:warning': () => scr(colOf([16, 16, 32, 64])),
  'Q-1:hint': () => scr(colOf([16, 16, 32])),
  'Q-2:warning': () => scr([R('a', 2, 100), R('p', 16, 200), R('q', 16, 300)]),
  'Q-3:warning': () => spaceCard(15, 60),
  'Q-4:hint': () => scr(stack([8, 16, 24, 32, 40])),
  'Q-5:warning': () => scr([R('a', 16, 100), R('b', 16, 144), R('c', 16, 400)]),
  'Q-6:warning': () => scr([board('pill', 100, 100, 120, 32, [text('lb', 108, 108, 104, 16, { textBounds: { x: 108, y: 108, width: 113, height: 16 } })], { name: 'Pill', fills: [solid('#e8f0fe')] })]),
  'Q-7:hint': () => scr([qRep('k1', 20, ['rectangle', 'text', 'text', 'text', 'board']), qRep('k2', 200, ['rectangle', 'text', 'text'])]),
  'Q-8:hint': () => page([board('S', 0, 0, 800, 800, [padCard('k1', 40, 16), padCard('k2', 280, 16), padCard('k3', 520, 24)], { name: 'Home' })]),
  'Q-9:warning': () => mob([tap(20)]),
  'Q-9:hint': () => mob([tap(32)]),
  'Q-10:hint': () => scr([board('K', 40, 100, 300, 200, [rect('in', 48, 108, 100, 60, { borderRadius: 24 }), rect('o', 200, 250, 20, 20)], { name: 'Card', fills: [solid('#f2f2f2')], borderRadius: 24 })]),
  'Q-11:warning': () => scr([board('B', 0, 100, 400, 300, [board('K', 40, 140, 200, 260, [text('kt', 56, 156, 80, 20), text('kb', 56, 188, 120, 20)], { name: 'Card' })], { name: 'Band', fills: [solid('#f2f2f2')] })]),
  'Q-12:warning': () => scr([board('K', 40, 100, 300, 160, [text('kt', 40, 116, 80, 20), text('kb', 40, 148, 120, 20)], { name: 'Card', fills: [solid('#f2f2f2')] })]),
  'R-1:warning': () => scr([rect('btn', 16, 100, 120, 40, { fills: [solid('#d92d20')] })]),
  'R-2:hint': () => scr([text('t', 16, 100, 120, 20, { fontFamily: 'Inter', fontStyle: 'normal', fontSize: 15, fontWeight: 400, lineHeight: 1.2, letterSpacing: 0, textTransform: 'none' })]),
  'R-3:warning': () => scr([drawn()]),
  'R-3:hint': () => scr([drawnBig()]),
  'R-4:hint': () => scr(['a', 'b', 'c'].map((id, i) => board(id, 16, 100 + i * 60, 120, 40, [text(`${id}t`, 24, 110 + i * 60, 60, 20)]))),
  'R-5:hint': () => scr([drawn()]),
  'R-6:hint': () => scr([rect('a', 16, 100, 120, 40, { borderRadius: 8 }), rect('b', 16, 160, 120, 40, { borderRadius: 4, tokens: ['borderRadiusTopLeft'] })]),
};

const drawn = () => board('btn', 16, 100, 120, 40, [text('bt', 40, 110, 40, 20, { characters: 'Buy' })], { fills: [solid('#1f6fd1')] });
// four layers, so that the names of the sample lines do not decide the match
const drawnBig = () => board('btn', 16, 100, 120, 40, [rect('bi', 24, 110, 10, 10), rect('bj', 100, 110, 10, 10), text('bt', 40, 110, 40, 20, { characters: 'Buy' })], { fills: [solid('#1f6fd1')] });
const MAIN = { id: 'button', libraryId: 'acme', libraryName: 'Acme DS', name: 'Button', path: '', set: null };

// What the Reuse rules compare the fixtures with
const OPTIONS = {
  'R-2:hint': { reuse: { typographies: [{ type: 'typography', id: 'body', libraryId: 'acme', libraryName: 'Acme DS', local: false, name: 'Body / Regular', value: { fontFamily: 'Inter', fontSize: '16', fontWeight: '400', fontStyle: 'normal', lineHeight: '1.2', letterSpacing: '0', textTransform: 'none' } }] } },
  'R-3:warning': { reuse: { mains: [{ ...MAIN, signature: partSignature(drawn()) }] } },
  'R-3:hint': { reuse: { mains: [{ ...MAIN, signature: partSignature(mapTree(drawnBig(), (n) => ({ ...n, fills: n.fills && [solid('#d92d20')] }))) }] } },
  'R-5:hint': { reuse: { detached: [{ id: 'btn', componentId: 'button', libraryId: 'acme', libraryName: 'Acme DS', name: 'Button' }] } },
  'R-6:hint': { reuse: { valueTokens: [{ type: 'token', tokenType: 'borderRadius', id: 'md', libraryId: 'me', libraryName: 'this file', name: 'radius.md', value: 8 }] } },
  'R-1:warning': { reuse: { colours: [{ type: 'colour', id: 'danger', libraryId: 'acme', libraryName: 'Acme DS', local: false, name: 'Danger / Red', color: '#d92d20', opacity: 1 }], tokens: [] } },
};

// Names a sample line can show. The fixture builders name a shape by its id; these are what a designer would write.
const NAMES = {
  'B-4:warning': { t: 'Heading' },
  'B-5:hint': { t0: 'Heading', t1: 'Subheading' },
  'B-7:hint': { a: 'Photo', b: 'Badge' },
  'B-8:hint': { l: 'Left panel', r: 'Right panel' },
  'B-10:hint': { p0: 'Logo', p1: 'Hero image', p2: 'Price card', p3: 'Banner', p4: 'Footer' },
  'B-10T:hint': { subject: 'Photo', dot: 'Dot' },
  'Q-1:warning': { a: 'Banner', b: 'Search', c: 'Filters', d: 'List' },
  'Q-1:hint': { a: 'Banner', b: 'Search', c: 'Filters' },
  'Q-2:warning': { a: 'Logo', p: 'Menu', q: 'Footer' },
  'Q-5:warning': { a: 'Search', b: 'Filters', c: 'List' },
  'Q-6:warning': { pill: 'Chip', lb: 'Label' },
  'Q-7:hint': { k1: 'Basic plan', k2: 'Pro plan' },
  'Q-8:hint': { k1: 'Card 1', k2: 'Card 2', k3: 'Card 3' },
  'Q-10:hint': { in: 'Chip', o: 'Dot' },
  'Q-11:warning': { B: 'Plans', K: 'Basic plan', kt: 'Basic', kb: 'Free' },
  'Q-12:warning': { K: 'Card', kt: 'Title', kb: 'Body' },
  'R-1:warning': { btn: 'Delete' },
  'R-2:hint': { t: 'Intro' },
  'R-3:warning': { btn: 'Buy button', bt: 'Buy' },
  'R-3:hint': { btn: 'Buy button', bt: 'Buy' },
  'R-4:hint': { a: 'Basic', b: 'Pro', c: 'Team' },
  'R-5:hint': { btn: 'Buy button', bt: 'Buy' },
  'R-6:hint': { a: 'Card', b: 'Button' },
};
const PAGE_NAME = 'Landing';

/** Gives every node its readable name (a text shows its characters) and the page its name. */
function named(tree, names = {}) {
  return mapTree(tree, (n) => {
    if (n.isPage) return { ...n, name: PAGE_NAME };
    const label = names[n.id] ?? (n.id === 'S' ? 'Home' : null);
    if (!label) return n;
    return n.type === 'text' ? { ...n, name: label, characters: label, charCount: label.length } : { ...n, name: label };
  });
}

const FOUND = new Map();
// SRS-25: a small design system, with a home of five components and one of everything the health rules report
const HEALTH_PAGES = [{ id: 'page', name: 'Design system', boards: [{ id: 'home', name: 'COMPONENTS' }, { id: 'screen', name: 'Checkout' }] }];
const HEALTH_TOPS = [
  { id: 'home', name: 'COMPONENTS', type: 'board', pageId: 'page', units: 5, other: 0 },
  { id: 'screen', name: 'Checkout', type: 'board', pageId: 'page', units: 1, other: 2 },
];
const part = (id, path, name, top = 'home') => ({ id, path, name, top, main: `main-${id}`, unit: `main-${id}` });
const COMPONENTS = [
  part('card', 'Card', 'Product'), part('input', 'Input', 'Text field'), part('tag', 'Tag', 'New'), part('avatar', 'Avatar', 'Small'),
  part('badge', 'Badge', 'Count'), part('button', 'Button', 'Primary', 'screen'),
];
const HEALTH_COLOURS = [
  { id: 'primary', path: 'Brand', name: 'Primary 500', color: '#2563eb', opacity: 1 },
  { id: 'blue', path: 'Brand', name: 'Blue', color: '#2563eb', opacity: 1 },
];
const tokenOf = (name, value) => ({ id: name.replaceAll('.', '-'), name, type: 'color', value });
const HEALTH_TOKENS = [
  tokenOf('color.action', '{color.brand}'), tokenOf('color.surface', '#ffffff'),
  tokenOf('color.text', '#949494'), tokenOf('color.text.muted', '#aaaaaa'),
];
const healthDs = () => toDs({
  home: { file: { id: 'file' }, pages: HEALTH_PAGES, stored: '{"v":1,"home":{"pageId":"page","boardId":"home"}}' },
  items: [...COMPONENTS, part('default', 'Card', 'Rectangle'), { id: 'lost', path: 'Card', name: 'Lost', noMain: true }],
  tops: HEALTH_TOPS,
  names: {
    // `ghost` gives the buttons two components without a focus state (H-5)
    components: [...COMPONENTS, part('default', 'Card', 'Rectangle'), part('other', 'card', 'Wide'), part('lost', 'Card', 'Lost'),
      part('ghost', 'Button', 'Ghost')],
    // `old` is outside the folder of the other colours (H-2)
    colors: [...HEALTH_COLOURS, ...[['primary-2', 'Brand', '#1d4ed8'], ['sky', 'Brand', '#0ea5e9'], ['ink', 'Brand', '#0f172a'], ['old', 'Legacy', '#b91c1c']]
      .map(([id, path, color]) => ({ ...HEALTH_COLOURS[0], id, path, color, ...(id === 'primary-2' ? {} : { name: id }) }))],
    typographies: [],
  },
  tokens: { sets: [{ setId: 'roles', name: 'roles', active: true, tokens: HEALTH_TOKENS }], themes: [] },
  // nothing is used (H-7)
  uses: { components: [], colours: [], tokens: [] },
});

function healthFixture(rule, level) {
  const f = runHealth(healthDs(), { rules: [rule] }).find((x) => x.level === level);
  if (!f) throw new Error(`guardrailExportFixtures: the design system fixture no longer produces ${rule} ${level}`);
  return f;
}

/** The finding of `rule` at `level`, produced by the real rule on its fixture tree. Throws when it is not produced. */
export function lintFixture(rule, level) {
  if (isHealthRule(rule)) return healthFixture(rule, level);
  const id = `${rule}:${level}`;
  if (!FOUND.has(id)) {
    const build = TREES[id];
    if (!build) return null;
    const f = lintDesign(named(build(), NAMES[id]), { rules: [rule], ...OPTIONS[id] }).findings.find((x) => x.rule === rule && x.level === level);
    if (!f) throw new Error(`guardrailExportFixtures: the fixture tree of ${id} no longer produces its finding`);
    FOUND.set(id, f);
  }
  return FOUND.get(id);
}

/** The 32 lint findings: one per lint rule and reported level that no judge confirms. */
export const LINT_FIXTURE_IDS = Object.freeze(Object.keys(TREES));
export const lintFixtures = () => LINT_FIXTURE_IDS.map((id) => lintFixture(...id.split(':')));

// SRS-20 v2 settings at their defaults; on request (channel A, FR-5.9) every reported level of a rule that is on is given
export const SAMPLE_V2 = Object.freeze({ v: 2, types: {}, rules: {} });
export const SAMPLE_CONTEXT = { touchedIds: ['u1', 'x'], createdIds: ['u1'], baseline: { status: 'ok', keys: [] } };
// the screen reads like the lint path (page, board), so a lint line and an opinion line name it the same way
export const SAMPLE_SCREEN = { id: 'screen', name: `${PAGE_NAME} \u203a Home` };
/** Options of collectJudgements: channel A (on request, what the agent gets when it asks), default settings, one run per sample. */
export const SAMPLE_OPTS = Object.freeze({
  channel: 'A', v2: SAMPLE_V2, ignored: {}, dismissed: {}, context: SAMPLE_CONTEXT, givenThisMessage: [],
  screen: SAMPLE_SCREEN, fingerprint: 'fp1',
});

/** collectJudgements options for a confirmed hint: the finding's own unit is new and its shapes are touched. */
export function confirmedOpts(ruleId) {
  const f = lintFixture(ruleId, 'hint');
  const ids = [...(f.shapes ?? []).map((x) => x.id), ...(f.container ? [f.container.id] : [])];
  return { ...SAMPLE_OPTS, context: { touchedIds: [f.owner.id, ...ids], createdIds: [f.owner.id], baseline: { status: 'ok', keys: [] } } };
}

function runOf(over) {
  return {
    status: 'done', judge: 'luna', route: 'openrouter', version: QUESTION_SET.version, screenId: SAMPLE_SCREEN.id,
    context: { text: 'Medium: other.', medium: 'other', category: '', mood: '' },
    stages: ['J-0', 'J-1', 'J-2'], breakerStopped: false, failure: null,
    lint: { ok: true, reason: null, truncated: false, dropped: 0, findings: 0 },
    picture: { name: 'Home', width: 1440, height: 900, cut: false, shown: { width: 1440, height: 900 }, full: { width: 1440, height: 900 }, text: '1,440 \u00d7 900 px' },
    breakers: [], pairs: [], findingQuestions: [], firstLook: null, notJudged: false, profile: [], units: [], findings: [],
    leftOut: { units: 0, tooSmall: 0, pictureFailed: 0, confirmItems: 0, confirmChecks: 0 },
    requests: 4, cached: 0, requestLog: [], tokens: { input: 0, output: 0 }, cost: { reported: 0.0008, unknown: 0 }, ms: 0,
    ...over,
  };
}

/** A run where the judge confirmed the hint of `ruleId` (B-5, B-7, B-8, B-10): its Warning line. */
export function confirmedRun(ruleId) {
  const f = lintFixture(ruleId, 'hint');
  const row = QUESTION_SET.checks.find((c) => c.rule === ruleId);
  if (!f || !row) throw new Error(`confirmedRun: ${ruleId} has no hint fixture or no check`);
  // the judge flags the finding: a choice answer names a side, a yes/no answer reads as flags by the row's polarity
  const answer = row.type === 'choice'
    ? { type: 'choice', value: 'heavy_left', confidence: 0.86 }
    : { type: 'noul', p: row.yes === 'flags' ? 0.9 : 0.05 };
  const x = {
    key: f.key, rule: ruleId, level: f.level, unitId: f.owner.id, finding: f, maths: mathsOf(f), checkId: row.id,
    judge0: 'flags', judge: 'flags', asked: 'flags', outcome: 'confirmed', why: null,
  };
  const check = { id: row.id, rule: ruleId, type: row.type, answer, companion: undefined, confirm: null, findings: [{ key: f.key, judge0: 'flags', judge: 'flags' }] };
  return runOf({ findings: [x], units: [{ unitId: f.owner.id, name: f.owner.name, checks: [check] }], lint: { ok: true, reason: null, truncated: false, dropped: 0, findings: 1 } });
}

/** A run with one opinion row: a breaker ('breaker' | 'unsureItem'), a pair or a finding question ('perceptual' | 'unsureItem'). */
export function opinionRun(questionId, outcome) {
  const unsure = outcome === 'unsureItem';
  const breaker = QUESTION_SET.breakers.find((q) => q.id === questionId);
  if (breaker) {
    const p = unsure ? 0.5 : 0.92;
    return runOf({ breakers: [{
      id: questionId, answer: { type: 'noul', p }, verdict: unsure ? 'unsure' : 'yes', judge0: unsure ? 'unsure' : 'flags',
      confirm: null, judge: unsure ? 'unsure' : 'flags', outcome,
    }] });
  }
  const look = QUESTION_SET.firstLook.findings.find((q) => q.id === questionId);
  if (look) {
    const judge = unsure ? 'unsure' : 'flags';
    const p = unsure ? 0.5 : 0.92;
    const row = look.type === 'choice'
      ? {
        type: 'choice', option: 'several_compete', answer: { type: 'choice', value: 'several_compete', confidence: unsure ? 0.76 : 0.9 },
        ...(unsure ? { second: { type: 'choice', value: 'several_compete', confidence: 0.7 }, weak: true } : {}),
      }
      : { type: 'noul', answer: { type: 'noul', p }, verdict: unsure ? 'unsure' : 'yes' };
    return runOf({ findingQuestions: [{ id: questionId, ...row, judge0: judge, confirm: null, judge, answered: true, outcome }] });
  }
  const main = QUESTION_SET.main.find((q) => q.id === questionId && q.twin);
  if (!main) throw new Error(`opinionRun: ${questionId} is not a breaker, a pair or a finding question`);
  const score = main.type === 'score';
  const q = unsure ? (score ? 1.5 : 0.5) : (score ? 0.8 : 0.1);
  const t = unsure ? 0.5 : 0.9;
  return runOf({ pairs: [{
    id: questionId, twinId: `${questionId}_twin`, type: main.type, group: main.group,
    answer: score ? { type: 'score', score: q, confidence: 0.9 } : { type: 'noul', p: q },
    twinAnswer: { type: 'noul', p: t }, verdict: unsure ? 'unsure' : 'no', twinVerdict: unsure ? 'unsure' : 'yes',
    pair0: unsure ? 'unsure' : 'fail', confirm: null, judge: unsure ? 'unsure' : 'flags', outcome,
  }] });
}
