// SRS-25 FR-4, FR-6: the words of the health rules and of the audit report. Drafts for the owner, but for the words
// the SRS gives. Panel only: no imports.
export const AREA_NAMES = Object.freeze({
  place: 'Place', names: 'Names', duplicates: 'Duplicates', tokens: 'Tokens', contrast: 'Contrast', integrity: 'File integrity',
});

const listOf = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]);
const inTheme = (theme) => (theme ? ` in theme ${theme}` : '');
const tokensMore = (n) => (n ? ` ${n} ${n === 1 ? 'token depends' : 'tokens depend'} on it.` : '');
const NOUNS = { component: 'components', colour: 'colours', typography: 'text styles' };

export const MESSAGES = Object.freeze({
  stray: {
    screen: (name, board, home) => `${name} is in ${board}, not in the home (${home}).`,
    loose: (name, page, home) => `${name} is loose on page ${page}, not in the home (${home}).`,
    page: (name, page, home) => `${name} is on page ${page}. The home is ${home}.`,
    loosePage: (name, page, home) => `${name} is loose on page ${page}. The home is ${home}.`,
    second: (name, board, page, home) => `${name} is in a second board ${board} on page ${page}. The home is ${home}.`,
  },
  defaultName: (name) => `"${name}" is a default name.`,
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
  'H-1': 'Move it into the home by hand.',
  'H-3': 'Name it <Family> / <Variant>.',
  'H-4': 'Link the layers to one of them. Then delete the other in Assets.',
  'H-6': 'Point it to a token that exists, or give it a value.',
  'H-8': 'Use a darker or lighter step for one of the two.',
  noMain: 'Restore it in Assets, or delete it.',
});
