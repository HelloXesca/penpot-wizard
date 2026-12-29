import { atom } from 'nanostores';

/** SRS-33 FR-5: what a full storage did, kept in memory until the user dismisses it. */
const EMPTY = { removed: [], notSaved: false, notStarted: false };
const MAX_NAMES = 5;
const MAX_TITLE = 60;

export const $storageNotice = atom(EMPTY);

export const noteRemoved = (titles) =>
  $storageNotice.set({ ...$storageNotice.get(), removed: [...$storageNotice.get().removed, ...titles] });
export const noteNotSaved = () => $storageNotice.set({ ...$storageNotice.get(), notSaved: true });
export const noteNotStarted = () => $storageNotice.set({ ...$storageNotice.get(), notStarted: true });
export const dismissStorageNotice = () => $storageNotice.set(EMPTY);

const quote = (title) => {
  const chars = [...String(title)];
  return `"${chars.length > MAX_TITLE ? `${chars.slice(0, MAX_TITLE).join('')}…` : title}"`;
};

const removedText = (titles) => {
  const names = titles.slice(0, MAX_NAMES).map(quote);
  const more = titles.length - names.length;
  const last = more > 0 ? `${more} more` : names.pop();
  const list = names.length ? `${names.join(', ')} and ${last}` : last;
  const what = titles.length === 1
    ? 'An old conversation was'
    : `${titles.length} old conversations were`;
  return `${what} removed because storage is full: ${list}. This cannot be undone.`;
};

export const STORAGE_NOTICE = {
  title: 'Storage is full',
  removed: removedText,
  notSaved: 'Your latest messages could not be saved, so they will be missing when you open this conversation again. Delete conversations you no longer need to make room for new messages.',
  notStarted: 'A new conversation could not be started. Delete conversations you no longer need, then try again.',
  button: 'Got it',
};
