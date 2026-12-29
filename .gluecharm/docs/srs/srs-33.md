# SRS-33: No chat is removed on a guess about storage

**Document ID:** SRS-33
**Title:** Remove old conversations only when a write does not fit, and say which
**Version:** 0.1
**Status:** For review. Implemented on branch `fix/srs-33-chat-storage`. All automated checks pass (§9.3). Checked by hand in Chrome on 2026-12-29 (AC-8, and the clean-up at the real limit of 5,242,880 characters)
**Last updated:** 2026-12-29
**Repository:** plugin `penpot-wizard`
**Depends on:** SRS-14 (usage ledger), SRS-24 (FR-10.13, "As built: Stored")
**Amends:** SRS-8 §2 (message storage row), SRS-24 "As built: Stored" and its formal table, SRS-14 FR-6.1

## 1. Purpose

A user lost a conversation. The plugin removed old conversations when it guessed that the storage was nearly full, without saying so. With this SRS, a conversation is removed only when the browser refuses a write, only if that makes the write fit, and the panel names it.

## 2. State before this SRS

Line numbers are those of the code before the change.

- Before each save, `saveMessagesToStorage` removed old chats if the storage was over 80% of the quota (`src/utils/messagesStorageUtils.js`).
- The quota was asked for without waiting (`:22-36`). So the first save after a page load used a guess of 5 MB, whatever the machine had (`:58`).
- It counted 2 bytes per character of every key in `localStorage`, not only chats (`:38-53`). The rule fired over 2,097,152 characters.
- Starting a chat is such a save (`conversationActionsStore.js:101`).
- It removed a chat before looking again, and went on while the guess said "over" (`:107-114`). If data that is not chats was over the limit, every other chat went.
- When a new chat started, the open chat was not protected (`:130`).
- When a write was refused, it also removed at least one chat and tried once more, without knowing if that helped (`:151-153`).

**Reproduced** on the code before the change, in a test (`messagesStorage.room.test.js`, AC-1): with 2,200,000 characters of other data and a storage that takes every write, saving a new empty chat logged "Cleaned 2 old conversations to free space", and the chat with 22 messages was gone.

**Not reproduced.** Nothing was run in a browser. It is not proven that this rule removed the user's conversation on 2026-12-29. Other possible causes, not changed here:

- Two panels share `activeConversationId`. "New conversation" in one panel moves the other one out of its chat. The chat looks gone but is still in the history. This follows from the code and was not tried.
- A tab that writes its list before it has handled the other tab's storage event drops the conversation that the other tab created. Its messages stay in storage without an entry. This was simulated with two store instances on one storage, not seen in a browser. It was so before this change and remains.
- A list or a chat that does not parse is read as empty, and a later write can replace it. It needs corrupt data. Suspected, low probability.

**Check for the user's machine.** In DevTools, with the console set to the plugin iframe (this script was not run for this SRS):

```js
(() => {
  const keys = Object.keys(localStorage);
  const chars = keys.reduce((n, k) => n + k.length + localStorage.getItem(k).length, 0);
  let list = []; try { list = JSON.parse(localStorage.getItem('conversationsMetadata') || '[]'); } catch (e) { console.log('The chat list does not parse', e); }
  const ids = new Set(list.map((c) => c.id));
  const of = (p) => keys.filter((k) => k.startsWith(p)).map((k) => k.slice(p.length));
  const msgs = of('messages_v2_'), ledgers = of('usage_v1_');
  const count = (id) => { try { return JSON.parse(localStorage.getItem('messages_v2_' + id)).length; } catch { return 'does not parse'; } };
  console.log('characters in storage', chars, '(old rule fires over 2,097,152)');
  console.log('chat characters', msgs.reduce((n, id) => n + localStorage.getItem('messages_v2_' + id).length, 0));
  console.log('messages without a list entry', msgs.filter((id) => !ids.has(id)).map((id) => [id, count(id)]));
  console.log('ledgers without messages', ledgers.filter((id) => !msgs.includes(id)));
  console.log('list entries without messages', list.filter((c) => !msgs.includes(c.id)).map((c) => c.id));
  console.log('fewer messages stored than counted', list.filter((c) => msgs.includes(c.id) && count(c.id) < c.messageCount).map((c) => [c.id, c.messageCount, count(c.id)]));
})()
```

| What it shows | Reading |
|---|---|
| Total near or above 2.1 million characters; the chat is not in the list, with no messages or ledger left behind | Fits the old 80% rule |
| Total well under 2.1 million, even with the lost chat added | The old rule did not fire. Another cause |
| Messages without a list entry | The list was written over. The chat can be recovered by adding its entry back |
| The chat is still in the history | Nothing was removed |
| Fewer messages stored than counted | Written over after a failed read |

## 3. Scope

**In scope:** when a conversation may be removed, what is written when the storage is full, and what the panel says.

**Out of scope:** two panels at once, corrupt data, export or archive of conversations.

## 4. Requirements

### FR-1: No early clean-up

- **FR-1.1** A write that the browser accepts removes no conversation. The plugin does not estimate the storage.

### FR-2: Making room

- **FR-2.1** When the browser refuses a write because the storage is full, conversations are removed one at a time, oldest by creation date first, until the write fits.
- **FR-2.2** These are never removed: the conversation being written, the open one, and the last two opened in this panel. So the conversation just left is kept on the start page, where none is open, and also after the new one is open (its greeting is a later write). The last two are kept in memory only. A conversation the user deletes is forgotten, and a new conversation that does not start changes nothing. After a reload with a conversation open, that one is known again. After a reload on the start page nothing is remembered, and no conversation is protected; no pointer is stored for this.
- **FR-2.3** If the write cannot fit, none is removed: all that was taken out is put back, newest first. The same applies if a try fails with another error.
- **FR-2.4** A conversation with nothing stored (no messages, no ledger) is not taken out.
- **FR-2.5** A conversation whose messages cannot be put back is removed whole (entry and ledger) and counts as removed. If only its ledger cannot be put back, it stays.

### FR-3: Ledger

- **FR-3.1** A removed conversation loses its messages, list entry and usage ledger together. One that is put back gets all three again, except as in FR-2.5.

### FR-4: Writes of a stored message

- **FR-4.1** `patchMessageInStorage` removes conversations only for the last write of a review (SRS-24 FR-10.13), by FR-2.

### FR-5: Notice

- **FR-5.1** A removal, a save that does not fit and a new conversation that does not fit each show a notice in the panel, also on the start page. It stays until "Got it" or until the panel reloads. A review's last write that cannot fit shows no storage notice; the review card covers it (SRS-24 "As built: Stored").
- **FR-5.2** Title: "Storage is full". Texts:
  - one removed: `An old conversation was removed because storage is full: "Landing page". This cannot be undone.`
  - several: `3 old conversations were removed because storage is full: "A", "B" and "C". This cannot be undone.` Over 5 names: `"A", "B", "C", "D", "E" and 4 more`.
  - not saved: `Your latest messages could not be saved, so they will be missing when you open this conversation again. Delete conversations you no longer need to make room for new messages.`
  - not started: `A new conversation could not be started. Delete conversations you no longer need, then try again.`
- **FR-5.3** A name is the title, else the summary, else "New conversation", cut to 60 characters.

### FR-6: New conversation and list writes

- **FR-6.1** Starting a conversation is one all-or-nothing write: list entry, empty messages, active agent and open conversation. It removes conversations by FR-2. If it cannot fit, no conversation is removed, nothing of the new one stays, the open conversation and agent do not change, and `createNewConversation` returns `null` without a greeting.
- **FR-6.2** A write of a title, summary, sticky skill or message count that does not fit is skipped with a console warning. It removes nothing and does not throw.

### FR-7: Recognising a full storage

- **FR-7.1** `QuotaExceededError`, `NS_ERROR_DOM_QUOTA_REACHED`, code 22 and code 1014 mean the storage is full.

### Non-functional

- **NFR-1** No network call and no storage estimate.
- **NFR-2** One try of the write after each removal.
- **NFR-3** Nothing is stored for the notice.

## 5. Risks and limits

- **A full storage stays full.** The old rule often trimmed early. Now a heavy user reaches the real limit and stays there, and a new message may remove the oldest conversation, with a notice. One write may remove every conversation that is not kept (FR-2.2) if only that makes it fit.
- **An unsaved message is not written again later**, even when there is room. The next message is added to what is stored. The whole list in memory is not written instead, because two panels share `activeConversationId` and the list in memory may belong to another conversation.
- The list entries of removed conversations leave the list after the write fits. When the list itself is what does not fit, one conversation more than needed could be removed.
- Opening a conversation from the start page can fail without a message when the pointer to it does not fit (`activeConversationStore.js`).
- `setActiveAgent` in a handoff can throw when the storage is full.
- A skipped title, summary, sticky skill or count leaves only a console line. A ledger save also fails silently (`usageStorage.js`). Settings stores still throw.
- Another panel's open conversation can be removed.
- If the list cannot be written after a removal, an entry without messages stays.
- Other save errors are only logged.
- When a new conversation does not start, the browser E2E helpers (`src/e2e/`) do not stop; they go on with the conversation that was open.
- After a reload on the start page no conversation is protected, also the one left before the reload (FR-2.2).
- Because up to two recent conversations are kept, a write that would fit only by removing one of them fails, with the "not saved" or "not started" notice.
- With two panels, a switch in the other panel is opened here too, and can take the place of one of the two remembered conversations.
- While room is being made, the conversations taken out exist only in memory. Closing or reloading the page cannot interrupt this, because the loop is synchronous. A browser crash, a killed process or a power cut in that moment can lose them without a notice, and leave list entries without messages. It is worst when the write never fits, because then every candidate has been taken out. A backup would need the room that is missing.
- A review's last write that cannot fit shows no storage notice; only the review card says so.
- The causes listed as not reproduced in §2.

## 6. Decisions (taken for the product owner, can be reversed)

| ID | Decision |
|---|---|
| D-1 | No early clean-up at all |
| D-2 | Oldest by creation date, not by last use |
| D-3 | No question before a removal, a notice after it |
| D-4 | The notice is kept in memory until dismissed |
| D-5 | 5 names, then "and n more" |
| D-6 | The word "conversation", as in the rest of the interface |
| D-7 | A title or count write never removes a conversation; starting one may |
| D-8 | "Not saved" is shown only for a full storage |
| D-9 | Decided 2026-12-29: the conversation just left is protected, because the reported loss happened when a new conversation was started. Kept in memory: the last two opened |

## 7. Acceptance criteria

| ID | Criterion | Tested in |
|---|---|---|
| AC-1 | A write that the storage takes removes nothing, also with more data than the old limit | `messagesStorage.room.test.js` |
| AC-2 | Conversations go oldest first, one at a time, only as many as needed | `messagesStorage.room.test.js` |
| AC-3 | The written, the open and the last two opened conversations stay, even when they are the oldest; so the one just left stays when a new one starts, also when its greeting is what does not fit | `messagesStorage.room.test.js`, `srs33.newChat.test.js` |
| AC-4 | A write that cannot fit leaves every conversation as it was; also after another error | `messagesStorage.room.test.js`, `aiReviewStore.test.js` |
| AC-5 | The ledger goes and comes back with its conversation | `messagesStorage.room.test.js` |
| AC-6 | A stored message write removes only when allowed, and stops at the first fit | `messagesStorage.patch.test.js` |
| AC-7 | Every form of the full storage error is recognised, others are not | `storageQuota.test.js` |
| AC-8 | The notice shows the texts of FR-5, also on the start page, and can be dismissed. Manual check: it fits a 320 px panel (done 2026-12-29) | `storageNoticeStore.test.js`, `StorageNotice.test.jsx`, `Chat.note.test.jsx`, `messagesStorage.room.test.js` |
| AC-9 | Starting a conversation is all or nothing; list writes do not throw | `srs33.newChat.test.js` |
| AC-10 | A conversation that cannot be put back is removed whole and named | `messagesStorage.room.test.js` |

## 8. Implementation

| File | Change |
|---|---|
| `src/utils/chatRoom.js` | New. `writeWithRoom` (FR-2, FR-3) |
| `src/utils/storageQuota.js` | New. `isQuotaError`, also used by `skillsStore.js` |
| `src/stores/storageNoticeStore.js` | New. The notice and its texts |
| `src/components/Chat/StorageNotice/` | New. The notice, placed by `Chat.jsx` |
| `src/utils/messagesStorageUtils.js` | The estimate and the 80% rule are gone; message writes take `keep` |
| `src/stores/conversationActionsStore.js` | FR-6.1 |
| `src/stores/conversationsMetadataStore.js` | FR-6.2, `conversationLabel` |
| `src/stores/activeConversationStore.js` | Remembers the last two opened and passes them as kept (FR-2.2) |
| `StartPage.jsx`, `ConversationHistoryPanel.jsx` | Use `conversationLabel` |

Changed expectations in existing tests: in `aiReviewStore.test.js`, "full with nothing to delete" now expects one write instead of two (a retry follows only a removal), and "a review cleans up at most once" now uses a storage that fits after `older1` goes. The case of a storage that never fits has its own test.

## 9. Formal verification

Model: [`specs/lean/srs33/Srs33/Room.lean`](../../../specs/lean/srs33/Srs33/Room.lean) (Lean 4). Which conversations a write removes is a function of the list and of "does it fit once these are gone". Nothing is assumed about that second function, because the browser's limit cannot be read.

### 9.1 Requirements covered

| Theorem | What it states | Covers |
|---|---|---|
| `fits_removes_nothing`, `fits_state_unchanged` | A write that fits removes nothing and leaves the state as it was | FR-1.1, AC-1 |
| `removed_is_prefix`, `removed_is_shortest` | The removed ones are the first candidates, the write fits after them, and after no shorter run | FR-2.1, AC-2 |
| `kept_never_removed` | A conversation in the keep list is never removed | FR-2.2, AC-3 |
| `none_iff_never_fits`, `not_written_unchanged` | It gives up exactly when no run fits; then nothing changes and nothing is reported | FR-2.3, AC-4 |
| `in_step`, `no_orphan_ledger`, `removed_had_data` | A removed conversation loses messages, ledger and entry together; the others keep all three; one with nothing stored is not removed | FR-2.4, FR-3.1, AC-5 |
| `no_cleanup_no_removal` | Without leave to clean up, nothing is removed | FR-4.1, AC-6 |

Four `decide` examples check small cases.

### 9.2 Not covered (not formalized)

- The browser's real limit.
- A put-back that fails (FR-2.5, AC-10), the order of the put-back, and other errors during a try.
- A crash or power cut while conversations are taken out: they are then only in memory (§5).
- Recognising the error (FR-7, AC-7), the notice (FR-5, AC-8), new conversations and list writes (FR-6, AC-9), NFR-1 to NFR-3.
- Other tabs.
- Which conversations are in the keep list (FR-2.2). The model takes any list; `srs33.newChat.test.js` checks it.
- "Oldest first" is the order the model is given; one example and the unit tests check it.
- The JavaScript itself. The unit tests check it.

### 9.3 Checks (2026-12-29, from the repo root)

```
npm run test:formal:srs33
```

Result: build completed successfully (Lean 4.37.1), no `sorry`. The theorems use only `propext`, `Classical.choice` and `Quot.sound`. They are proofs for lists of any length, so they have no bounds; the examples check only what they list. `npm run check:traceability` covers only SRS-3, so it is no evidence for SRS-33.

Eight rules were broken one at a time in a scratch copy: clean up although the write fits, remove one more than needed, kept ones are candidates, remove although it never fits, the ledger stays, clean up without leave, newest first, conversations with nothing stored are candidates. All eight copies failed to build.

| Check | Result |
|---|---|
| Targeted tests (28 files: the new ones and those of the code that was touched) | 306 passed |
| `eslint` on the changed JavaScript files | No errors |
| Changes that break the JavaScript, one at a time: taken conversations not put back (two ways), kept list ignored, always one removed, clean-up flag ignored, newest first, ledger left, new chat keeps nothing, no undo of messages, list entry or agent, list write throws | All 12 made tests fail |
| After the review: put-back oldest first, and no undo of the open conversation | Each made its new test fail |
| The kept list, one change at a time: the one before not kept, not passed on a new message, not forgotten on delete, recorded before the load succeeds, new conversation or review write keeps only the open one | All 6 made tests fail |
| `npm run check:traceability` (SRS-3 only) | OK |
| The parts of `npm run test:all`, run separately on the final code (Node 26) | `vitest run`: 277 files, 5,298 passed, 73 expected fail, 10 skipped. `eslint . --quiet`, `npm run build`, `check:traceability`, `check:readme` and `test:formal`: all passed |
