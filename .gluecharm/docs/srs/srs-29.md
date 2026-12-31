# SRS-29: A quieter header in Settings

**Document ID:** SRS-29
**Title:** Hide Diagnosis, Conversation history and New conversation in the chat header while Settings is open
**Version:** 0.4 (FR-3.3: focus after opening a conversation)
**Status:** Approved for implementation by the product owner on 28 December 2026 (D-1: right corner). Implemented on 29 December 2026, on `develop`. Checked in Penpot on 30 December 2026 (§6): everything passes. The title that stayed "Close settings" after a click was repaired and passed the same day. Formal model written and checked (§8)
**Last updated:** 2026-12-30
**Author:** drafted by an AI agent for the product owner
**Depends on:** SRS-19 (header buttons, one panel at a time)
**Amends:** SRS-19 FR-1.1: the Diagnosis button is not shown while Settings is open. SRS-19 FR-2.3 stays as it is in the stores, but the header no longer offers a way to go straight from Settings to another panel.

## 1. Purpose

While the user is in Settings, the header still shows Diagnosis, Conversation history and New conversation. They have nothing to do with settings and take attention away from the only header button that matters there: close. This SRS hides them until Settings is closed.

## 2. Current state

Read in the code on 28 December 2026, before this change.

- `src/components/Chat/Header/Header.jsx` always shows four buttons: Diagnosis, Settings, Conversation history, New conversation. The Settings button becomes "Close settings" while the panel is open.
- **New conversation** does not close Settings. It clears the chat behind the panel, so the user sees nothing happen (`goToNewConversation` in `src/stores/conversationActionsStore.js`).
- Closing Settings plays a 0.3 s animation. `$isSettingsPanelOpen` stays true until it ends.
- Settings also opens by itself when there is no AI connection (`Chat.jsx`), and from **Review** in the file-skills notice (`SettingsPanel.jsx`).
- The header title shows the name of the button under the pointer. It is cleared only when the pointer leaves that button, and a button that is removed does not report that.

## 3. Scope

**In scope:** the buttons and title of the chat header while Settings is open.

**Out of scope:** the header while Diagnosis or Conversation history is open (it stays as it is), the tabs and content of Settings, and what the buttons do.

## 4. Functional requirements

### FR-1: Buttons

- **FR-1.1** While Settings is open, the header SHALL NOT show Diagnosis, Conversation history or New conversation. They are not rendered, so the keyboard and screen readers cannot reach them either.
- **FR-1.2** They SHALL stay hidden until the closing animation has ended (`$isSettingsPanelOpen` is false).
- **FR-1.3** The "Close settings" button SHALL always be shown while Settings is open, also when there is no AI connection.
- **FR-1.4** When Settings has closed, all four buttons SHALL be back, in the same order as before.
- **FR-1.5** This SHALL hold however Settings was opened: from the header, by itself, or from the file-skills notice.

### FR-2: Title and focus

- **FR-2.1** If the pointer was on a button that gets hidden, the header SHALL forget that hover. The title reads "Settings", and the old name does not come back when Settings closes.
- **FR-2.2** When the user opens Settings with the keyboard, focus SHALL stay on the same button, which is now "Close settings".

### FR-3: Panels and recent conversations

- **FR-3.1** While Settings, Conversation history or Diagnosis is open, the page behind it SHALL be inert. The dialog that stops a running answer stays usable.
- **FR-3.2** Delete conversation SHALL ask first: "Delete this conversation? It cannot be undone." with Delete and Cancel. Cancel and Escape keep the conversation and return the focus to the button.
- **FR-3.3** A recent conversation SHALL be a button, so it opens by keyboard as well as by pointer. After a conversation is opened from the history panel, also after confirming the stop of an answer being written, the panel closes and the focus is in the message box.

## 5. Non-functional requirements

- **NFR-1** The change is in the header only. The panel stores and their exclusivity (SRS-19 FR-2.3) do not change.
- **NFR-2** No new setting, dependency or text.

## 6. Acceptance criteria

| ID | Criterion | Covers | Status |
|---|---|---|---|
| **AC-1** | With Settings open, "Close settings" is the only button in the header | FR-1.1, FR-1.3 | Validated: `SRS-29 AC-1 "Close settings" is the only button in the header` |
| **AC-2** | After a click on "Close settings" the other buttons are still absent. When the panel has closed, the header shows Diagnosis, Settings, Conversation history and New conversation, in that order | FR-1.2, FR-1.4 | Validated: `SRS-29 AC-2 the buttons stay hidden while closing and come back in order afterwards`. The test makes the store call that ends the animation; it does not play it |
| **AC-3** | AC-1 also holds when Settings is opened through the store, and with no AI connection | FR-1.3, FR-1.5 | Validated: `SRS-29 AC-3 also when Settings is opened through the store` and `SRS-29 AC-3 also with no AI connection` |
| **AC-4** | With the pointer on New conversation, Settings opens by itself: the title reads "Settings". After closing, the title is not "New conversation" unless the pointer is on that button or it is the current title | FR-2.1 | Validated: `SRS-29 AC-4 forgets the hover on … when Settings opens by itself` (5 cases) and `SRS-29 AC-4 after a hover on the gear the title is right and hover still works`. Simulated pointer events |
| **AC-5** | Opening Settings from the keyboard leaves focus on "Close settings" | FR-2.2 | Validated: `SRS-29 AC-5 stays on the same button, now "Close settings"`. Focus plus a click event, not a real key press |
| **AC-6** | With Diagnosis or Conversation history open, the header shows the same four buttons as today | §3 | Validated: `SRS-29 AC-6 Diagnosis open shows the same four buttons` and `SRS-29 AC-6 Conversation history open shows the same four buttons` |

The tests are in `src/components/Chat/Header/__tests__/Header.settings.test.jsx` and run in jsdom. The SRS-19 AC-2 test in `Header.fileTree.test.jsx` clicked "Open conversation history" while Settings was open. It now checks that this button is absent, opens history through the store, and also checks going from history to Settings.

`npm run test:all` passed on 29 December 2026 with Node 26.15.1, the major version in `.nvmrc`.

Checked by hand in Penpot on 2026-12-30 (build 16:14:56Z of `93ccae0`):

| Check | Result |
|---|---|
| a) Right corner (D-1) | Pass. The button is 32 x 32 px, from x 432 to 464 in a 480 px panel, and also in the right corner at 320 px |
| b) Buttons after the real animation | The buttons come back in the right order after about 0.3 s. **Fail for the title:** after closing with a click and a still pointer it stays "Close settings" until the pointer moves (`src/components/Chat/Header/Header.jsx`, about line 56). *Repaired since; checked again the same day: passes* |
| c) Title when the header moves under a still pointer | Pass. Settings was opened with a key press while the pointer rested on the header |
| d) Real Enter and Space | Pass. Both open Settings, focus goes to "Close settings" and the ring is visible |

## 7. Decisions

| ID | Question | Recommendation | Status |
|---|---|---|---|
| **D-1** | Where does "Close settings" sit when the others are hidden? | **In the right corner**, where people look for a close button. The cost: when Settings has closed, New conversation is back in that spot, so a slow second click could start a new conversation. The old one stays in the history. The alternative is to keep the button where the gear was, with an empty space to its right | Confirmed by the product owner, 2026-12-28: right corner |

## 8. Formal verification

Model: [`specs/quint/srs29_settings_header.qnt`](../../../specs/quint/srs29_settings_header.qnt), Quint 0.33.0. It models the phases of the Settings panel (closed, open, closing), the other panels, the button under the pointer, and Settings opening by itself at any time.

### 8.1 Covered

| Requirement | Invariant | Guard switched off to test it |
|---|---|---|
| FR-1.1, FR-1.5, AC-1, AC-3 | `inv_hidden`, `inv_no_stray_click` (no hidden button is ever clicked while Settings is up) | `G_HIDE` |
| FR-1.2, AC-2 | `inv_hidden` | `G_CLOSING` |
| FR-1.3, AC-1, AC-3 | `inv_exit` | `G_EXIT` |
| FR-1.4, AC-2 (not the order) | `inv_back` | `G_BACK` |
| FR-2.1, AC-4 | `inv_hover` | `G_HOVER` |

### 8.2 Not covered

- FR-2.2, AC-5 (focus) and the button order in FR-1.4: browser and layout behaviour, checked by component tests.
- FR-3.1, FR-3.2, FR-3.3: DOM focus and event behaviour, not modelled. Component tests (`Chat.inert.test.jsx`, `StartPage.test.jsx`, `ConversationHistoryPanel.test.jsx`).
- AC-6: the model lets the other panels open with all buttons shown, but has no invariant for it. Component test.
- NFR-1, NFR-2 and D-1: scope and visual layout, checked in review.

### 8.3 Checks

```
npm run test:formal:srs29
```

This runs `quint typecheck`, then `quint run specs/quint/srs29_settings_header.qnt --invariant=all_inv --max-samples=5000 --max-steps=25`. Quint must be on `PATH`.

Result, 28 December 2026:

- Typecheck: no errors.
- Simulation: no violation in 5,000 random traces of 25 steps.
- Mutants: with each of the five guards set to `false` in a scratch copy, its invariant was violated (same bounds).
- Witnesses: `w_closing`, `w_reclosed` and `w_other_after` were all violated, so those states are reached (same bounds).
- Exhaustive check (`quint verify`): not run, because this machine has no Java runtime.

This is a bounded random check of an abstract model. It is evidence, not proof, and it does not show that the code matches the model.

## 9. Document history

| Version | Date | Changes |
|---|---|---|
| 0.1 | 2026-12-28 | First draft for review |
| 0.2 | 2026-12-28 | D-1 decided: right corner. Approved for implementation |
| 0.3 | 2026-12-29 | Implemented on `develop`. AC statuses with their tests |
| 0.4 | 2026-12-31 | Fault fixed, not a new requirement: Escape closes Settings, as the Close settings button does, and the focus goes to that button. Escape in a text field, a list or the delete question of a skill stays theirs, and it does nothing while the setup is incomplete |
