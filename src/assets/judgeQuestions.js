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
// table) changes `version`, which is in the cache key. A judgement key holds the version of its own
// question (SRS-24 FR-9.10, questionVersion below). Update the pinned value in
// src/assets/__tests__/judgeQuestions.test.js on purpose.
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

// SRS-24 FR-9.2, FR-9.12: `stops` ends the run on a clear yes; `criteria` tells the model what a yes and a no mean.
const breaker = (id, stops, instructions, r1, r2, yesWhen, noWhen) =>
  ({ id, type: 'noul', yes: 'flags', stops, instructions, rewordings: [r1, r2], criteria: { true: yesWhen, false: noWhen } });
const finding = (id, instructions, r1, r2, yesWhen, noWhen) =>
  ({ id, type: 'noul', yes: 'flags', instructions, rewordings: [r1, r2], criteria: { true: yesWhen, false: noWhen } });
const look = (id, instructions, yesWhen, noWhen) => ({ id, type: 'noul', instructions, criteria: { true: yesWhen, false: noWhen } });
const seen = (id, group, instructions, yesWhen, noWhen) => ({ ...look(id, instructions, yesWhen, noWhen), group });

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
    breaker('overlap', true, 'Do any elements overlap so that content is hidden?',
      'Is any content covered by another element that sits on top of it?',
      "Does one element hide part of another element's content?",
      'Part of a text, picture or control is covered by something else, so it is hard to read or use.',
      'Nothing covers anything, or things overlap on purpose and stay readable, such as text on a photo, a badge on a card or a dialog over dimmed content.'),
    breaker('unreadable', true, 'Is any important text hard to read against its background?',
      'Does any important text blend into the background behind it?',
      'Would a reader struggle to make out any important text on its background?',
      'A heading, label, button text or paragraph takes effort to read, because its colour is close to what lies behind it or the background is busy.',
      'All important text is easy to read. Faint decoration, disabled controls and hint text in fields are fine.'),
    breaker('clash', false, 'Do any colours clash?',
      'Do any colours in the design fight with each other?',
      'Is there a pair of colours that looks jarring together?',
      'Colours next to each other look harsh or fight for attention, such as strong red text on strong blue.',
      'The colours are calm, or bold in a way that looks planned, such as one strong accent colour.'),
    breaker('broken', true, 'Does the layout look broken?',
      'Does the layout look like something went wrong?',
      'Does any part of the layout look as if it failed to display properly?',
      'Parts lie on top of each other in a heap, sit far from where their group is, or spill outside their box, as if the layout failed.',
      'Every part sits in a sensible place. Empty image boxes, filler text, a plain or unfinished area and a draft look are fine here.'),
  ],
  // SRS-24 FR-9, Appendix C: the first-look questions, asked with the breakers. The texts are the SRS's, character for
  // character (judgeQuestions.appendixC.test.js).
  firstLook: {
    context: 'The picture is a still image of a design made in a design tool. Judge what each part is meant to be from how it looks. Reading labels to recognise a part is fine.',
    cutContext: 'The picture shows the top part of a longer page.',
    findings: [
      finding('placeholder', 'Does the design show placeholder content, such as filler text or empty image boxes?',
        'Is any text or picture in the design a stand-in for real content?',
        'Does any part of the design still hold dummy text or a blank picture frame?',
        'Lorem ipsum, text such as "Title here", grey boxes with a picture icon or empty frames stand where real content belongs.',
        'All text and pictures say something specific. Hint text in form fields and loading states are fine.'),
      finding('cut_off', 'Is any text or picture cut off by the edge of its box?',
        'Is part of any text or picture clipped by the box that holds it?',
        'Does any text or picture end abruptly because its box is too small for it?',
        'A word, a line or a picture stops in the middle at the edge of its box, so something is lost.',
        'Everything is shown in full, a photo is cropped in a natural way, or a row of cards runs off the side to show that it scrolls.'),
      finding('uneven', 'Does one part of the design look clearly less finished than the rest?',
        'Is there one area that looks rougher than the rest of the design?',
        'Does one section stand out as less polished than the others?',
        'One area has rougher spacing or plainer styling than the areas around it, as if work on it stopped early.',
        'All areas show the same level of care, also when all are equally simple.'),
      {
        id: 'main_action', type: 'choice', instructions: 'Which of these describes the actions on this screen?',
        second: { id: 'main_action_b', instructions: 'How would you describe the things people can do on this screen?' },
        criteria: {
          one_clear: 'One action clearly stands out by size, colour or position',
          several_compete: 'Two or more actions look equally strong, so it is unclear which one comes first',
          hard_to_find: 'There is a main action, but it looks like ordinary text, is very small or sits far from the content',
          many_by_design: 'A working screen with several everyday actions and no single main one, such as a dashboard, a list, settings or an editor',
          none_needed: 'The screen is only to read or look at, such as an article, a gallery or a poster',
          other: 'None of these describes it',
        },
        flags: ['several_compete', 'hard_to_find'],
      },
      finding('stray', 'Is there an element that looks left behind by accident, such as a stray shape or a duplicated item?',
        'Does any shape or item look like a leftover from an earlier draft?',
        'Does anything on the screen look as if it was placed there by mistake?',
        'A shape, line, text or copy sits somewhere without a purpose, such as a lone rectangle in a margin.',
        'Every element has a role, including shapes that decorate the background in a planned way.'),
      finding('stretched', 'Does any picture look stretched or squashed?',
        'Does any photo or image look distorted in width or height?',
        'Do the things shown in any picture look unnaturally wide or narrow?',
        'People, products, logos or round things look too wide or too narrow.',
        'Pictures keep their natural proportions, or the design has no pictures.'),
    ],
    picture: [
      look('blank', 'Is the picture almost empty, with very little content to judge?',
        'The picture is one plain colour, or holds only a few tiny elements.',
        'There is enough to judge, even if the design is minimal with wide empty space.'),
      look('wireframe', 'Is this a wireframe or low-detail sketch instead of a finished design?',
        'Grey boxes, outlines and simple labels stand for the content everywhere, without real colours or pictures.',
        'The design uses real colours, type and pictures, even if a few parts are unfinished.'),
      {
        id: 'screen_kind', type: 'choice', instructions: 'What kind of screen is this?',
        criteria: {
          landing: 'A page that presents a product, service or offer and wants to convince',
          listing: 'A list, feed, shop grid or search result with similar items',
          form: 'A screen whose main part is to fill in or set, such as sign-in, checkout or settings',
          dashboard: 'An overview with figures, charts or status for regular work',
          detail: 'One product, person or article shown in full',
          message: 'Mostly one message, such as an empty, error, success or welcome state',
          promo: 'An ad, poster, banner or social media post: one message to take in at a glance',
          tool: 'A working screen around one large canvas, map, player, calendar or conversation',
          collection: 'Several screens side by side, or a sheet of loose components',
          other: 'None of these describes it',
        },
      },
    ],
    inventory: [
      seen('has_screen', 'Page parts', 'Does the picture show one complete screen or page?',
        'One page, app screen, ad or poster fills the picture.',
        'It shows several screens side by side, a loose set of parts, or a fragment of a screen.'),
      seen('has_header', 'Page parts', 'Is there a header bar at the top?',
        'A strip along the top holds things such as a logo, a title, a menu or an account icon.',
        'The content starts right away, or the top holds only a large title or picture.'),
      seen('has_navigation', 'Page parts', 'Is there navigation to other pages or views?',
        'A menu, a bottom bar, breadcrumbs, a side menu or a menu icon that opens one lets people move elsewhere.',
        'The only links belong to the content itself or sit in the footer.'),
      seen('has_tabs', 'Page parts', 'Are there tabs or a segmented switch?',
        'A row of short labels sits side by side, one of them marked as active.',
        'The only rows of labels are a main menu or buttons.'),
      seen('has_sidebar', 'Page parts', 'Is there a side column next to the main content?',
        'A narrower column at the left or right holds a menu, filters or extra information.',
        'The main content takes the full width, or the columns are equal parts of it.'),
      seen('has_hero', 'Page parts', 'Does the screen open with a large area that presents its main message?',
        'A large opening area has a big heading, a picture or both.',
        'The screen opens with ordinary content, such as a form, a list or a small title.'),
      seen('has_areas', 'Page parts', 'Is the content divided into separate areas?',
        'Large areas are set apart from each other by background, lines or wide space.',
        'Everything reads as one single area.'),
      seen('has_footer', 'Page parts', 'Is there a footer?',
        'A closing strip at the bottom holds links, contact details or legal text.',
        'The screen ends with ordinary content or with a bottom navigation bar.'),
      seen('has_card', 'Containers', 'Is there a card?',
        'A box with its own background, border or shadow holds a few things that belong together, such as a picture, a title and a text.',
        'Things lie directly on the page, or the only boxes are buttons, fields and whole page areas.'),
      seen('has_list', 'Containers', 'Is there a list or grid of similar items?',
        'Items of the same build repeat below or beside each other, such as products, messages or search results.',
        'Every part of the screen is one of a kind. Repeating menu entries, tabs and form fields are fine here.'),
      seen('has_table', 'Containers', 'Is there a table?',
        'Values line up in rows and columns, usually with column titles.',
        'Cards or pictures are only arranged in a grid.'),
      seen('has_dialog', 'Containers', 'Is there a dialog or pop-up on top of the screen?',
        'A window, sheet or menu lies over the content, often with dimmed content behind it.',
        'Everything belongs to the same level of the page.'),
      seen('has_button', 'Actions', 'Is there a button?',
        'A filled or outlined box or pill with a short action label, such as "Save" or "Next", looks made to be pressed.',
        'The only things to press are text links and bare icons, or the only boxes are fields, cards and small status labels.'),
      seen('has_cta', 'Actions', 'Is there a call to action?',
        'A button or prominent link asks for the main thing this screen wants people to do, such as "Buy now", "Sign up", "Send" or "Save".',
        'Every button or link is a minor one, such as close, back, filter or menu.'),
      seen('has_link', 'Actions', 'Is there a text link?',
        'Text without a box around it looks made to be pressed, because of its colour, an underline or an arrow.',
        'Everything to press has a box around it or is a bare icon.'),
      seen('has_icon_button', 'Actions', 'Is there an icon that works as a button?',
        'An icon without a label looks made to be pressed, such as a close, menu or heart icon.',
        'Every icon sits next to a label or only decorates, or there are no icons.'),
      seen('has_field', 'Inputs', 'Is there a form field to type in?',
        'A box is there to type in, empty or with greyed hint text, usually with a label above or inside it.',
        'The only boxes are buttons, cards and tags.'),
      seen('has_search', 'Inputs', 'Is there a search box?',
        'A field has a magnifier icon or a text such as "Search".',
        'The only fields ask for other things, or there is no field.'),
      seen('has_selector', 'Inputs', 'Is there a control to choose or switch something?',
        'A checkbox, radio button, switch, slider, date picker or drop-down list is there.',
        'People can only press buttons or type.'),
      seen('has_heading', 'Content', 'Is there a heading?',
        'A text stands out by size or weight and names what follows.',
        'All text has about the same size and weight.'),
      seen('has_text', 'Content', 'Is there a paragraph of text?',
        'Whole sentences are there to be read.',
        'There are only labels, headings and single words.'),
      seen('has_picture', 'Content', 'Is there a photo or an illustration?',
        'A photo, drawing or product picture is part of the content or the background.',
        'There are only icons, logos, charts and plain shapes.'),
      seen('has_text_on_picture', 'Content', 'Is text placed on top of a photo or illustration?',
        'A heading, label or paragraph lies over a picture.',
        'All text sits on plain backgrounds.'),
      seen('has_icon', 'Content', 'Is there an icon?',
        'A small simple symbol stands for a thing or an action.',
        'The only graphics are photos, large drawings, logos and plain shapes.'),
      seen('has_logo', 'Content', 'Is there a logo?',
        'A brand mark or a brand name in its own lettering is there, usually near the top.',
        'No brand is shown, or its name is ordinary text.'),
      seen('has_chart', 'Content', 'Is there a chart?',
        'Bars, lines, a ring or a similar drawing shows data.',
        'Figures are only written as text or in a table.'),
      seen('has_stat', 'Content', 'Is there a large key figure?',
        'A figure is set much larger than its label, such as "1,284" above "orders".',
        'All figures have the size of ordinary text, or there are no figures.'),
      seen('has_price', 'Content', 'Is a price shown?',
        'An amount of money with a currency stands next to something people can buy.',
        'Figures are dates, ratings, quantities or business results, or there are no figures.'),
      seen('has_avatar', 'Content', 'Is there a picture of a user?',
        'A small, usually round portrait or a circle with initials stands for a person or an account.',
        'People appear only in large photos, or there are no people.'),
      seen('has_media', 'Content', 'Is there a video or audio player?',
        'A picture has a play button, or playback controls are shown.',
        'All pictures are still photos and drawings.'),
      seen('has_map', 'Content', 'Is there a map?',
        'An area shows streets, land or location pins.',
        'Places are named in text only.'),
      seen('has_social_proof', 'Trust and response', 'Is there a rating, review or customer quote?',
        'Stars, a score, a quote with a name or a row of customer logos is there.',
        'All content comes from the brand itself.'),
      seen('has_contact', 'Trust and response', 'Is there a web address, phone number or QR code?',
        'A web address, phone number, QR code or social media name is printed on the design.',
        'People can respond only through buttons and links.'),
      seen('has_event_details', 'Trust and response', 'Is the date, time or place of an event shown?',
        'A date, an hour or an address tells when or where something happens.',
        'Dates appear only as data, such as in a table, or there are no dates.'),
      seen('has_badge', 'Feedback', 'Is there a badge or status label?',
        'A tiny label, smaller than a button, sits on or next to another element and states a status, category or figure, such as "New".',
        'The only small boxes carry an action label, such as "Add" or "Filter".'),
      seen('has_notice', 'Feedback', 'Is there an alert or notice banner?',
        'A bar or box tells about an error, a success, a warning or news.',
        'All text is ordinary content, including chat messages.'),
      seen('has_progress', 'Feedback', 'Is there a sign of progress or loading?',
        'A progress bar, a row of numbered steps or a spinner is there.',
        'The screen shows a single step. Grey boxes that stand for missing pictures or text are fine here.'),
      seen('has_device_frame', 'Presentation', 'Is the design shown inside a phone or browser frame?',
        'A phone outline or a browser bar surrounds the design.',
        'The design fills the picture by itself.'),
      seen('has_decoration', 'Presentation', 'Are there decorative shapes?',
        'Loose blobs, circles, waves or patterns lie behind or beside the content, only for looks.',
        'Every shape is a card, a button, a picture, a line between parts or a plain coloured area.'),
    ],
  },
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

/**
 * SRS-24 FR-9.10: a version per question that has a judgement key (breakers, main questions with their twin, finding
 * questions): the models, the thresholds, the scale and the question's own content. So a new wording brings back only
 * what was closed for that question; a new slug or threshold still changes every key.
 */
export function questionVersions(content) {
  const rows = [...content.breakers, ...content.main.filter((q) => q.twin), ...content.firstLook.findings];
  return Object.fromEntries(rows.map((q) =>
    [q.id, 'q' + fnv1a36(JSON.stringify([content.schema, content.models, content.thresholds, content.scale, q]))]));
}

export const QUESTION_VERSIONS = deepFreeze(questionVersions(CONTENT));

/** The version a judgement key holds; the set's version for an id without one. */
export const questionVersion = (id) => (Object.hasOwn(QUESTION_VERSIONS, id) ? QUESTION_VERSIONS[id] : QUESTION_SET.version);

/**
 * SRS-24 FR-9.8, D-15: both readings of `main_action` need at least this confidence for a Hint. Provisional until the
 * test on real designs (S-2). Deliberately NOT in CONTENT.thresholds: the thresholds are in the version of every
 * question (questionVersions), so adding it there would bring back everything the user closed.
 */
export const WEAK_CHOICE_CONFIDENCE = 0.5;

// SRS-24 FR-2 to FR-5: the questions that follow up on a finding. Their own version, part of the cache key only,
// never of a judgement key: it is deliberately outside CONTENT, so tuning them brings back nothing that was closed.
// `problems`: the rule, or a variant of SRS-24 Appendix A, in plain words and without numbers. The levels are read
// to the nearest one (FR-4.4); the confidence is not used.
const FOLLOW_UP_CONTENT = {
  schema: 1,
  impact: {
    instructions: 'How noticeable is this to someone looking at the design for the first time: <problem>?',
    criteria: ['Not visible', 'Visible only when you look for it', 'Noticeable at a normal look', 'One of the first things you see'],
    thresholds: { high: 2.5, medium: 1.5 },
    never: ['B-4', 'Q-9', 'B-10T', 'R-1', 'R-2', 'R-3', 'R-4', 'R-5', 'R-6', 'H-1', 'H-2', 'H-3', 'H-4', 'H-5', 'H-6', 'H-7', 'H-8', 'H-9', 'H-10'],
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
      'Q-11': 'a card that merges with the area or card next to it',
      'Q-12': 'text that sits right on the edge of its card or box',
    },
  },
  // SRS-24 FR-2, FR-3: cause and place, asked about a problem after the SRS-16 stages (stage J-5). `now`, `then`: the
  // problem as the "if" of a question; `problem`: the problem in the impact question and in the second place wording.
  // `causes`: SRS-24 Appendix B, character for character (judgeQuestions.appendixB.test.js); `other` is added by the code.
  context: {
    marked: 'Numbered tags and thin outlines were added on top of the picture to name parts of it. They are labels for these questions and no part of the design.',
    zoom: 'The picture shows one part of a larger design, with a little of what is around it.',
  },
  cause: { first: 'If <now>, what is the main reason?', second: 'What would best explain it if <then>?', other: 'None of these describes it' },
  place: {
    first: 'If <now>, where in the picture is it mostly?', second: 'Point to the marked part with this problem: <problem>.',
    part: 'The part marked <n>', whole: 'The whole of it', other: 'None of these',
  },
  limits: { problems: 3, marks: 8, minMarkPx: 16 },
  questions: {
    overlap: { now: 'content looks hidden', then: 'content looked hidden', problem: 'content that is hidden by something on top of it',
      causes: {
        text_covered: 'A text is covered by something on top of it',
        parts_collide: 'Two parts run into each other',
      },
    },
    unreadable: { now: 'important text looks hard to read', then: 'important text looked hard to read', problem: 'important text that is hard to read',
      causes: {
        low_contrast: 'The text and its background are too similar',
        busy_background: 'The text sits on a busy picture',
      },
    },
    clash: { now: 'the colours look like they clash', then: 'the colours clashed', problem: 'colours that clash',
      causes: {
        two_strong: 'Two strong colours compete',
        odd_one: 'One colour does not belong with the rest',
        vibrating: 'Coloured text or shapes flicker on a coloured background',
      },
    },
    broken: { now: 'the layout looks broken', then: 'the layout looked broken', problem: 'a layout that looks broken',
      causes: {
        out_of_place: 'Parts sit where they do not belong',
        overflow: 'Content runs out of its box',
      },
    },
    structure: { now: 'the structure looks unclear', then: 'the structure looked unclear', problem: 'an unclear structure',
      causes: {
        no_grid: 'Parts do not share a grid',
        no_groups: 'It is not clear what belongs together',
        tight_gaps: 'The gaps between parts are too small',
        too_much_text: 'There is too much text at once',
      },
    },
    engagement: { now: 'the design looks generic', then: 'the design looked generic', problem: 'a generic look',
      causes: {
        no_visual: 'There is no image or graphic of interest',
        flat_type: 'All text looks alike',
        no_accent: 'No colour draws attention',
      },
    },
    colour: { now: 'the colours look mismatched', then: 'the colours looked mismatched', problem: 'colours that look mismatched',
      causes: {
        too_many_colours: 'There are too many different colours',
        wrong_mood: 'The colours do not fit the mood',
        flat_palette: 'The colours are too alike to guide the eye',
      },
    },
    craft: { now: 'the details look rough', then: 'the details looked rough', problem: 'rough details',
      causes: {
        spacing_slips: 'Spacing differs in small ways',
        mixed_type: 'Text styles are mixed',
        mixed_shapes: 'Corners, lines or icons differ in style',
        no_shared_idea: 'Parts look as if they come from different designs',
      },
    },
    proximity: { now: 'related elements look separated', then: 'related elements looked separated', problem: 'related elements that sit apart',
      causes: {
        heading: 'A heading sits as close to the section above as to its own',
        caption: 'A caption or label sits closer to the next item than to its own',
        groups_merge: 'Two groups run together',
        group_split: 'One group is split apart',
      },
    },
    similarity: { now: 'elements with the same role look different', then: 'elements with the same role looked different', problem: 'elements with the same role that look different',
      causes: {
        buttons: 'Buttons of the same kind look different',
        cards: 'Cards of the same kind look different',
        text_levels: 'Headings of the same level look different',
      },
    },
    figure_ground: { now: 'the main elements look lost in the background', then: 'the main elements looked lost in the background', problem: 'main elements that blend into the background',
      causes: {
        weak_contrast: 'Elements and background are too similar',
        busy_background: 'The background is too busy',
        no_edges: 'The edges of parts are hard to see',
      },
    },
    pragnanz: { now: 'the layout looks like unrelated pieces', then: 'the layout looked like unrelated pieces', problem: 'a layout that reads as unrelated pieces',
      causes: {
        mixed_layouts: 'Sections follow different layouts',
        stray_parts: 'Some parts stand apart from the rest',
        no_order: 'There is no clear reading order',
      },
    },
    focal_point: { now: 'no element looks more important than the rest', then: 'no element looked more important than the rest', problem: 'a screen where no element stands out',
      causes: {
        texts: 'Several texts are equally strong',
        buttons: 'Several buttons are equally strong',
        images: 'Pictures compete with the main message',
        colours: 'Strong colours are used in many places',
      },
    },
    uneven: { now: 'one part looks less finished than the rest', then: 'one part looked less finished than the rest', problem: 'one part that looks less finished than the rest',
      causes: {
        loose_spacing: 'Its spacing is rougher than elsewhere',
        other_style: 'Its colours, corners or text styles differ from the rest',
      },
    },
    placeholder: { now: 'placeholder content looks left in the design', then: 'placeholder content looked left in the design', problem: 'placeholder content left in the design' },
    cut_off: { now: 'a text or picture looks cut off', then: 'a text or picture looked cut off', problem: 'a text or picture that is cut off by its box' },
    stray: { now: 'something looks left behind by accident', then: 'something looked left behind by accident', problem: 'something left behind by accident' },
    stretched: { now: 'a picture looks distorted', then: 'a picture looked distorted', problem: 'a distorted picture' },
    main_action: {
      options: {
        several_compete: { now: 'several actions look equally important', then: 'several actions looked equally important', problem: 'several actions that look equally important' },
        hard_to_find: { now: 'the main action looks hard to find', then: 'the main action looked hard to find', problem: 'a main action that is hard to find' },
      },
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
  for (const q of set.firstLook.findings) {
    add('J-1', 'finding', q, q.type === 'noul');
    if (q.second) add('J-1', 'finding', { ...q, ...q.second }, false); // the same options, asked in the reverse order
  }
  for (const q of set.firstLook.picture) add('J-1', 'picture', q, false);
  for (const q of set.firstLook.inventory) add('J-1', 'inventory', q, false);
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
