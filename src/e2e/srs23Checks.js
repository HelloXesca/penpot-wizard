// E2E-only. Registers the SRS-23 measurement checks. They are started one group at a time, never by
// "Run all". Each harness timeout is longer than the check's own bounded waits, so a check ends and
// cleans up by itself.
import { signalChecks } from './srs23Signals.js';
import { readChecks } from './srs23Reads.js';
import { libraryChecks } from './srs23Library.js';
import { searchChecks } from './srs23Search.js';
import { indexChecks } from './srs23Index.js';
import { scaleChecks } from './srs23Scale.js';
import { libraryCheckChecks } from './srs23Libraries.js';
import { screenChecks } from './srs23Screens.js';
import { commentChecks } from './srs23Comments.js';

export const SRS23_GROUPS = Object.freeze(['srs23-signals', 'srs23-reads', 'srs23-person-local', 'srs23-person-remote', 'srs23-lib-watch', 'srs23-lib-writer', 'srs23-search', 'srs23-index', 'srs23-scale', 'srs23-libraries', 'srs23-screens', 'srs23-comments', 'srs23-comments-person']);

export function addSrs23Checks(add) {
  const check = (group, id, ac, name, run, timeoutMs) => add(group, id, ac, name, run, { timeoutMs });
  const [signals, reads, local, remote, watch, writer, search, index, scale, libraries, screens, comments, commentsPerson] = SRS23_GROUPS;

  check(signals, 'SIG-control-none', 'SRS-23 T-1', 'no change: saves and revn over 8 s', signalChecks.control, 120000);
  check(signals, 'SIG-script', 'SRS-23 T-1/T-2', 'signals after scripts: no change, create, rename, move', signalChecks.script, 300000);
  check(signals, 'SIG-tool-shape', 'SRS-23 T-1 (tools)', 'signals after draw, modify, delete tools', signalChecks.toolShape, 300000);
  check(signals, 'SIG-tool-tokens', 'SRS-23 T-1 (tokens)', 'signals after token set tools', signalChecks.toolTokens, 300000);
  check(signals, 'SIG-tool-colour', 'SRS-23 T-1 (colours)', 'signals after a library colour change and back', signalChecks.toolColour, 240000);
  check(signals, 'SIG-tool-other-page', 'SRS-23 T-1 (other page)', 'signals after a new page and a shape on it', signalChecks.toolOtherPage, 300000);
  check(signals, 'SIG-tool-comment', 'SRS-23 T-1 (comment)', 'signals after add-comment', signalChecks.toolComment, 180000);

  check(reads, 'T5-library-list', 'SRS-23 T-5', 'listing components per library and combination', readChecks.libraryList, 600000);
  check(reads, 'T4-index-read', 'SRS-23 T-4', 'reading the index fields, with and without the main shape', readChecks.indexRead, 600000);
  check(reads, 'FULL-first-read', 'SRS-23 AC-2 (first read)', 'everything a first index reads: time and payload', readChecks.fullRead, 1800000);
  check(reads, 'TURN-start-check', 'SRS-23 AC-2 (turn start)', 'turn-start check: connected libraries only (limit 1 s, FR-2.8)', readChecks.turnStart, 600000);
  check(reads, 'BACKGROUND-read', 'SRS-23 AC-2 (background read)', 'background read: comments and library lists (limit 10 s, FR-2.10)', readChecks.backgroundRead, 600000);
  check(reads, 'CATCHUP-one-change', 'SRS-23 AC-2 (catch-up)', 'signal delay plus re-read after one write (limit 10 s)', readChecks.catchUp, 1800000);

  check(local, 'PERSON-edit', 'SRS-23 T-1/T-2 (user)', 'PERSON: move, undo and delete in this tab', signalChecks.personEdit, 900000);
  check(remote, 'REMOTE-edit', 'SRS-23 T-1 (other session)', 'PERSON: edit from a second tab or account', signalChecks.remoteEdit, 400000);
  check(remote, 'REMOTE-comment', 'SRS-23 FR-2.10 (comment)', 'PERSON: comment from a second tab or account', signalChecks.remoteComment, 500000);
  check(watch, 'LIB-watch', 'SRS-23 T-3', 'PERSON: library edits seen without a reload', libraryChecks.watcher, 600000);
  check(writer, 'LIB-writer', 'SRS-23 T-3 (writer)', 'library writer: six edits to its own items', libraryChecks.writer, 400000);

  check(search, 'SEARCH-off', 'SRS-23 step 2', 'switch off: /project is refused and nothing is read', searchChecks.off, 120000);
  check(search, 'SEARCH-glob-read', 'SRS-23 AC-18', 'every path of glob opens with read', searchChecks.globRead, 600000);
  check(search, 'SEARCH-read-grep', 'SRS-23 AC-18/AC-15', 'a word of an item is found by grep', searchChecks.readGrep, 600000);
  check(search, 'SEARCH-timing', 'SRS-23 NFR-1/AC-2', 'load, tree and search times', searchChecks.timing, 600000);
  check(search, 'SEARCH-read-only', 'SRS-23 AC-8', 'searching changes nothing', searchChecks.readOnly, 600000);

  check(index, 'INDEX-gate', 'SRS-23 AC-12', 'privacy gate closed: nothing is read', indexChecks.gate, 120000);
  check(index, 'INDEX-first-build', 'SRS-23 AC-2 (T-4)', 'first index build, 5 runs', indexChecks.firstBuild, 600000);
  check(index, 'INDEX-search-time', 'SRS-23 AC-2/NFR-1', 'search times from the built index', indexChecks.searchTime, 600000);
  check(index, 'INDEX-memory', 'SRS-23 AC-2/NFR-2', 'size of the index in characters', indexChecks.memory, 600000);
  check(index, 'INDEX-summary', 'SRS-23 AC-9', 'the turn summary: size and counts', indexChecks.summary, 600000);
  check(index, 'INDEX-write', 'SRS-23 AC-3', 'partial after a write, complete after the catch-up (writes and removes a token set)', indexChecks.write, 600000);
  check(index, 'INDEX-kinds', 'SRS-23 AC-3/FR-2.4', 'kinds of change that mark the file (draws and removes marker shapes)', indexChecks.kinds, 900000);
  check(index, 'INDEX-late-change', 'SRS-23 AC-3', 'a write during a slow update (writes and removes a token set)', indexChecks.lateChange, 600000);
  check(index, 'INDEX-wait', 'SRS-23 AC-19', 'waitForFresh (writes and removes a token set)', indexChecks.wait, 600000);
  check(index, 'INDEX-lists', 'SRS-23 FR-5.3/AC-5', 'library lists, and the status with a connected library', indexChecks.lists, 600000);
  check(index, 'INDEX-read-only', 'SRS-23 AC-8/AC-12', 'building and searching change nothing', indexChecks.readOnly, 600000);
  check(index, 'CARD-create', 'SRS-23 AC-19', 'the question before creating (draws shapes, makes and removes components)', indexChecks.card, 600000);
  check(index, 'NOTE-limit', 'SRS-23 AC-11', 'the note limit, ours and Penpot\'s (makes and removes a component)', indexChecks.noteLimit, 600000);

  // one at a time, chosen by args.check: see srs23Scale.js
  check(scale, 'SCALE-comments-make', 'SRS-23 AC-2', 'adds marker comment threads up to args.target (default 300)', scaleChecks.commentsMake, 1500000);
  check(scale, 'SCALE-comments-read', 'SRS-23 AC-2/FR-2.10', 'list and read times of the comment threads', scaleChecks.commentsRead, 2400000);
  check(scale, 'SCALE-comments-remove', 'SRS-23 AC-2', 'removes its own marker threads', scaleChecks.commentsRemove, 1500000);
  check(scale, 'SCALE-screens-make', 'SRS-23 AC-2', 'adds boards of 100 layers on 4 pages up to args.target (default 2000)', scaleChecks.screensMake, 1500000);
  check(scale, 'SCALE-screens-read', 'SRS-23 AC-2/NFR-2', 'reading, rendering and searching the screens', scaleChecks.screensRead, 900000);
  check(scale, 'SCALE-library-check', 'SRS-23 AC-2/FR-2.8', 'connected list and hash of each connected library', scaleChecks.libraryCheck, 600000);

  check(libraries, 'LIB-check-time', 'SRS-23 AC-2/FR-2.8', 'time of the turn-start check, 5 turns', libraryCheckChecks.checkTime, 600000);
  check(libraries, 'LIB-complete', 'SRS-23 AC-17(1)', 'complete after a check in time', libraryCheckChecks.complete, 600000);
  check(libraries, 'LIB-slow', 'SRS-23 AC-17(2)', 'a slow and a failed check: partial, labelled with the age', libraryCheckChecks.slow, 600000);
  check(libraries, 'LIB-never', 'SRS-23 AC-17(4)', 'never checked: still being indexed', libraryCheckChecks.never, 600000);
  check(libraries, 'LIB-own-file', 'SRS-23 FR-2.8', 'the open file is not a library', libraryCheckChecks.ownFile, 600000);
  check(libraries, 'LIB-search', 'SRS-23 AC-15/AC-18', 'every path of /libraries opens, a word is found', libraryCheckChecks.search, 900000);
  // first: it needs a file that was just loaded
  check(screens, 'SCREENS-fresh', 'SRS-23 AC-15', 'reload Penpot first: pages never opened give the same layers as opened ones', screenChecks.fresh, 600000);
  check(screens, 'SCREENS-build', 'SRS-23 AC-2/AC-13', 'first read of the screens: time, pages counted up, longest slice', screenChecks.build, 600000);
  check(screens, 'SCREENS-search', 'SRS-23 AC-15/AC-18', 'paths open; layer names and texts are found', screenChecks.search, 900000);
  check(screens, 'SCREENS-catch-up', 'SRS-23 AC-2/AC-3', 'partial after a write, then found (draws and removes a marker shape)', screenChecks.catchUp, 600000);
  check(screens, 'SCREENS-other-page', 'SRS-23 AC-3', 'a shape drawn on a page that is not open is found', screenChecks.otherPage, 600000);
  check(screens, 'SCREENS-during-read', 'SRS-23 AC-3', 'a write between two messages of a read (draws and removes a marker shape)', screenChecks.duringRead, 600000);
  check(screens, 'SCREENS-idle', 'SRS-23 FR-2.5', 'no screen is read while nobody needs it (draws and removes a marker shape)', screenChecks.idle, 600000);
  check(screens, 'SCREENS-read-only', 'SRS-23 AC-8', 'reading the screens changes nothing', screenChecks.readOnly, 600000);
  check(comments, 'COMMENTS-read', 'SRS-23 AC-2/FR-2.10', 'time until the comments are read and clean', commentChecks.read, 600000);
  check(comments, 'COMMENTS-turn', 'SRS-23 AC-17(6)', 'slow and failing comment reads: the turn starts, the answer says so', commentChecks.turn, 600000);
  check(comments, 'COMMENTS-agent', 'SRS-23 FR-2.10', 'a comment added by tool is dirty at once and found (adds and removes a marker thread)', commentChecks.agent, 600000);
  check(commentsPerson, 'COMMENTS-other', 'SRS-23 AC-17(5)', 'PERSON: a comment from a second tab is found in the next turn', commentChecks.other, 600000);
}
