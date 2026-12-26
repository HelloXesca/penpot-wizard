// SRS-16 J-1, J-2, J-3, FR-2.5, FR-7.2, FR-13: the versioned question set of the decision-model judge.
// Data only: no store, no plugin imports.
//
// PROVISIONAL until spike S-1 (the model slugs) and S-2 (questions, level wording) have run, and
// until D-3 (thresholds) is decided. Wording rules (FR-13.2): one concern per question, positive
// phrasing of the meaning, no counting or measuring, no negation, levels as words (lowest first).
// A rewording is the instruction text only; type, criteria and polarity come from its question
// (FR-13.5).
//
// Changing anything here (a slug, a threshold, a wording, a level, the order of options or the
// table) changes `version`, so every judgement key and the cache change with it. Update the pinned
// value in src/assets/__tests__/judgeQuestions.test.js on purpose.
import { fnv1a36 } from '../utils/judgeHash';

const deepFreeze = (o) => {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
};

/** FR-13.1: the version of a question set, derived from its content (the set without `version`). */
export function questionSetVersion(content) {
  return '1.' + fnv1a36(JSON.stringify(content));
}

/** FR-2.5: the model slugs per judge and route. PROVISIONAL until spike S-1 confirms them. */
export const JUDGE_MODELS = deepFreeze({
  jev: { openrouter: 'typesafe/jev-1.14' },
  luna: { openrouter: 'openai/gpt-6-luna-decisions', openai: 'gpt-6-luna' },
});

/**
 * SRS-20 FR-9.3: the decision models offered in Models > Decisions with OpenRouter (they are not in
 * OpenRouter's /api/v1/models). Shaped for ModelCombobox ({ id, name, provider } -> "provider: name").
 * `id` is the judge id stored in $decisionModel; `name` is the slug requests use (FR-9.6).
 * Not part of CONTENT: adding or reordering entries does not change the question set's version.
 */
export const DECISION_MODELS = deepFreeze([
  { id: 'luna', provider: 'OpenAI', name: JUDGE_MODELS.luna.openrouter },
  { id: 'jev', provider: 'TypeSafe', name: JUDGE_MODELS.jev.openrouter },
]);

const breaker = (id, instructions, r1, r2) => ({ id, type: 'noul', yes: 'flags', instructions, rewordings: [r1, r2] });

const twin = (id, instructions, r1, r2) => ({ id, type: 'noul', instructions, rewordings: [r1, r2] });

const check = (id, rule, variant, type, extra, instructions, r1, r2, flags, fine) => ({
  id, rule, variant, type, ...extra, instructions, rewordings: [r1, r2], notes: { flags, fine },
});

const CONTENT = {
  schema: 1,
  provisional: { slugs: 'S-1', questions: 'S-2', thresholds: 'D-3' },
  models: JUDGE_MODELS,
  thresholds: { yes: 0.8, no: 0.2, confidence: 0.8, good: 2, poor: 1, choiceConfidence: 0.8 },
  scale: { min: 0, max: 3 },
  media: { website: 'a website', app: 'an app screen', ad: 'an ad', poster: 'a poster', other: 'a design' },
  breakers: [
    breaker('overlap', 'Do any elements overlap so that content is hidden?',
      'Is any content covered by another element that sits on top of it?',
      "Does one element hide part of another element's content?"),
    breaker('unreadable', 'Is any important text hard to read against its background?',
      'Does any important text blend into the background behind it?',
      'Would a reader struggle to make out any important text on its background?'),
    breaker('clash', 'Do any colours clash?',
      'Do any colours in the design fight with each other?',
      'Is there a pair of colours that looks jarring together?'),
    breaker('broken', 'Does the layout look broken or unfinished?',
      'Does the layout look like something went wrong or was left half done?',
      'Does the design look like a draft with broken or missing parts?'),
  ],
  main: [
    {
      id: 'calm', type: 'score', group: 'impression',
      instructions: 'How calm and uncluttered is the layout?',
      criteria: ['Dense, with many competing blocks', 'Busy', 'Mostly orderly', 'Generous space, with few clearly grouped elements'],
    },
    {
      id: 'typicality', type: 'score', group: 'impression', requires: 'category',
      instructions: 'How closely does the layout follow the familiar pattern of <medium> in this category?',
      criteria: ['Unrecognisable for the category', 'Somewhat unusual', 'Typical', 'Follows the familiar layout'],
    },
    {
      id: 'structure', type: 'score', group: 'facet',
      instructions: 'How clear and orderly is the structure?',
      criteria: ['No visible structure', 'Some grouping, much scattered', 'Mostly on a grid', 'Clear grid, elements obviously grouped'],
      rewordings: ['How easy is it to see an orderly structure in the layout?', 'How clearly are the elements organised into an ordered structure?'],
      twin: twin('structure_twin', 'Does the layout look too dense?', 'Does the layout look overcrowded?', 'Are the elements packed too tightly together?'),
    },
    {
      id: 'engagement', type: 'score', group: 'facet',
      instructions: 'How visually engaging is the design?',
      criteria: ['Monotonous, nothing draws the eye', 'Plain', 'One or two engaging elements', 'Varied and engaging without clutter'],
      rewordings: ['How much visual interest does the design offer?', 'How strongly does the design hold the eye?'],
      twin: twin('engagement_twin', 'Does the design look generic or boring?', 'Does the design look bland or dull?', 'Does the design look like a stock template with little character?'),
    },
    {
      id: 'colour', type: 'score', group: 'facet',
      instructions: 'How well do the colours work together and fit the intended mood?',
      criteria: ['Clash or fight the mood', 'Acceptable but flat', 'Harmonious', 'Harmonious and clearly express the mood'],
      rewordings: ['How well do the colours suit each other and the intended mood?', 'How harmonious is the colour scheme, and how well does it carry the intended mood?'],
      twin: twin('colour_twin', 'Do the colours look mismatched?', 'Do the colours look like they belong to different palettes?', 'Do any of the colours look out of place next to the others?'),
    },
    {
      id: 'craft', type: 'score', group: 'facet',
      instructions: 'How carefully crafted do the details look?',
      criteria: ['Rough: uneven spacing, mixed type styles', 'A few visible slips', 'Neat', 'Polished, every detail consistent'],
      rewordings: ['How much care shows in the details?', 'How polished do the small details look?'],
      twin: twin('craft_twin', 'Does the design lack a clear concept?', 'Is the design missing a clear guiding idea?', 'Does the design look thrown together instead of built around one idea?'),
    },
    {
      id: 'proximity', type: 'noul', group: 'gestalt',
      instructions: 'Are related elements placed closer to each other than to unrelated ones?',
      rewordings: ['Do elements that belong together sit nearer to each other than to the rest?', 'Do groups of related elements read as tight clusters with clear space around them?'],
      twin: twin('proximity_twin', 'Does any caption or label look closer to a neighbouring group than to its own?',
        'Does any caption or label seem to belong to the wrong group because of where it sits?',
        'Is any caption or label placed nearer to another group than to the one it describes?'),
    },
    {
      id: 'similarity', type: 'noul', group: 'gestalt',
      instructions: 'Do elements with the same role (buttons, headings, cards) look alike?',
      rewordings: ['Do buttons, headings and cards each share one look wherever they appear?', 'Are elements that do the same job styled the same way?'],
      twin: twin('similarity_twin', 'Do any two elements with the same role look different for no clear reason?',
        'Is there an element that looks unlike others with the same role, for no visible reason?',
        'Do any elements that do the same job differ in style with no apparent purpose?'),
    },
    {
      id: 'figure_ground', type: 'score', group: 'gestalt',
      instructions: 'How clearly do the main elements stand out from the background?',
      criteria: ['Elements blend into the background', 'Some are hard to separate', 'Clear, with minor ambiguity', 'Every element sits clearly on its background'],
      rewordings: ['How easy is it to tell the main elements from the background?', 'How distinctly do the main elements separate from what lies behind them?'],
      twin: twin('figure_ground_twin', 'Is it unclear what is foreground and what is background anywhere?',
        'Is there any place where foreground and background are hard to tell apart?',
        'Does any element merge with the background so that its edge is lost?'),
    },
    {
      id: 'pragnanz', type: 'score', group: 'gestalt',
      instructions: 'How easily can the whole layout be grasped as one simple structure?',
      criteria: ['No overall structure', 'Structure only after study', 'Clear structure with a few stray elements', 'Grasped at a glance'],
      rewordings: ['How quickly does the overall structure of the layout become clear?', 'How readily does the layout read as a single simple arrangement?'],
      twin: twin('pragnanz_twin', 'Does the layout look like a collection of unrelated pieces?',
        'Does the layout look like separate parts with nothing tying them together?',
        'Do the parts of the layout look as if they came from different designs?'),
    },
    {
      id: 'focal_point', type: 'noul', group: 'gestalt',
      instructions: 'Does one element clearly stand out as the place to look first?',
      rewordings: ['Is there one element that the eye goes to first?', 'Is there a single clear starting point for the eye?'],
      twin: twin('focal_point_twin', 'Do several elements compete for attention?',
        'Are there several elements that pull the eye equally?',
        'Do multiple elements fight to be seen first?'),
    },
  ],
  checks: [
    check('aligned', 'B-10', null, 'noul', { yes: 'fine' },
      'Do the elements look aligned to a shared grid?',
      'Do the edges of the elements appear to line up with each other?',
      'Do the elements look like they sit on common alignment lines?',
      'loose alignment', 'the offsets are too small to see'),
    check('balance', 'B-7', null, 'choice', {
      criteria: {
        balanced: 'The weight is spread evenly around the centre',
        heavy_left: 'Most of the weight sits on the left',
        heavy_right: 'Most of the weight sits on the right',
        heavy_top: 'Most of the weight sits at the top',
        heavy_bottom: 'Most of the weight sits at the bottom',
        other: 'None of these describes it',
      },
      reading: { balanced: 'fine' },
      sides: { left: 'heavy_left', right: 'heavy_right', top: 'heavy_top', bottom: 'heavy_bottom' },
      companion: {
        id: 'balance_applies', type: 'noul',
        instructions: 'Is the visual weight either evenly spread or clearly heavier on one side (left, right, top or bottom)?',
      },
    },
    'How is the visual weight spread?',
    'Where does the visual weight of the design sit?',
    'How is the visual mass distributed across the design?',
    'unbalanced', 'deliberate asymmetry'),
    check('levels_apart', 'B-5', 'close', 'noul', { yes: 'fine' },
      'Can you tell the heading levels apart at a glance?',
      'Is it clear at a glance which text is a heading and which is a level below it?',
      'Do the different levels of text look clearly different in size?',
      'the levels do not read as two', null),
    check('grouping', 'B-6', null, 'noul', { yes: 'fine' },
      'Is it obvious which caption or label belongs to which group?',
      'Is it clear at a glance which group each caption or label belongs to?',
      'Can you tell right away which items each caption or label goes with?',
      'weak grouping', 'the groups read fine'),
    check('colour_clash', 'B-8', null, 'noul', { yes: 'flags' },
      'Do any colours clash?',
      'Do any colours in the design fight with each other?',
      'Is there a pair of colours that looks jarring together?',
      'a clash', 'an unusual palette that works'),
    check('one_set', 'B-9', 'many', 'noul', { yes: 'fine' },
      'Do the buttons and cards look like one consistent set?',
      'Do the buttons and cards look like they belong to the same family?',
      'Do the buttons and cards share one visual style?',
      'style drift', 'the variety looks deliberate'),
  ],
};

/** The versioned question set: the content and its derived `version`. Deeply frozen. */
export const QUESTION_SET = deepFreeze({ version: questionSetVersion(CONTENT), ...structuredClone(CONTENT) });

// SRS-24 FR-4, FR-5.1: the questions that follow up on a finding. Their own version, part of the cache key only,
// never of a judgement key: it is deliberately outside CONTENT, so tuning them brings back nothing that was closed.
// `problems`: the rule, or a variant of SRS-24 Appendix A, in plain words and without numbers. The levels are read
// to the nearest one (FR-4.4); the confidence is not used.
const FOLLOW_UP_CONTENT = {
  schema: 1,
  impact: {
    instructions: 'How noticeable is this to someone looking at the design for the first time: <problem>?',
    criteria: ['Not visible', 'Visible only when you look for it', 'Noticeable at a normal look', 'One of the first things you see'],
    thresholds: { high: 2.5, medium: 1.5 },
    never: ['B-4', 'Q-9', 'B-10T'],
    problems: {
      'B-1': 'content that sits off the centre of its box',
      'B-2': 'edges that almost line up but are slightly off',
      'B-3': 'uneven gaps between neighbours',
      'B-5': 'text sizes that are too close to read as different levels',
      'B-5/cpl': 'lines of text that are too long or too short to read comfortably',
      'B-5/lh': 'lines of text that are set too tight or too loose',
      'B-6': 'related items that sit further apart than unrelated ones',
      'B-7': 'visual weight that leans to one side',
      'B-8': 'colours that clash or sit awkwardly close to each other',
      'B-9': 'colours, sizes or corners that are almost the same but differ slightly',
      'B-9/many': 'a patchwork of many different colours or line styles',
      'B-9/grid': 'spacing that is slightly out of step with the rest',
      'B-9/icons': 'icons that differ in size or line weight',
      'B-10': 'edges that sit on many different lines instead of a few shared ones',
      'B-11': 'copies of the same part that differ from each other',
      'Q-1': 'parts that sit at different distances from the side edges',
      'Q-1/centre': 'a part that has slipped to one side of the centre',
      'Q-2': 'content that sits very close to the edge of its box',
      'Q-3': 'far more empty space on one side of the content than on the other',
      'Q-4': 'irregular vertical gaps between the parts of a column',
      'Q-5': 'neighbours that almost touch',
      'Q-6': 'text that sticks out of its box or runs over other text',
      'Q-7': 'a box that looks emptier than its matching neighbours',
      'Q-8': 'cards with different inner paddings',
      'Q-10': 'an inner rounded corner that sits unevenly inside an outer one',
    },
  },
};

/** The versioned follow-up set: the content and its own `version`. Deeply frozen. */
export const FOLLOW_UP_SET = deepFreeze({ version: `f${questionSetVersion(FOLLOW_UP_CONTENT)}`, ...structuredClone(FOLLOW_UP_CONTENT) });

/** A flat list of every question, in stage order. `confirm`: can J-4 ask it again (FR-8.1). */
export function allQuestions(set = QUESTION_SET) {
  const out = [];
  const add = (stage, role, q, confirm) => {
    const e = { id: q.id, stage, role, type: q.type, instructions: q.instructions, confirm };
    if (q.criteria) e.criteria = q.criteria;
    if (q.rewordings) e.rewordings = q.rewordings;
    out.push(e);
  };
  for (const q of set.breakers) add('J-1', 'breaker', q, true);
  for (const q of set.main) {
    add('J-2', 'main', q, !!q.twin);
    if (q.twin) add('J-2', 'twin', q.twin, true);
  }
  for (const q of set.checks) {
    add('J-3', 'check', q, true);
    if (q.companion) add('J-3', 'companion', q.companion, false);
  }
  return out;
}
