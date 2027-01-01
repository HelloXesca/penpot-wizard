// SRS-25 FR-4, FR-6: the words of the health rules and of the audit report. Drafts for the owner, but for the words
// the SRS gives. Panel only: it imports nothing but the build switch of relocation.
import { onRelocationSwitch, relocationBuilt } from '../utils/relocationSwitch';
export const AREA_NAMES = Object.freeze({
  place: 'Place', names: 'Names', duplicates: 'Duplicates', variants: 'Variants and states', tokens: 'Tokens', use: 'Use', contrast: 'Contrast',
  documentation: 'Documentation', integrity: 'File integrity',
});

const count = (n) => n.toLocaleString('en-US');
const some = (n, one, many) => `${count(n)} ${n === 1 ? one : many}`;
const listOf = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]);
const inTheme = (theme) => (theme ? ` in theme ${theme}` : '');
const tokensMore = (n) => (n ? ` ${n} ${n === 1 ? 'token depends' : 'tokens depend'} on it.` : '');
const NOUNS = { component: 'components', colour: 'colours', typography: 'text styles' }; // names used twice

export const MESSAGES = Object.freeze({
  stray: {
    screen: (name, board, home) => `${name} is in ${board}, not in the home (${home}).`,
    loose: (name, page, home) => `${name} is loose on page ${page}, not in the home (${home}).`,
    page: (name, page, home) => `${name} is on page ${page}. The home is ${home}.`,
    loosePage: (name, page, home) => `${name} is loose on page ${page}. The home is ${home}.`,
    second: (name, board, page, home) => `${name} is in a second board ${board} on page ${page}. The home is ${home}.`,
  },
  outsideFolder: (name, folder, system) => `${name} is in ${folder ? `folder ${folder}` : 'no folder'}. The system's folder is ${system}.`,
  outsideFamily: (name, folder, family, to) => `${name} is in ${folder ? `folder ${folder}` : 'no folder'}. The rest of ${family} is in ${to}.`,
  wrongSet: (name, set, plain) => `${name} has a ${plain ? 'plain value' : 'reference'} but is in set ${set}, where the others ${plain ? 'point to other tokens' : 'have plain values'}.`,
  noState: (family, states) => `${family} has no ${states.join(' and no ')} state.`,
  gaps: (family, have, total, missing) => `${family} has ${count(have)} of ${count(total)} combinations. Missing: ${missing.slice(0, 3).join('; ')}${missing.length > 3 ? `; and ${count(missing.length - 3)} more` : ''}.`,
  unused: (name) => `${name} is not used in this file.`,
  noBoard: 'This design system has no documentation board.',
  noNote: (name) => `${name} has no note that says when to use it.`,
  defaultName: (name, part) => (part === name ? `"${name}" is a default name.` : `"${part}" in "${name}" is a default name.`),
  invalidVariant: (error) => `Penpot calls this variant name invalid: ${error}.`,
  emptyPart: (name) => `"${name}" has an empty part.`,
  family: (spellings) => `The family is written ${listOf(spellings.map((s) => `"${s}"`))}.`,
  sameName: (count, type, name) => `${count} ${NOUNS[type]} are named ${name}.`,
  sameColour: (names, hex, percent) => `${listOf(names)} are the same colour, ${hex} at ${percent}%.`,
  sameStyle: (names) => `${listOf(names)} are the same text style.`,
  missing: (name, ref, theme, depends) => `${name} refers to ${ref}, which ${theme ? `theme ${theme} does not have` : 'does not exist'}.${tokensMore(depends)}`,
  circle: (names, theme, depends) => `${listOf(names)} ${names.length > 1 ? 'refer to each other' : 'refers to itself'}${inTheme(theme)}.${tokensMore(depends)}`,
  noValue: (name, theme, depends) => `${name} has no value${inTheme(theme)}.${tokensMore(depends)}`,
  contrastLow: (text, surface, ratio, theme) => `${text} on ${surface} is ${ratio}:1${inTheme(theme)}. Text needs 4.5:1.`,
  contrastLarge: (text, surface, ratio, theme) => `${text} on ${surface} is ${ratio}:1${inTheme(theme)}: large text only.`,
  noMain: (name) => `${name} has no main component.`,
  errorAt: (text, pageId, shapeId) => `${text} (page ${pageId}, layer ${shapeId})`,
});

/** What to do, in Penpot or by asking the agent. */
export const WHAT_TO_DO = Object.freeze({
  get 'H-1'() { return relocationBuilt() ? 'Plan the move puts it in the home.' : 'Move it into the home by hand.'; },
  otherPage: "The plugin can't move it to another page. Plan the move shows what you can do.",
  secondBoard: "The plugin can't move it. Drag it into the home yourself.",
  move: (folder) => `Move it to ${folder} in Assets.`,
  otherSet: "Move it to a set of its kind in Penpot's Tokens panel. Check the layers that use it.",
  'H-3': 'Name it <Family> / <Variant>.',
  'H-4': 'Link the layers to one of them. Then delete the other in Assets.',
  'H-6': 'Point it to a token that exists, or give it a value.',
  'H-8': 'Use a darker or lighter step for one of the two.',
  'H-5': 'Add what is missing, or ignore this if the component is meant to be so.',
  'H-7': 'Other files may use it.',
  'H-9': "Write in the component's note when to use it.",
  noBoard: 'Add a board named Documentation that says how the system is used.',
  noMain: 'Restore it in Assets, or delete it.',
});

/** FR-1.6: said with a component outside the home, to the agent that made it or asked for a check. */
export let OUTSIDE_HOME;
const sayOutsideHome = () => {
  OUTSIDE_HOME = `This component is outside the home. Do not move it. Tell the user${relocationBuilt() ? ' to use Plan the move' : ''}.`;
};
sayOutsideHome();
onRelocationSwitch(sayOutsideHome);

export const TYPE_WORDS = Object.freeze({ component: 'Component', colour: 'Colour', typography: 'Text style', token: 'Token' });
const NOUN_OF = Object.freeze({
  component: ['component', 'components'], colour: ['colour', 'colours'], typography: ['text style', 'text styles'],
  token: ['token', 'tokens'], library: ['error', 'errors'],
});
/** What a group counts: the assets, or the pairs of H-8. */
export const nounOf = (rule, assetTypes, n) => {
  const [one, many] = rule === 'H-8' ? ['role pair', 'role pairs'] : assetTypes.size > 1 ? ['asset', 'assets'] : NOUN_OF[[...assetTypes][0]];
  return n === 1 ? one : many;
};

/** What a group of two or more says, by rule and variant. */
export const GROUP_WHAT = Object.freeze({
  'H-1|W-1': (n) => `${n} components are out of place`,
  'H-1|W-2': (n) => `${n} components are out of place`,
  'H-2|W-3': (n) => some(n, "asset is outside the system's folder", "assets are outside the system's folder"),
  'H-2|W-4': (n) => some(n, "component is outside its family's folder", "components are outside their family's folder"),
  'H-2|W-5': (n) => some(n, 'token is in the wrong kind of set', 'tokens are in the wrong kind of set'),
  'H-5|states': (n) => some(n, 'family lacks states', 'families lack states'),
  'H-5|gaps': (n) => some(n, 'variant set has gaps', 'variant sets have gaps'),
  'H-7|unused': (n) => some(n, 'asset is not used in this file', 'assets are not used in this file'),
  'H-9|note': (n) => some(n, 'component has no note', 'components have no note'),
  'H-3|default': (n) => `${n} components have a default name`,
  'H-3|variant': (n) => `${n} variant names are invalid`,
  'H-3|empty': (n) => `${n} names have an empty part`,
  'H-3|case': (n) => `${n} families are written in two ways`,
  'H-4|name': (n) => `${n} names are used twice`,
  'H-4|value': (n) => `${n} colour values are used twice`,
  'H-4|style': (n) => `${n} text styles are used twice`,
  'H-6|missing': (n) => some(n, 'token is broken', 'tokens are broken'),
  'H-6|circle': (n) => some(n, 'circle of tokens is broken', 'circles of tokens are broken'),
  'H-6|empty': (n) => some(n, 'token has no value', 'tokens have no value'),
  'H-8|contrast': (n) => some(n, 'role pair has low contrast', 'role pairs have low contrast'),
  'H-10|no-main': (n) => `${n} components are broken in Penpot`,
  'H-10|error': (n) => `${n} errors are reported by Penpot`,
});
export const listLabel = (n, noun) => `List the ${n} ${noun}`;


/** The reasons of a partial area (FR-4.3). `indexing` and `stale` are the words of SRS-23. */
export const REASONS = Object.freeze({
  stopped: 'stopped',
  later: "not read in the check after the agent's turn",
  failed: 'could not be read',
  part: 'only part was read',
  changed: 'the design changed during the check',
  components: (done, total) => `${count(done)} of ${count(total)} components were read`,
  layers: 'the limit of 20,000 layers was reached',
  formula: (n) => some(n, 'value could not be worked out', 'values could not be worked out'),
  unmeasured: (n) => `${some(n, 'pair', 'pairs')} could not be measured`,
  pairs: 'the limit of 2,000 pairs was reached',
  pages: (n, of) => `${count(n)} of ${count(of)} pages were not read`,
  mixedTexts: (n) => `${some(n, 'text', 'texts')} with mixed colours ${n === 1 ? 'was' : 'were'} not read`,
});
export const FEW_REASON = 'fewer than 5 components';
// FR-6.6: the colours are there, the rule waits for a system of 5
export const FEW_CONTRAST = 'needs at least 5 components';
export const HOME_UNKNOWN = 'Home: not known, not every component was read';
/** Said in the line of Tokens. */
export const LEFT_OUT = (n) => some(n, 'token is in sets that are off and was not checked.', 'tokens are in sets that are off and were not checked.');

const STATES = Object.freeze({ healthy: 'healthy', 'needs-work': 'needs work', nothing: 'nothing to check', partial: 'partial' });
const tally = (a) => [a.warnings && some(a.warnings, 'warning', 'warnings'), a.hints && some(a.hints, 'hint', 'hints')].filter(Boolean).join(', ');
const sentence = (s) => `${s.charAt(0).toUpperCase()}${s.slice(1)}.`;

/** FR-4.3: one line per area. */
export function areaText(a) {
  return a.note ? `${areaLine(a)} ${a.note}` : areaLine(a);
}

function areaLine(a) {
  const ignored = a.ignored ? `${count(a.ignored)} ignored` : '';
  const found = [tally(a), ignored].filter(Boolean).join(', ');
  if (a.state === 'partial') return [`${a.name}: partial.`, sentence(a.why), tally(a) && `${tally(a)} so far.`, ignored && sentence(ignored)].filter(Boolean).join(' ');
  if (a.state === 'needs-work') return `${a.name}: needs work. ${found}.`;
  if (a.state === 'nothing') return `${a.name}: nothing to check.${a.why ? ` ${sentence(a.why)}` : ''}`;
  return `${a.name}: ${STATES.healthy}${ignored ? `, ${ignored}` : ''}.`;
}

export const headlineText = (report) => (report.headline === 'complete' ? 'Complete' : `Partial. Not read in full: ${report.missing.map((m) => m.area).join(', ')}.`);

// "Ask the agent" with no conversation open: the text waits for the message box
export const NO_CONVERSATION = 'Choose an agent first. The request will be in the message box.';

export const AGENT_TEXT = Object.freeze({
  title: 'Design system check: ',
  old: 'It may be out of date.',
  none: 'No findings.',
  noSystem: 'No design system in this file yet.',
  libraryOnly: (names) => `This file has no design system of its own. It uses ${names}. Open that file and check it there.`,
  list: (shown, total) => `Findings, in the order to fix them (${shown < total ? `${shown} of ${total}; ${total - shown} left out` : shown}):`,
});
