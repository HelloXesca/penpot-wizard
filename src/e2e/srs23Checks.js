// E2E-only. Registers the SRS-23 measurement checks. They are started one group at a time, never by
// "Run all". Each harness timeout is longer than the check's own bounded waits, so a check ends and
// cleans up by itself.
import { signalChecks } from './srs23Signals.js';
import { readChecks } from './srs23Reads.js';
import { libraryChecks } from './srs23Library.js';
import { searchChecks } from './srs23Search.js';

export const SRS23_GROUPS = Object.freeze(['srs23-signals', 'srs23-reads', 'srs23-person-local', 'srs23-person-remote', 'srs23-lib-watch', 'srs23-lib-writer', 'srs23-search']);

export function addSrs23Checks(add) {
  const check = (group, id, ac, name, run, timeoutMs) => add(group, id, ac, name, run, { timeoutMs });
  const [signals, reads, local, remote, watch, writer, search] = SRS23_GROUPS;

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
}
