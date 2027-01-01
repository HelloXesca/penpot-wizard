// SRS-15 FR-5.3, FR-23.4, SRS-17 FR-12.1: the rule table of the panel. Findings carry only the rule id, so the
// names the user reads come from here. Pure data, no imports.
//
// show: the rule's findings appear in the list under the message box (FR-10)
// suggest: the rule's findings may be given to the agent (FR-21.3)
// group: 'beauty' (B rules), 'quality' (Q rules, listed under the heading "Quality"), 'reuse' (R rules, SRS-26) or
// 'health' (H rules, SRS-25: about the file's design system, run in the panel and never by the page lint)
// showHint: the Show me default of a Hint, when it differs from `show`
export const THIRDS_ID = 'B-10T';

export const BEAUTY_RULES = [
  { id: 'B-1', group: 'beauty', name: 'Off centre', levels: ['warning'], show: true, suggest: true,
    description: 'Content sits off the centre of its box by more than max(1 px, 2% of the width).' },
  { id: 'B-2', group: 'beauty', name: 'Nearly aligned', levels: ['warning'], show: true, suggest: true,
    description: 'Two edges that should line up are off by 2 px or less.' },
  { id: 'B-3', group: 'beauty', name: 'Uneven spacing', levels: ['warning'], show: true, suggest: true,
    description: 'Gaps between neighbours in a row or column are almost equal but not quite. Bigger differences are taken as intended.' },
  { id: 'B-4', group: 'beauty', name: 'Low contrast', levels: ['warning'], show: true, suggest: true,
    description: 'Text against its background is below the WCAG contrast ratio for its size.' },
  { id: 'B-5', group: 'beauty', name: 'Type sizes too close', levels: ['hint'], show: true, suggest: true,
    description: 'Two text sizes differ too little to read as different levels, or a line is too long.' },
  { id: 'B-6', group: 'beauty', name: 'Grouping', levels: ['warning', 'hint'], show: true, suggest: true,
    description: 'Space between related items is larger than space between unrelated ones.' },
  { id: 'B-7', group: 'beauty', name: 'Balance', levels: ['hint'], show: false, suggest: true,
    description: 'The visual weight of a view leans to one side.' },
  { id: 'B-8', group: 'beauty', name: 'Colour harmony', levels: ['hint'], show: true, suggest: true,
    description: 'Hues in a view clash or sit too close without matching.' },
  { id: 'B-9', group: 'beauty', name: 'Near-duplicate values', levels: ['warning', 'hint'], show: true, suggest: true,
    description: 'Values such as colours, sizes or radii differ by a hair instead of being the same.' },
  { id: 'B-10', group: 'beauty', name: 'Alignment lines', levels: ['hint'], show: true, suggest: true,
    description: 'Many edges that could share one alignment line sit on different ones.' },
  { id: 'B-11', group: 'beauty', name: 'Repeated parts', levels: ['warning'], show: true, suggest: true,
    description: 'Copies of the same part differ from each other where they should match.' },
  { id: THIRDS_ID, group: 'beauty', name: 'Rule of thirds', levels: ['hint'], show: false, suggest: false,
    description: 'The main subject is not near a thirds line. Off by default.' },
  { id: 'Q-1', group: 'quality', name: 'Side margins', levels: ['warning', 'hint'], show: true, suggest: true,
    description: 'Parts of a screen, section or card sit at two or more different distances from its side edges.' },
  { id: 'Q-2', group: 'quality', name: 'Too close to the edge', levels: ['warning'], show: true, suggest: true,
    description: 'A part sits less than 8 px from the edge of its box without touching it (4 px inside a control).' },
  { id: 'Q-3', group: 'quality', name: 'Empty space', levels: ['warning'], show: true, suggest: true,
    description: 'A card or section has far more empty space below its content than above it, or the other way round.' },
  { id: 'Q-4', group: 'quality', name: 'Spacing rhythm', levels: ['hint'], show: true, suggest: true,
    description: 'A column uses too many different vertical gaps, or a gap is off the 4 px grid that the others follow.' },
  { id: 'Q-5', group: 'quality', name: 'Crowded neighbours', levels: ['warning'], show: true, suggest: true,
    description: 'Two neighbours, at least one with a visible edge, sit less than 8 px apart without touching (4 px inside a control).' },
  { id: 'Q-6', group: 'quality', name: 'Text that does not fit', levels: ['warning'], show: true, suggest: true,
    description: 'A text sticks out of its own box or of the box around it, or two texts are drawn over each other.' },
  { id: 'Q-7', group: 'quality', name: 'Incomplete repeats', levels: ['hint'], show: true, suggest: true,
    description: 'A box has the size of its neighbour but at least two parts fewer, so part of it is empty.' },
  { id: 'Q-8', group: 'quality', name: 'Card paddings', levels: ['hint'], show: true, suggest: true,
    description: 'Cards of one screen use different left or top paddings.' },
  { id: 'Q-9', group: 'quality', name: 'Small targets and text', levels: ['warning', 'hint'], show: true, suggest: true,
    description: 'On a mobile screen a control is smaller than 44 px (24 px at the very least), or a text is smaller than 12 px.' },
  { id: 'Q-10', group: 'quality', name: 'Nested corner radii', levels: ['hint'], show: true, suggest: true,
    description: 'A rounded box in the corner of a rounded box has a larger radius than concentric corners need.' },
  { id: 'Q-11', group: 'quality', name: 'Merged surfaces', levels: ['warning'], show: true, suggest: true,
    description: 'A card ends on, sticks out onto or touches an area or a card of its own colour, so an edge cannot be seen or cards look like one.' },
  { id: 'Q-12', group: 'quality', name: "Text on the card's edge", levels: ['warning'], show: true, suggest: true,
    description: 'A text starts or ends exactly on the visible edge of the card or box it sits on, with no padding.' },
  { id: 'R-1', group: 'reuse', name: 'Colour not linked', levels: ['warning'], show: true, suggest: true,
    description: 'A fill or stroke has exactly the colour of a library colour or an active colour token, but is not linked to it.' },
  { id: 'R-2', group: 'reuse', name: 'Text close to a library style', levels: ['hint'], show: true, suggest: false,
    description: 'A text has the font, weight and style of a library text style, and nearly its size, but does not equal any.' },
  { id: 'R-3', group: 'reuse', name: 'Copy of a component', levels: ['warning', 'hint'], show: true, suggest: true,
    description: 'A drawn part has the structure, size and look of a component, but is not an instance of it, or is built the same way but looks different (Hint).' },
  { id: 'R-4', group: 'reuse', name: 'Could be a component', levels: ['hint'], show: true, suggest: false,
    description: 'Three or more parts of one screen are alike, and none is an instance of a component.' },
  { id: 'R-5', group: 'reuse', name: 'Detached by the agent', levels: ['hint'], show: true, suggest: true, sendHint: true,
    description: 'The agent detached an instance in this session, so it no longer follows its component.' },
  { id: 'R-6', group: 'reuse', name: 'Value has a token', levels: ['hint'], show: true, suggest: false,
    description: 'A corner radius, gap, padding, font size or stroke width equals an active token of that type, but no token is applied.' },
  { id: 'H-1', group: 'health', name: 'Component out of place', levels: ['warning'], show: true, suggest: false,
    description: 'A component is not in the home of the design system.' },
  { id: 'H-2', group: 'health', name: 'Wrong folder or set', levels: ['hint'], show: true, showHint: false, suggest: false,
    description: "A colour or text style is outside the folder that the others of its kind share, or a token is in a set of the other kind." },
  { id: 'H-3', group: 'health', name: 'Unclear name', levels: ['warning', 'hint'], show: true, showHint: false, suggest: false,
    description: 'A component has a default name, an empty part, a family written in two ways, or a variant name that Penpot calls invalid.' },
  { id: 'H-4', group: 'health', name: 'Duplicate in the system', levels: ['warning', 'hint'], show: true, showHint: false, suggest: true,
    description: 'Two assets have the same folder and name, colours of one folder have one value, or two text styles are equal.' },
  { id: 'H-5', group: 'health', name: 'Missing variants or states', levels: ['hint'], show: true, showHint: false, suggest: false,
    description: 'An interactive family has no focus or disabled state, or a variant set has a few combinations missing.' },
  { id: 'H-6', group: 'health', name: 'Broken token', levels: ['warning'], show: true, suggest: true,
    description: 'A token refers to a token that does not exist or to itself, or has no value in a theme.' },
  { id: 'H-7', group: 'health', name: 'Not used in this file', levels: ['hint'], show: true, showHint: false, suggest: false,
    description: 'A component, colour or token that no layer of this file uses.' },
  { id: 'H-8', group: 'health', name: 'Low contrast between roles', levels: ['warning', 'hint'], show: true, showHint: false, suggest: true,
    description: 'A text colour token on a surface colour token is below 4.5:1 in a theme.' },
  { id: 'H-9', group: 'health', name: 'Not documented', levels: ['hint'], show: true, showHint: false, suggest: false,
    description: 'The design system has no documentation board, or an interactive component has no note.' },
  { id: 'H-10', group: 'health', name: 'Broken in Penpot', levels: ['warning'], show: true, suggest: true,
    description: 'A component has no main component, or Penpot reports an error about a component or variant.' },
];

const BY_ID = new Map(BEAUTY_RULES.map((r) => [r.id, r]));

/** The table entry of a rule id; unknown ids get a neutral entry that shows its own id. */
export function ruleInfo(id) {
  // SRS-16 FR-9.5: the design judge's own judgements use the rule id J:<question>
  if (typeof id === 'string' && id.startsWith('J:')) return { id, group: 'judge', name: 'Design judge', levels: ['judge'], description: '', show: true, suggest: true };
  return BY_ID.get(id) ?? { id, group: 'beauty', name: String(id), levels: [], description: '', show: true, suggest: true };
}

/** SRS-26: the Reuse rules come after the others, and name an asset. */
export const isReuseRule = (id) => ruleInfo(id).group === 'reuse';

export const isHealthRule = (id) => ruleInfo(id).group === 'health';
/** SRS-25 FR-6.2: the health findings whose main button is "Ask the agent". */
export const asksAgent = (f) => isHealthRule(f?.rule) && f.rule !== 'H-1' && f.rule !== 'H-10' && f.ask !== false;
/** SRS-25 FR-6.5: never sent to the agent after a turn, whatever their switches say. H-3 until AC-15 has its rates. */
export const HEALTH_NOT_SENT = Object.freeze(['H-1', 'H-2', 'H-3', 'H-5', 'H-7', 'H-9']);

/** SRS-26 FR-1.6: how many findings of the other rules a lint left out. */
export const droppedOthers = (reply) => (reply.cut ? reply.cut.filter((f) => !isReuseRule(f.rule)).length : reply.dropped ?? 0);

/** FR-5.3: the name of a finding's rule. B-5 is called "Line length" when it measured characters per line. */
export function ruleName(finding) {
  if (finding?.rule === 'B-5' && Number.isFinite(finding.measured?.cpl)) return 'Line length';
  return ruleInfo(finding?.rule).name;
}

/** The Show and Suggest switches of a rule: the user's override over the table's default. */
export function switchesFor(overrides, id) {
  const info = ruleInfo(id);
  const o = overrides?.[id] ?? {};
  return { show: o.show ?? info.show, suggest: o.suggest ?? info.suggest };
}
