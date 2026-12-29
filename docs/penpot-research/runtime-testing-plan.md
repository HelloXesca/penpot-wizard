# Runtime testing plan

**Date:** 25 December 2026
**Status:** panel tests run on 25 December 2026 (see [Results](#results)). The tests inside Penpot have not been run yet.
**Question:** does the plugin really get slower when it does a lot of work, and if so, which work causes it?
**Out of scope:** the quality of the agents' designs, and the response time of the AI models.

## Summary

- The plugin works in two places: Penpot's own tab and the plugin panel. Heavy work in the first can freeze the Penpot canvas. Heavy work in the second makes the chat stutter.
- Almost nothing is isolated. The only Web Worker in the code runs skill search.
- The strongest suspects on the **Penpot side** are reading the file tree, reading the whole page for an agent, and the design check that runs after every save or selection.
- In the **panel**, the tests confirmed two slowdowns: formatting long answers while they stream, and redrawing the whole chat for each new message. Both get worse as the text or the chat grows.
- The first knowledge base search in a session takes 4 to 8 seconds. Almost all of that is **waiting for a download**, not computing.
- Saving chats, tracking costs, showing tool results and the design rules turned out to be fast enough on the test computer.
- Next: tests T0 to T6 in Penpot. The Penpot side is still based on reading the code only.

## Where the work happens

| Place | What runs there | What a freeze looks like |
|---|---|---|
| **Penpot's tab** (`plugin.js`) | Reading and writing shapes, agent scripts, asking Penpot for exports | The canvas stops responding |
| **Plugin panel** (the React app) | Chat, storage, design rules, knowledge base, picture analysis | The chat stutters, and Stop and scrolling respond late |
| **Web Worker** | Skill search only ([grepRunner.js](../../src/skills/grepRunner.js)) | None: it is stopped after 1 second |
| **Network** | AI models, prices, embedding model download | Waiting, but nothing freezes |

Moving work to a Web Worker only helps the panel. Code that uses the `penpot` object must stay in Penpot's tab, so there the options are to read less, read less often, or split the work into short pieces.

**To confirm (T0):** the panel is an iframe from another site, so Chrome normally gives it a separate process. If a browser doesn't, heavy panel work would freeze Penpot too, and the panel suspects would matter more.

## What we know so far

### Panel measurements

The full numbers are in [Results](#results). In short:

| Suspect | Verdict |
|---|---|
| U1: long answers while streaming | **Confirmed** |
| U2: redrawing the chat | **Confirmed** |
| U3, U4: knowledge base | **Slow, but mostly waiting for a download.** One 8 s freeze seen once, cause unknown |
| U9: file tree drawing | **Confirmed for large files.** Thumbnails not tested |
| U8, U10: design rules, picture analysis | Close to the limit on a fast computer |
| U5, U6, U7: saving, tool results, costs | **Ruled out** at the sizes tested |
| U11, U12: backup engine, app loading | Not tested in this round |

### From earlier research in Penpot

From [researchdesigner.md](researchdesigner.md), with 2,000 generated components:

- Creating them took about 11.6 minutes. Only 210 s of the 697 s was script work.
- Batches slowed from 2 s for the first to 43 s for the last, so **the cost grows with the size of the file**.
- The slowest reply from the plugin took 10 s.

## Candidates in Penpot's tab

"Confidence" is how sure the code makes us that the work can be heavy. It doesn't mean the problem has been measured.

| ID | Work | When it runs | Why it may be slow | Confidence |
|---|---|---|---|---|
| **P1** | Read the file tree: `readFileTree` in [fileTreeHandlers.js](../../src/plugin/fileTreeHandlers.js) | Opening or refreshing File hierarchy | Reads up to 2,000 layers in one go, for up to **4 s**, without giving Penpot a turn | High |
| **P2** | Read the whole page: `getCurrentPage` in [mainHandlers.js](../../src/plugin/mainHandlers.js) | An agent calls the current-page tool | No limit. Reads every shape on the page **and every shape inside every local component**. Removing duplicates compares each component with the others. The large reply then goes to the panel, the model and chat storage | High |
| **P3** | Read shapes for the design check: `buildLintTree` in [beautyTree.js](../../src/plugin/beautyTree.js) | 800 ms after a save, selection or page change, outside an agent's turn, if checks are on | Blocks for up to about 120 ms each time and repeats while the user works. It reads again even if nothing in the design changed, for example on a new selection. It also looks up as many as 500 earlier shapes, outside that time limit | High |
| **P4** | List every shape before and after a script: `snapshotIds` in [scriptRunner.js](../../src/plugin/script/scriptRunner.js) | Every agent script, twice | Grows with the page, not with the script. It may explain part of the 2 s to 43 s slowdown | Medium |
| **P5** | Check the layout: `handleCheckLayout` in [reviewHandlers.js](../../src/plugin/reviewHandlers.js) | An agent checks its work | Up to 4,000 shapes with no time limit, and the analysis also runs in Penpot's tab | Medium |
| **P6** | Track what the agent changed: [touched.js](../../src/plugin/api10/touched.js) | Every write by an agent | Extra lookups of shapes, parents and children: up to 200 per reply | Low to medium |
| **P7** | Export pictures: [lookAtHandlers.js](../../src/plugin/lookAtHandlers.js) | Previews, thumbnails, visual checks | One at a time by design. The cost is mostly Penpot's | Low to medium |
| **P8** | Long scripts: [guard.js](../../src/plugin/script/guard.js) and [config.js](../../src/codeMode/config.js) | Agent scripts | They hand control back about every 50 ms where they can, but may block for up to 5 s | Low, by design |
| **P9** | Save a version first: `ensureCheckpoint` in [turnState.js](../../src/plugin/api10/turnState.js) | Before the first script or destructive change in a turn | A wait on Penpot that probably grows with the file | Unknown |

**What we could try**

- **P1:** read in pieces of about 30 ms with a pause between them. Or load only the pages and top layers, and read deeper layers when someone expands them.
- **P2:** use the same 200-shape limit as the newer page tool ([pages.js](../../src/plugin/api10/pages.js)), send component names without their inner shapes, and remove duplicates with a `Map`.
- **P3:** remember that the design is unchanged and skip the read. Read in pieces. Wait longer on pages where the last read hit its time limit.
- **P4:** first measure its share of a script's time. Then consider skipping the full list on large pages, or when a script only uses calls that already report what they create.
- **P5:** add a time limit and move the analysis to the panel, as the design check already does.

## Candidates in the plugin panel

| ID | Work | When it runs | Why it may be slow | Confidence |
|---|---|---|---|---|
| **U1** | Format a streaming answer: [streamingMessageUtils.js](../../src/utils/streamingMessageUtils.js), [SafeMarkdown.jsx](../../src/components/Chat/ChatMessages/SafeMarkdown.jsx) | Every piece of text from the model | The whole answer is formatted again each time. Updates aren't grouped, so a fast model can trigger several per frame | Confirmed |
| **U2** | Redraw the chat: [MessageHistory.jsx](../../src/components/Chat/ChatMessages/MessageHistory.jsx) | Every new message, and opening a chat | The list is protected as a whole, but not message by message. One new message formats all of them again | Confirmed |
| **U3** | Load the knowledge base: [ragUtils.js](../../src/utils/ragUtils.js) | First search in each one | Unpacks (1.6 MB to about 4 MB, and 4.2 MB to about 13 MB), parses and rebuilds the index in the panel. Two searches at once can load it twice, because it is only remembered once loading ends | High |
| **U4** | Turn a search into numbers (embeddings), same file | Every knowledge base search | Uses TensorFlow.js in the panel, and has to download its model from the network | Medium |
| **U5** | Save a chat: [messagesStorageUtils.js](../../src/utils/messagesStorageUtils.js) | Every message | Reads and rewrites the whole chat, and reads **everything** in local storage to estimate the space used. All of it blocks | Medium to high |
| **U6** | Draw tool calls: [ToolCallDetails.jsx](../../src/components/Chat/ChatMessages/ToolCallDetails/ToolCallDetails.jsx) | Every text update while an agent works | Collapsed rows still prepare and draw their full content. Small results were fast, but **large results (P2) are untested** | Medium |
| **U7** | Record the cost: [usageStore.js](../../src/stores/usageStore.js), [AgentBadge.jsx](../../src/components/Chat/ChatMessages/AgentBadge/AgentBadge.jsx) | Start and end of every model step | Rewrites the whole cost list (up to 2,000 entries). Every agent badge in the chat then searches that list again | Medium |
| **U8** | Apply the design rules: [beautyLint.js](../../src/plugin/beautyLint.js) | After each P3 read | All rules run in the panel, on up to 4,000 shapes | Medium |
| **U9** | Draw the file tree: [FileTreePanel.jsx](../../src/components/FileTreePanel/FileTreePanel.jsx) | Expand all, and each batch of thumbnails | Draws every expanded row, even off screen. New thumbnails update the whole panel | Medium |
| **U10** | Analyse a picture: [boardAnalysis.js](../../src/utils/boardAnalysis.js) | Analyse button | Goes through the pixels of a picture up to 1,024 px in the panel | Low to medium |
| **U11** | Backup script engine: [quickjsEngine.js](../../src/codeMode/engines/quickjsEngine.js) | When the main engine isn't available | Runs in the panel | Low, rare |
| **U12** | Load the app: [assets/tools/index.js](../../src/assets/tools/index.js) | Opening the plugin | The main script is 2.4 MB (0.7 MB compressed). TensorFlow.js is imported at startup, even if nobody searches | Low so far; untested on a slow computer |

**What we could try**

- **U1:** update the screen at most once per frame, or every 50 to 100 ms. If that isn't enough, format only the last block and keep the finished ones.
- **U2:** protect each message with `memo`, so only new or changed messages are drawn. If very long chats are still slow, draw only the visible messages.
- **U3:** load and search in a Web Worker, and remember the loading promise so that two searches share one load.
- **U4:** move it to the same worker. First check that TensorFlow.js runs well there.
- **U5:** use the messages already in memory instead of reading them back, and keep a running size total. Longer term, consider IndexedDB, which doesn't block.
- **U6:** prepare the content of a row only when it is opened, and protect rows with `memo`.
- **U7:** save the cost list in groups, and give each badge only its own cost.
- **U8 and U10:** good candidates for a worker, because they don't need the `penpot` object. Only worth it if they measure over 50 ms, since sending the data also costs time.
- **U9:** draw only the visible rows, and update only the rows whose thumbnail changed.
- **U12:** load the knowledge base code on the first search.

## Already in good shape

- The design check groups bursts of changes and waits while an agent is working.
- The design rules already run in the panel, not in Penpot's tab.
- Finished messages aren't redrawn while a new answer streams.
- Mermaid and the backup script engine load only when needed.
- Thumbnails are requested in small batches, and only for visible rows.
- Skill search runs in a worker with a time limit.

## Tests

### Rules for every run

1. Run nothing else on the computer, including tests in another session.
2. Use a production build and the same file, browser, window size and power settings.
3. Use test files and made-up chats, never real ones. Recordings can contain API keys, so don't commit or share them.
4. Repeat each case at least 5 times. Report the median **and** the slowest, and keep the first run separate, because it includes loading.
5. Keep each script to about a minute. Split longer ones.
6. Test on a normal computer first, then with Chrome's 4x CPU slowdown to imitate a slower one.
7. Agree the time and the Penpot file with the person using the browser before starting.

### Test files and data

| Name | Content |
|---|---|
| **Small** | 100 shapes, 5 components |
| **Medium** | 1,000 shapes, 50 components |
| **Large** | 5,000 shapes, 300 components, several pages |
| **Real** | A copy of a real design file, if one is available |
| **Chats** | 20, 60 and 120 messages, some with large tool results |

### Step 1: Is it real, and where?

| Test | What we do | What it tells us |
|---|---|---|
| **T0** | Block the panel on purpose for 2 s and watch Penpot's canvas, then the opposite. Repeat in each browser we support | Whether the panel and Penpot can freeze each other |
| **T1** | Record a normal session (open, chat, build a screen, select, save) in Chrome's Performance tab on Medium and Large | Which tasks take over 50 ms, and in which place |
| **T2** | With the plugin **closed**, then **open but idle**, edit and select shapes on Large | Whether the plugin slows Penpot down just by being open (P3) |

### Step 2: Measure the strongest suspects

| Test | Covers | What we do | What we record |
|---|---|---|---|
| **T3** | P1 | Open File hierarchy on each file | Longest freeze in Penpot, total time, layers read |
| **T4** | P3, U8 | 20 selections and 20 saves on each file. The reply already has `msRead`, `msRules` and `msWait` | Time per check, checks per minute, and how many found nothing new |
| **T5** | P2, U6 | Call the current-page tool on each file | Freeze, reply size, time to draw the tool row, stored size |
| **T6** | P4 | Run the same small script on each file | Script time against page size, and the share spent listing shapes |
| **T7** | U1 | Stream a prepared answer of 1,000 to 20,000 characters at 20, 50 and 100 updates per second | Time per update, dropped frames, delay when pressing Stop |
| **T8** | U2, U5 | Open each chat and add a message, with local storage nearly empty and then nearly full | Drawing time and saving time, separately |
| **T9** | U3, U4 | First and second search in each knowledge base, then two at once | Freeze, total time, memory, number of loads |

### Step 3: Check the rest, only if time allows

| Test | Covers | What we do |
|---|---|---|
| **T10** | U7 | Add cost entries (100, 1,000 and 2,000) to a chat with 60 answers |
| **T11** | U9 | Expand all on 2,000 layers, then scroll while thumbnails arrive |
| **T12** | P5, P6, P9 | Time a layout check, a single edit and the first version save on each file |
| **T13** | U10, U11 | Analyse a large board, and run a script in the backup engine |
| **T14** | U12 | Load the plugin with an empty cache, slow network and 4x CPU slowdown |
| **T15** | Memory | Repeat 10 cycles of opening a chat, searching, exporting and closing the panels, and compare memory each time |

T15 matters most if the plugin gets slower **the longer it stays open**. The knowledge bases stay in memory once loaded, and pictures and exported files are also kept there.

## How we measure

- **By hand:** a recording in Chrome's Performance tab. It shows the tasks over 50 ms and the code behind them.
- **In real Penpot:** the existing E2E build ([suite.js](../../src/e2e/suite.js)) already has a heartbeat that detects freezes in the panel, and a `perf` group. For Penpot's tab we can time how long it takes to answer a ping, as the 2,000-component check does.
- **In the panel alone:** a script that feeds prepared messages into the app without a model, as in the early measurements.
- **Inside the plugin (new):** a development-only timer around the main steps: plugin requests, saving, drawing, design checks and knowledge base loading. It would record names, durations and sizes only, keep them on the computer, and never include design content or messages.

`performance.now()` can't be used in Penpot's tab. The code there uses `Date.now()`, which only shows whole milliseconds, so very short steps must be repeated and averaged.

## How we decide what to fix

Proposed limits, to confirm after step 1:

| Situation | Goal |
|---|---|
| Each text update while streaming | Under 16 ms |
| Any single task in the panel | Under 50 ms |
| Automatic work in Penpot's tab, such as the design check | Under 50 ms at a time |
| Work the user asks for, such as opening the file tree | No single freeze over 100 ms, even if the total takes longer |

- **Order the fixes by time × how often it happens.** A 100 ms freeze after every selection matters more than a 1 s wait once a day.
- Change one thing at a time and measure it again in the same way.
- **Keep a change only if the gain is clearly larger than the normal variation between runs.** Otherwise undo it and note it here.

## Suggested order

1. Fix the two confirmed panel problems, one at a time, and measure each again: update the screen less often while streaming (U1), and protect each message from being redrawn (U2).
2. Host the search model with the plugin or keep it in the browser, so it isn't downloaded every time (U4), and share one load between searches (U3). Check the model's licence and size first.
3. Run T0 to T6 in Penpot, on an agreed test file.
4. Then decide on the Penpot changes: limiting the page read (P2), reading the file tree in pieces (P1) and skipping unneeded design checks (P3).
5. Draw only the visible rows of the file tree (U9), if people open large files there.
6. Leave U5, U6 and U7 alone. Moving U8 or U10 to a worker isn't urgent.
7. Add the most useful tests to the E2E `perf` group, so we notice if things get slower again.

Changes bigger than a few lines follow the four-role process in `CLAUDE.md`. Some also touch behaviour covered by a formal model, which would need checking again: P1 (SRS-19), P3 (SRS-15), U7 (SRS-14) and U9 (SRS-19 and SRS-21).

SRS-23 (project search) plans to index the file and its libraries. That adds the same kind of work as P1, so the results of T3 should feed into its design.

## Open questions

1. When does it feel slow: while an answer is being written, while the agent draws, when selecting shapes, or after the plugin has been open for a long time?
2. Is it the chat or Penpot's canvas that slows down?
3. How big are the files where it happens?
4. Which browsers do we need to support?
5. Is there a real design file we can copy for the tests?

## Results

Fill in after each run.

### Panel, 25 December 2026

**Setup:** Apple M3 Pro, Chrome 159, plugged in. The app ran on its own outside Penpot, with production React and made-up content. Other programs were open, using part of the processor. "Busy" means the panel can't react to anything else.

#### Streaming an answer (T7, U1)

Time per text update, 60 updates each:

| Answer length | Plain text | Tables and lists | Tables and lists, 4x slower computer |
|---|---|---|---|
| 1,000 characters | 2 ms | 4 ms | 16 ms |
| 5,000 characters | 4 ms | 10 ms | 42 ms |
| 10,000 characters | 6 ms | 17 ms | not run |
| 20,000 characters | 11 ms | 32 ms | 136 ms |

The slower-computer column used 15 updates each. Played as a live answer with tables and lists, where 4 seconds of text arrives:

| Case | Panel busy | Time needed for 4 s of text |
|---|---|---|
| 5,000 characters, 50 updates per second | 46% | 4.0 s |
| 20,000 characters, 50 updates per second | 98% | 6.0 s |
| 20,000 characters, 100 updates per second | 98% | 12.4 s |

**In long answers, the plugin itself becomes slower than the model.** The time for the Stop button to react wasn't measured.

#### Long chats (T8, U2 and U5)

Half of the messages were 2,500-character answers with tables and lists.

| Messages in the chat | Open the chat | Add one message | Add one, 4x slower computer |
|---|---|---|---|
| 20 | 56 ms | 53 ms | 186 ms |
| 60 | 129 ms | 115 ms | 461 ms |
| 120 | 309 ms | 209 ms | 869 ms |

Saving a message took 1 to 2 ms (slowest 5 ms), with chats up to about 0.7 million characters and about 1.5 MB of other stored data. Storage close to its limit wasn't tested.

#### Knowledge base (T9, U3 and U4)

| Step | Result |
|---|---|
| Load, 9 runs | 4.4 to 7.9 s in total. The longest freeze was 0.1 s (design) or 0.3 s (Penpot guide) |
| Where the time goes, 1 run | Our own file took 11 ms. Nearly all the rest was downloading the search model from tfhub.dev |
| Is the model kept? | No. A new load in the same browser waited just as long |
| First search, 7 of 8 runs | Freeze of 0.2 to 0.6 s |
| First search, 1 of 8 runs | **Freeze of 8.3 s.** It was the very first run. Two new browser profiles didn't reproduce it. Possibly the graphics card preparing the model for the first time, but this isn't confirmed |
| Later searches | About 25 ms (156 ms in the run with the freeze) |
| Two loads at once | The knowledge base is downloaded and built twice, as expected from the code |

#### The rest (T4, T5, T10, T11, T13)

| What | Median | Slowest |
|---|---|---|
| Design rules, 120 shapes | 3 ms | 12 ms |
| Design rules, 960 shapes | 22 ms | 27 ms |
| Design rules, 3,840 shapes | 39 ms | 40 ms |
| Analyse a 1,024 x 1,024 px picture, without opening the file | 39 ms | 41 ms |
| File tree: expand all 1,821 layers | 234 ms | one run |
| File tree: open or close one row with all expanded | 48 ms | 118 ms |
| Record a cost, 1,900 entries and 60 answers on screen | 3 ms | 4 ms |
| Text update with a 1 MB tool result in the message | 4 ms | 9 ms |

### Penpot

Not run yet. These tests write to a file, so they need an agreed test file and a time when no other session is using it.
