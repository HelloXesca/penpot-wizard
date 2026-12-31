/**
 * SRS-23: every text the user reads for project search (FR-2.12, FR-5.1 to FR-5.4). All of them are
 * drafts for the owner's review, except PRIVACY_TEXT, which the owner decided (D-6); its final
 * wording review is before release.
 */

/** The card before creating (FR-2.12). */
export const CARD_TEXTS = Object.freeze({
  title: 'A similar one may already exist', // draft, owner's review
  approve: 'Create', // draft, owner's review
  deny: 'Do not create', // draft, owner's review
  always: 'Create, and do not ask again in this chat', // draft, owner's review
});

// D-6, decided by the owner.
export const PRIVACY_TEXT =
  'To help agents reuse what your project already has, each message includes a short summary of this file and its connected libraries, and agents can search them. The names, notes, comments and text in the summary and the results are sent to the AI provider you chose. This can include content from other teams\' libraries, and comments written by other people.';

export const PRIVACY_TEXTS = Object.freeze({
  heading: 'Project search', // draft, owner's review
  again: 'You can read this again in Settings.', // draft, owner's review
  button: 'Got it', // draft, owner's review
  // Settings only
  covered:
    'Agents search the open file\u2019s components (with their notes), colours, typographies, tokens, screens (layer names and the text on them) and comments, also those written by other people, and the components, colours, typographies and tokens of connected libraries. The names of libraries available to connect are sent to your AI provider too.', // draft, owner's review
});

const capital = (name) => name.charAt(0).toUpperCase() + name.slice(1);

/** The progress and failure lines (FR-5.1). */
export const PROGRESS_TEXTS = Object.freeze({
  indexing: (name, progress) =>
    progress?.total
      ? `Indexing ${name}: ${progress.done} of ${progress.total} items. You can keep working.` // draft, owner's review
      : `Indexing ${name}. You can keep working.`, // draft, owner's review
  pages: (name, progress) =>
    progress?.total
      ? `Indexing ${name}: page ${Math.min(progress.done + 1, progress.total)} of ${progress.total}. You can keep working.` // draft, owner's review
      : `Indexing ${name}. You can keep working.`, // draft, owner's review
  failed: (name) => `${capital(name)} could not be indexed, so searches of it are incomplete.`, // draft, owner's review
  failedAgain: (name) => `${capital(name)} could not be indexed again, so searches of it may miss recent changes.`, // draft, owner's review
  retry: 'Try again', // draft, owner's review
  thisFile: 'this file', // draft, owner's review
  thisScreens: 'the screens of this file', // draft, owner's review
});

/** The notices under a reply (FR-5.2, FR-5.3). */
export const NOTICE_TEXTS = Object.freeze({
  partial: (names) => `This search may have missed recent changes in: ${names.join(', ')}.`, // draft, owner's review
  lastChecked: (name, minutes) =>
    `${name} was last checked ${minutes < 1 ? 'less than a minute' : `${minutes} minute${minutes === 1 ? '' : 's'}`} ago.`, // draft, owner's review
  notRead: (names) => `Could not be read, so not searched: ${names.join(', ')}.`, // draft, owner's review
  unreadYet: (names) => `Not searched yet, still being indexed: ${names.join(', ')}.`, // draft, owner's review
  unconnected: (names, total) => {
    if (total > names.length) {
      return `Not searched: ${names.join(', ')} and ${total - names.length} more (${total} libraries). Connect these libraries to make them searchable.`; // draft, owner's review
    }
    return `Not searched: ${names.join(', ')}. Connect ${names.length === 1 ? 'this library to make it' : 'these libraries to make them'} searchable.`; // draft, owner's review
  },
  showAll: (n) => `Show all ${n}`, // draft, owner's review
  // the search gives twenty names at most, so with more the button does not say "all"
  showMore: (n) => `Show ${n} names`, // draft, owner's review
  showFewer: 'Show fewer', // draft, owner's review
  listsUnreadable: 'The list of libraries could not be read, so a library may not have been searched.', // draft, owner's review
  unreadLibraries: (names, more = 0) =>
    `Connected libraries are not searched yet: ${names.join(', ')}${more ? ` and ${more} more` : ''}. Agents can still use them with the library tools.`, // draft, owner's review
});
