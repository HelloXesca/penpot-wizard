// SRS-24 FR-6.1, FR-7.2, Appendix A: why a finding matters, one fixed sentence per lint rule and per Opinion
// rule, for the user's card and the agent's lint blocks. Pure data and lookups.
import { FOLLOW_UP_SET } from './judgeQuestions';

export const EFFECT_MAX_CHARS = 90;

export const LINT_EFFECTS = {
  'B-1': 'It looks like a mistake, most of all in buttons and icons.',
  'B-2': 'The line looks slightly off, even when people cannot say why.',
  'B-3': 'The row or column looks slightly off, which reads as a mistake.',
  'B-4': 'Some people cannot read this text, above all in sunlight or with low vision.',
  'B-5': 'The sizes do not read as clear levels, so headings are harder to spot.',
  'B-6': 'People connect a label or item with the wrong neighbour.',
  'B-7': 'The eye is pulled to one side and the rest looks empty.',
  'B-8': 'The colours compete, and attention goes to the wrong place.',
  'B-9': 'The same thing looks slightly different each time, which reads as careless.',
  'B-10': 'Without shared lines the layout looks scattered and is slower to scan.',
  'B-11': 'One copy stands out for no reason, so people look for a meaning.',
  'B-10T': 'The main subject may feel less lively in the frame.',
  'Q-1': 'The content edge jumps from part to part, so the layout looks untidy.',
  'Q-2': 'The content looks cramped, or as if it was cut off.',
  'Q-3': 'The box looks unfinished, as if something is missing.',
  'Q-4': 'Without a steady rhythm, sections are harder to tell apart.',
  'Q-5': 'Items seem to touch, so they are harder to read and to tap.',
  'Q-6': 'Words are cut or overlap, so people miss information.',
  'Q-7': 'One item looks broken or unfinished next to the others.',
  'Q-8': 'Cards look inconsistent next to each other.',
  'Q-9': 'People tap the wrong thing or have to zoom in to read.',
  'Q-10': 'The corner looks uneven, because the gap changes around the curve.',
  'Q-11': 'People cannot see where one card ends and the next card or area begins.',
  'Q-12': 'The text looks cramped or cut off, so it is harder to read.',
  'R-1': 'When the library colour changes, this layer keeps the old one.',
  'R-3': 'When the component changes, this copy stays as it is.',
  'R-4': 'Each change has to be made in every copy by hand, so the copies drift apart.',
  'R-5': 'Later changes to the component do not reach it.',
  'R-2': 'It is close to a library style but not equal, so texts look uneven.',
  'R-6': 'When the token changes, this value stays behind.',
  // SRS-25 FR-6.8
  'H-1': 'People and agents look in one place, miss it there, and build it again.',
  'H-2': 'People look in the other folder and do not find it.',
  'H-3': 'People cannot find it by its name, so they build it again.',
  'H-4': 'Some people use one and some the other, so the design drifts apart.',
  'H-5': 'People draw the missing state by hand, each time a little differently.',
  'H-6': 'What uses this token can get a wrong value, or none.',
  'H-7': 'Items that nobody uses make the right one harder to find.',
  'H-8': 'Text in these colours is hard to read wherever the pair is used.',
  'H-9': 'People have to guess when and how to use it.',
  'H-10': 'Copies may no longer follow the component.',
};

/** Appendix A, the J: rows: the effect of an Opinion rule. */
export const OPINION_EFFECTS = {
  'J:proximity': 'People connect items with the wrong neighbour.',
  'J:structure': 'People cannot see how the content is organised.',
  'J:pragnanz': 'People need longer to understand what the page offers.',
  'J:focal_point': 'The main message or action is easy to miss.',
  'J:unreadable': 'People miss important text or give up reading.',
  'J:figure_ground': 'People overlook elements that they need.',
  'J:clash': 'The colours tire the eye and distract from the content.',
  'J:colour': 'The design does not feel like one brand or one mood.',
  'J:similarity': 'People cannot tell what is clickable or what matters most.',
  'J:overlap': 'People cannot see or use what is covered.',
  'J:broken': 'People may think that the page did not load properly, and trust it less.',
  'J:engagement': 'The design is easy to forget and looks like any other.',
  'J:craft': 'Small slips make the whole product look less trustworthy.',
  'J:placeholder': 'People see that the design is not ready, and miss the real message.',
  'J:cut_off': 'People miss what is cut, and it looks like a mistake.',
  'J:uneven': 'The weakest part lowers the impression of the whole screen.',
  'J:main_action': 'People do not know what to do next.',
  'J:stray': 'It looks like a mistake and draws attention for no reason.',
  'J:stretched': 'People and products look wrong, which reads as careless.',
};

/** SRS-24 Appendix C.2: What and Try of the finding questions. `uneven` has no Try of its own: its cause or the general advice gives it. */
export const FINDING_QUESTION_TEXT = {
  placeholder: { what: 'Filler text or an empty image box is still there', fix: 'Replace it with real content' },
  cut_off: { what: 'A text or picture is cut off by its box', fix: 'Make the box larger or the content smaller' },
  uneven: { what: 'One part looks less finished than the rest' },
  main_action: {
    several_compete: { what: 'Several actions look equally important', fix: 'Keep one main button and calm the others' },
    hard_to_find: { what: 'The main action is hard to find', fix: 'Make the main action larger or stronger in colour' },
  },
  stray: { what: 'Something looks left behind by accident', fix: 'Delete it, or move it to where it belongs' },
  stretched: { what: 'A picture looks stretched or squashed', fix: 'Restore its proportions and crop it instead' },
};

/** `{ what, fix? }` of a finding question, or null. `option`: the answer of `main_action`. */
export function findingText(question, option) {
  if (!Object.hasOwn(FINDING_QUESTION_TEXT, question)) return null;
  const row = FINDING_QUESTION_TEXT[question];
  if (row.what) return row;
  return Object.hasOwn(row, option) ? row[option] : null;
}

/** SRS-24 Appendix B, the Try column: what to try per cause. No final full stop: the card adds it. */
export const CAUSE_ADVICE = {
  overlap: { text_covered: 'Move one of them, or bring the text to the front', parts_collide: 'Give them room, or put them in one layout' },
  unreadable: { low_contrast: 'Use a darker or lighter text colour', busy_background: 'Put a plain or dimmed area behind the text' },
  clash: { two_strong: 'Keep one strong colour and calm the other', odd_one: 'Replace it with one from the palette', vibrating: 'Use a neutral colour for one of them' },
  broken: { out_of_place: 'Move them back to their group', overflow: 'Make the box fit the content' },
  structure: {
    no_grid: 'Line them up on common columns', no_groups: 'Group related parts and separate the groups',
    tight_gaps: 'Give each group more room', too_much_text: 'Shorten it, or split it into sections',
  },
  engagement: {
    no_visual: 'Add one strong visual that fits the content', flat_type: 'Make the main heading clearly larger or bolder',
    no_accent: 'Use one accent colour for the main action',
  },
  colour: {
    too_many_colours: 'Keep one or two main colours and neutrals', wrong_mood: 'Choose a palette that fits the intended mood',
    flat_palette: 'Add contrast between the levels',
  },
  craft: {
    spacing_slips: 'Use the same paddings and gaps for the same parts', mixed_type: 'Use a few text styles throughout',
    mixed_shapes: 'Use one corner radius, line width and icon set', no_shared_idea: 'Choose one style and apply it to every part',
  },
  proximity: {
    heading: 'Move the heading closer to its section', caption: 'Move it closer to its item, and add space before the next',
    groups_merge: 'Add space between the groups', group_split: 'Reduce the space inside the group',
  },
  similarity: { buttons: 'Use one button style per kind', cards: 'Use one card style', text_levels: 'Use one text style per level' },
  figure_ground: {
    weak_contrast: 'Increase the difference in colour or lightness', busy_background: 'Simplify or dim the background',
    no_edges: 'Add a fill, a border or a shadow',
  },
  pragnanz: {
    mixed_layouts: 'Use one layout pattern for similar sections', stray_parts: 'Connect them to a group or remove them',
    no_order: 'Order the parts from most to least important',
  },
  focal_point: {
    texts: 'Make one heading clearly larger or bolder', buttons: 'Keep one main button and calm the others',
    images: 'Make the pictures smaller or calmer', colours: 'Keep the strongest colour for one element',
  },
  uneven: { loose_spacing: 'Use the spacing of the other parts', other_style: 'Apply the style of the rest' },
};

/** SRS-24 Appendix B.1: what to try while the cause is unclear. True whatever the cause is. No final full stop. */
export const GENERAL_ADVICE = {
  overlap: 'Move the parts apart until nothing is covered',
  unreadable: 'Give the important text more contrast, more size or a plainer background',
  clash: 'Use fewer strong colours next to each other',
  broken: 'Put each part back in its place and make its box fit',
  structure: 'Group related parts and line the groups up',
  engagement: 'Give the screen one strong element: a visual, a heading or an accent colour',
  colour: 'Use a palette that fits the mood, with clear contrast between its levels',
  craft: 'Use the same spacing, text styles and shapes throughout',
  proximity: 'Put related items closer together and unrelated ones further apart',
  similarity: 'Give elements with the same role the same look',
  figure_ground: 'Make the main elements stand out more from the background',
  pragnanz: 'Arrange the parts into one simple layout',
  focal_point: 'Make one element clearly stronger than the rest',
  uneven: 'Finish that part like the rest of the screen',
};
export const GENERAL_ADVICE_MAX_CHARS = 80;
export const generalAdvice = (question) => (Object.hasOwn(GENERAL_ADVICE, question) ? GENERAL_ADVICE[question] : null);

/** `{ what, fix }` of a known cause, or null. The What has one source: the versioned data, since it goes to the model. */
export function causeText(question, cause) {
  if (!Object.hasOwn(CAUSE_ADVICE, question) || !Object.hasOwn(CAUSE_ADVICE[question], cause ?? '')) return null;
  const what = FOLLOW_UP_SET.questions[question]?.causes?.[cause];
  return what ? { what, fix: CAUSE_ADVICE[question][cause] } : null;
}

const isNum = Number.isFinite;

// A finding carries no `variant` field, so each variant is read from the `measured` its rule writes
// (src/plugin/beautyRules/). The first row that matches wins over the rule's own effect.
export const VARIANT_EFFECTS = {
  'B-5': [
    { variant: 'cpl', is: (m) => isNum(m.cpl), effect: 'The eye loses its place between lines that are too long or too short.' },
    { variant: 'lh', is: (m) => isNum(m.lineHeight), effect: 'Lines are too tight or too loose to follow comfortably.' },
  ],
  'B-9': [
    // counts are numbers; two near values are arrays
    { variant: 'many', is: (m) => isNum(m.colours) || isNum(m.strokes), effect: 'So many different values make the design look like a patchwork.' },
    { variant: 'grid', is: (m) => isNum(m.grid), effect: 'The spacing does not fit the rest, so parts look slightly out of step.' },
    { variant: 'icons', is: (m) => Array.isArray(m.sizes) || Array.isArray(m.strokes), effect: 'The icons look as if they came from different sets.' },
  ],
  'Q-1': [
    { variant: 'centre', is: (m) => m.kind === 'centre', effect: 'The part looks as if it slipped to one side.' },
  ],
};

const variantRow = (finding) => VARIANT_EFFECTS[finding?.rule]?.find((v) => v.is(finding.measured ?? {}));

/** The variant of Appendix A a finding is, or null. */
export const variantOf = (finding) => variantRow(finding)?.variant ?? null;

/** The effect of a finding, or '' when its rule has none. */
export function effectOf(finding) {
  const rule = finding?.rule;
  return variantRow(finding)?.effect ?? LINT_EFFECTS[rule] ?? OPINION_EFFECTS[rule] ?? '';
}

/** SRS-24 FR-6.4: the impact in words, on the card and in the agent's blocks. */
export const IMPACT_TEXT = {
  high: 'High, one of the first things you see',
  medium: 'Medium, noticeable at a normal look',
  low: 'Low, visible only when you look for it',
};
