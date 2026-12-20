// SRS-15 FR-5.3, FR-23.4: the rule table of the panel. Findings carry only the rule id, so the
// names the user reads come from here. Pure data, no imports.
//
// show: the rule's findings appear in the list under the message box (FR-10)
// suggest: the rule's findings may be given to the agent (FR-21.3)
export const THIRDS_ID = 'B-10T';

export const BEAUTY_RULES = [
  { id: 'B-1', name: 'Off centre', levels: ['warning'], show: true, suggest: true,
    description: 'Content sits off the centre of its box by more than max(1 px, 2% of the width).' },
  { id: 'B-2', name: 'Nearly aligned', levels: ['warning'], show: true, suggest: true,
    description: 'Two edges that should line up are off by 1 to 4 px.' },
  { id: 'B-3', name: 'Uneven spacing', levels: ['warning'], show: true, suggest: true,
    description: 'Gaps between neighbours in a row or column differ by more than a small tolerance.' },
  { id: 'B-4', name: 'Low contrast', levels: ['warning'], show: true, suggest: true,
    description: 'Text against its background is below the WCAG contrast ratio for its size.' },
  { id: 'B-5', name: 'Type sizes too close', levels: ['hint'], show: true, suggest: true,
    description: 'Two text sizes differ too little to read as different levels, or a line is too long.' },
  { id: 'B-6', name: 'Grouping', levels: ['warning', 'hint'], show: true, suggest: true,
    description: 'Space between related items is larger than space between unrelated ones.' },
  { id: 'B-7', name: 'Balance', levels: ['hint'], show: false, suggest: true,
    description: 'The visual weight of a view leans to one side.' },
  { id: 'B-8', name: 'Colour harmony', levels: ['hint'], show: true, suggest: true,
    description: 'Hues in a view clash or sit too close without matching.' },
  { id: 'B-9', name: 'Near-duplicate values', levels: ['warning', 'hint'], show: true, suggest: true,
    description: 'Values such as colours, sizes or radii differ by a hair instead of being the same.' },
  { id: 'B-10', name: 'Alignment lines', levels: ['hint'], show: true, suggest: true,
    description: 'Many edges that could share one alignment line sit on different ones.' },
  { id: 'B-11', name: 'Repeated parts', levels: ['warning'], show: true, suggest: true,
    description: 'Copies of the same part differ from each other where they should match.' },
  { id: THIRDS_ID, name: 'Rule of thirds', levels: ['hint'], show: false, suggest: false,
    description: 'The main subject is not near a thirds line. Off by default.' },
];

const BY_ID = new Map(BEAUTY_RULES.map((r) => [r.id, r]));

/** The table entry of a rule id; unknown ids get a neutral entry that shows its own id. */
export function ruleInfo(id) {
  // SRS-16 FR-9.5: the design judge's own judgements use the rule id J:<question>
  if (typeof id === 'string' && id.startsWith('J:')) return { id, name: 'Design judge', levels: ['judge'], description: '', show: true, suggest: true };
  return BY_ID.get(id) ?? { id, name: String(id), levels: [], description: '', show: true, suggest: true };
}

/** FR-5.3: the name of a finding's rule. B-5 is called "Line length" when P4 marks it so. */
export function ruleName(finding) {
  if (finding?.rule === 'B-5' && finding?.measured?.kind === 'lineLength') return 'Line length';
  return ruleInfo(finding?.rule).name;
}

/** The Show and Suggest switches of a rule: the user's override over the table's default. */
export function switchesFor(overrides, id) {
  const info = ruleInfo(id);
  const o = overrides?.[id] ?? {};
  return { show: o.show ?? info.show, suggest: o.suggest ?? info.suggest };
}
