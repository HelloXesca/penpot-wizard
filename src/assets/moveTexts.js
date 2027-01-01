// SRS-25 FR-5.15: every word of a move. Those of the SRS are kept word for word; the others are drafts.
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const stayed = (one, many) => (n) => `${n} ${n === 1 ? `${one} and was` : `${many} and were`} left in place.`;
const onPage = (here, total) => `${here} of ${count(total, 'component')} ${here === 1 ? 'is' : 'are'} on this page.`;
const paste = 'Ctrl+V, or Cmd+V on a Mac.';
const NAMED = 3;
const listed = (names) => (names.length > NAMED ? `${names.slice(0, NAMED).join(', ')} and ${names.length - NAMED} more` : names.join(', '));
const where = ({ pageName, topName }) => (topName ? `board ${topName} on page ${pageName}` : `page ${pageName}`);

export const MOVE_TEXTS = {
  versionLabel: 'Before moving the design system',
  planMove: 'Plan the move',
  title: (n, board, page) => `Move ${count(n, 'component')} to ${board} on page ${page}`,
  titleSeveral: (n) => `Move ${count(n, 'component')} to the home`,
  move: (n) => `Move ${count(n, 'component')}`,
  chooseAnother: 'Choose another place',
  cancel: 'Cancel',
  copyStays: (screen) => `A copy stays in ${screen}, so the screen looks the same.`,
  losesSet: (screen, n) => `${screen} loses this block of ${n} variants. The layers around it may move.`,
  loose: 'It is loose on the page and leaves no copy.',
  fromTo: (from, board, page) => `From ${where(from)} to board ${board} on page ${page}.`,
  copies: (n) => `${count(n, 'copy', 'copies')} in this file.`,
  lands: { flow: 'Lands last in the board.', below: 'Lands below the last component, 40 px apart.' },
  created: (board, page) => `Will be created: board ${board} on page ${page}.`,
  opens: (page) => `The plugin will open page ${page}.`,
  leftTitle: 'Left alone',
  left: {
    links: 'It has prototype links, which would leave the screen with it.',
    flow: 'It starts a flow.',
    nested: 'It is inside another component.',
    locked: 'It is locked.',
    mask: 'It is inside a mask.',
    boolean: 'It is inside a boolean shape.',
    alone: 'It is the only layer of its group, which would go with it.',
    'other-page': "It is on another page than its home. The plugin can't move it.",
    'second-board': "It is in a second COMPONENTS board. The plugin can't move it.",
  },
  rollbackPending: (name) => `Penpot undid a move. ${name} has an extra copy, which will be removed as soon as possible.`,
  copyKept: (name) => `The copy of ${name} is not where it was placed, so it was not removed. Delete it yourself if you do not want it.`,
  unchecked: "The plugin couldn't check that Penpot kept every move. Look at your screens for extra copies.",
  restoreFailed: "The version could not be restored. Restore it in Penpot's version history.",
  close: 'Close',
  closeMessage: 'Close message',
  readingStart: 'Reading the pages…',
  otherFiles: "Other files may use these components. The plugin can't see them.",
  undoStep: 'Each component is one undo step, with one step before and one after that change nothing you can see.',
  reading: (i, n) => `Reading page ${i} of ${n}`,
  readFailed: (page) => `Could not read page ${page}, so nothing can be moved yet.`,
  tryAgain: 'Try again',
  moving: (i, n, name) => `Moving ${i} of ${n}: ${name}`,
  stop: 'Stop',
  done: (n) => `${count(n, 'component')} moved. All copies in this file are still linked. A version from before the move is saved.`,
  partly: (moved, total) => `${moved} of ${total} moved.`,
  skipped: (n, names = []) => `${n} changed since the plan and ${n === 1 ? 'was' : 'were'} skipped${names.length ? `: ${listed(names)}` : ''}.`,
  boundLeft: (n) => `${n} left in place: the home board has to grow, and a layer in it would move with it.`,
  // one sentence for each reason of `left`, in the partly done text
  leftRun: {
    links: stayed('has prototype links', 'have prototype links'),
    flow: stayed('starts a flow', 'start a flow'),
    nested: stayed('is inside another component', 'are inside another component'),
    locked: stayed('is locked', 'are locked'),
    mask: stayed('is inside a mask', 'are inside a mask'),
    boolean: stayed('is inside a boolean shape', 'are inside a boolean shape'),
    alone: stayed('is the only layer of its group', 'are the only layers of their groups'),
    'other-page': stayed('is on another page than its home', 'are on other pages than their home'),
    'second-board': stayed('is in a second COMPONENTS board', 'are in a second COMPONENTS board'),
  },
  continue: 'Continue',
  failed: (name, moved, total) => `Stopped at ${name}. Penpot did not apply the move, so it is back where it was. ${moved} of ${total} moved.`,
  stuck: (name) => `Stopped at ${name}. It could not be put back. Restore the version from before the move.`,
  paused: {
    page: (moved, total) => `Paused: you opened another page. ${moved} of ${total} moved.`,
    turn: (moved, total) => `Stopped: the agent started working. ${moved} of ${total} moved.`,
    stop: (moved, total) => `Stopped. ${moved} of ${total} moved.`,
    home: (moved, total, board) => `Stopped: the choice of the home was not saved.${board ? ` Board ${board.name} on page ${board.pageName} was created.` : ''} ${moved} of ${total} moved.`,
  },
  nothing: 'Everything is already in place.',
  // FR-5.11: the heading, "Use page <name> as the home" and the text of FR-5.13 are those of the SRS
  becomesHome: (board, page) => `Approving makes board ${board} on page ${page} the home.`,
  boardStays: ({ name, pageName }) => `Board ${name} on page ${pageName} was created and stays. The home was not changed.`,
  cantTitle: "The plugin can't move these",
  cantWhy: 'They are on another page than the home, and Penpot does not let a plugin move a component to another page.',
  noneByPlugin: 'No component can be moved by the plugin yet',
  usePage: (page) => `Use page ${page} as the home`,
  useBoard: (page) => `Use COMPONENTS on page ${page} as the home`,
  newBoard: (page) => `Use a new COMPONENTS board on page ${page}`,
  makeBoard: (page) => `Create a board named COMPONENTS on page ${page}, then choose it with Change home.`,
  pageLine: (here, left) => `${onPage(here, here + left)} ${left || 'None'} would be outside the home.`,
  boardLine: (here, left) => `${onPage(here, here + left)} ${left || 'None'} would be on ${left === 1 || !left ? 'another page' : 'other pages'} than the home.`,
  byHandTitle: 'Or move one by hand',
  byHand: (fromPage, { pageId, pageName, boardName }) => [
    `Open page ${fromPage} and select the component (Show selects it).`,
    'Cut it: Ctrl+X, or Cmd+X on a Mac.',
    pageId ? `Open page ${pageName} and paste: ${paste}` : `Make a page named ${pageName}, open it and paste: ${paste}`,
    boardName === null
      ? `The component is now on page ${pageName}, which is the home.`
      : `The component is now loose on the page. Plan the move puts it in ${boardName}.`,
  ],
  // read before the cut
  byHandWarning: "Paste right after cutting. Until you paste, its copies have no main component. If you don't paste, the component is lost. To get it back, undo the cut.",
  byHandGap: 'Cutting a component out of a screen leaves a gap. Penpot places no copy there.',
  mixedFile: 'This file holds both screens and a design system. Other files can use the system if you share this file as a library in Penpot.',
  systemUnread: 'The design system could not be read.',
  leftOnly: 'Nothing can be moved',
  saving: 'Saving a version…',
  // SRS-36 FR-3.6 word for word, up to isBack; the others are drafts
  interrupted: (moved, total) => `A move was interrupted. ${moved} of ${total} components were moved.`,
  nothingMissing: 'Nothing is missing.',
  missing: (name, screen) => `${name} in ${screen} is missing from its screen.`,
  staysMissing: (name, screen) => `${name} stays missing in ${screen}.`,
  continued: (moved, total) => `${moved} of ${total} components moved.`,
  isBack: (name, screen) => `${name} in ${screen} is back.`,
  ignore: 'Ignore',
  goBack: 'Go back to the version from before',
  extra: (name, screen) => `${screen} has an extra copy of ${name}.`,
  outside: (name) => `${name} lies outside its board.`,
  changedMissing: (name, screen) => `${name} is missing from ${screen}. ${screen} is not as the plugin left it, so the plugin does not repair it.`,
  changedExtra: (name, screen) => `${screen} has an extra copy of ${name}, and is not as the plugin left it.`,
  changedThere: (name, screen) => `${name} was moved, but ${screen} is not as the plugin left it, so the plugin could not check it.`,
  notFinished: (name, screen) => `Continue could not finish ${name} in ${screen}.`,
  unsure: (name, screen) => `${name} is in ${screen} again, but the plugin can't confirm its place. Check it. Undo takes this step back.`,
  putBack: 'Go back',
  putBackDoes: (names, screen, copies) => {
    const one = names.length === 1;
    const takes = copies ? ` and removes ${one ? 'its copy' : 'their copies'}` : '';
    return `Go back puts ${listed(names)} back into ${one ? screen : 'their screens'}${takes}. Nothing else changes.`;
  },
  copyEdited: (name, screen) => `The copy of ${name} in ${screen} was edited since the move stopped, so the plugin does not remove it.`,
  editedOnlyIgnore: 'Continue and Go back would remove that copy. Ignore keeps everything as it is: delete the copy or the original yourself.',
  leftEdited: (name) => `The copy of ${name} was edited, so it was not removed. Delete it yourself if you do not want it.`,
  olderMove: 'A move was interrupted by an older version of the plugin. Check your screens.',
  cantPutBack: "The plugin can't put it back safely. The version from before the move is in Penpot's history. Restoring it there also removes every change made since then.",
  cantGoBack: "Something was changed since the move stopped, so the plugin doesn't restore a version. The one from before the move is in Penpot's history. Restoring it there also removes every change made since then.",
  ignoreKeeps: (what) => `Ignore changes nothing: ${what}`,
  ignoreMissing: (name, screen, home) => `${name} stays missing in ${screen}. Its original is in ${home}.`,
  ignoreExtra: (name, screen) => `the extra copy of ${name} stays in ${screen}.`,
  ignoreThere: (name) => `${name} stays moved and unchecked.`,
  staysIn: (moved, total) => `${moved} of ${total} components stay moved.`,
  andMore: (n) => `And ${n} more.`,
  leftOut: (names) => `Left out, changed since the plan: ${listed(names)}.`,
  restored: 'The version from before the move is restored.',
  lockUnread: "The plugin couldn't check for an interrupted move, so it starts nothing.",
  answerFirst: 'A move was interrupted. The user has to answer in the plugin.',
  someoneElse: 'Someone else is moving components in this file. Wait until they finish.',
  restore: 'Restore the version from before the move',
  restoreQuestion: 'This also removes every change made since then, by anyone.',
  restoreAgain: "The plugin can't see text or colour changes on these screens, or changes elsewhere in the file, since the move stopped. Those changes are removed too.",
  // why a run did not start, by the code of the plugin
  refused: {
    turn: 'A move cannot start while the agent is working.',
    fix: 'A move cannot start while a fix is running.',
    script: 'A move cannot start while a script is running.',
    busy: 'A move is already running.',
    other: 'Someone else is moving components in this file. Wait until they finish.',
    record: 'A move was interrupted. Answer the question first.',
    save: 'The move could not be made safe, so nothing was moved.',
    version: 'The version could not be saved, so nothing was moved.',
    lost: 'The move could not start.',
  },
};

const lines = (list, text) => [...list.slice(0, NAMED).map(text), list.length > NAMED ? MOVE_TEXTS.andMore(list.length - NAMED) : null]
  .filter(Boolean).join(' ');

function line({ left, changed, x, name, screen }) {
  const T = MOVE_TEXTS;
  if (left.includes('edited')) return [x === 1 && T.notFinished(name, screen), T.copyEdited(name, screen)].filter(Boolean).join(' ');
  if (x === 2) return T.unsure(name, screen);
  if (changed) {
    const said = (left[0] === 'missing' && T.changedMissing) || (left[0] === 'extra' && T.changedExtra) || T.changedThere;
    return [x && T.notFinished(name, screen), said(name, screen)].filter(Boolean).join(' ');
  }
  const said = ['missing', 'extra', 'outside'].find((k) => left.includes(k));
  return said ? T[said](name, screen) : null;
}

function kept({ left, name, screen, home }) {
  const T = MOVE_TEXTS;
  if (left.includes('missing')) return T.ignoreKeeps(T.ignoreMissing(name, screen, home));
  return T.ignoreKeeps(left.includes('extra') ? T.ignoreExtra(name, screen) : T.ignoreThere(name));
}

/** SRS-36 FR-3.6: the question, what Ignore leaves, and what Go back does. Three units at most. */
export function interruptedText({ moved, total, faults }, can) {
  const T = MOVE_TEXTS;
  const said = faults.filter(line);
  const alone = () => T.putBackDoes(faults.map((f) => f.name), faults[0].screen, faults.some((f) => !f.left.includes('missing')));
  return {
    text: `${T.interrupted(moved, total)} ${said.length ? lines(said, line) : T.nothingMissing}`,
    stays: faults.length ? lines(faults, kept) : null,
    note: (can.back && alone()) || (faults.some((f) => f.left.includes('edited') && f.left.includes('extra')) && T.editedOnlyIgnore)
      || (!can.restore && (faults.length ? T.cantPutBack : T.cantGoBack)) || null,
  };
}
