# SRS Factory

A small local page that shows how a long run of agents is going: stages, parts, time, estimated finish, money spent, and what each agent is doing. It is a development tool and is not part of the plugin.

You need Python 3.9 or later. Nothing has to be installed.

## Start

1. Create the state folder next to the repository, named after it with `-run` at the end (`../penpot-wizard-run`).
2. Copy `progress.example.json` there as `progress.json`, and fill in the start time, stages and parts. Stages 0 to 7 have their own icon and colour; others share one.
3. Run `python3 scripts/srs-factory/server.py` and open <http://localhost:5190>.

## Update

```
python3 scripts/srs-factory/update.py 1.1 coding --note "Writing the search index"
python3 scripts/srs-factory/update.py 1.1 coding --kind big --by reviewer   # back to coding: counts the repair and its kind
python3 scripts/srs-factory/update.py 1.1 --kind small --by tester          # gives the kind to a repair counted without one
python3 scripts/srs-factory/update.py 1.1 merged --pr 12
python3 scripts/srs-factory/update.py 1.1 --text part-1.1.json   # its text on /done or /off
python3 scripts/srs-factory/update.py 1.1 --spike 1.3            # the spike that finds out why 1.1 is off, if it shares one
python3 scripts/srs-factory/update.py 1.1 --post project-search  # its changelog post
python3 scripts/srs-factory/update.py --spend 0.35
python3 scripts/srs-factory/status.py          # the same data as a table
```

| Status | Meaning |
|---|---|
| `waiting` | Not started |
| `trial`, `planning`, `coding`, `review`, `checks`, `penpot-test` | In progress |
| `merged`, `done` | Finished |
| `switched-off`, `left-out` | Finished, but not working |
| `on-with-faults` | Finished: switched on in develop although faults are known |

The column "ID" is the part id that `update.py` takes, and every part has its own.

The column "Result" shows how a finished part turned out. "Successful": it is merged or done. "Not working": it is switched off or left out. "Repaired in X": it was off, and its repair part X is merged or done (also through a chain of repairs); this counts as successful. A dash means the part is not finished. The column "Status" shows "Merged" for a switched-off part that has a pull request: its code is in, but users do not get it, which is why "Result" says it does not work. The totals show how many finished parts are successful and how many are not working. "Finished" and the estimated finish still count the work of parts that are not working. The block "Off or left out" shows the same number of parts not working, and below it how many of them have a repair part.

The block "Spike: find out why" comes after it. Every part that is off gets a spike: a part that finds the reason and tries out solutions. The block lists each spike with its state and the parts it is for, counts how many of the parts that are off have one, and warns about those without one ("No spike yet"). A spike stays listed when its parts are repaired or are no longer off. A spike that is itself off is listed with that state and is not in the count.

The column "Plan to fix" says, for a part that is not working, whether a repair is planned, running or finished, and links to the part that does it. It reads the part named with `--repair` (see below). "Needs your decision" shows what the product owner has to decide, set with `update.py PART --owner TEXT` (an empty text removes it). "No repair planned" means that neither is set. Below it is the spike of the part, or "No spike yet". A dash means there is nothing to fix.

The column "Repair rounds" counts how often a part went back to `coding` after `review`, `checks` or `penpot-test` found a problem; the first coding is not one. `update.py` counts this itself for a part that starts from `waiting`. "Not counted" means nobody counted that part, while 0 means it needed no repair.

Each repair is small or big. Small repairs have no limit; big repairs are limited to 3 per part. The reviewer or tester who found the problem decides the kind, never the coder, so `--kind`, `--small` and `--big` need `--by reviewer` or `--by tester`. A move back to `coding` without `--kind` is counted as "kind not recorded", and `update.py PART --kind small --by tester` gives it a kind later. Older records show "Kind not recorded" and are never marked. More than 3 big repairs is marked with an icon and words. After the third big repair, a part that still fails is switched off or left out. A spike and one repair part follow, as for every part that is off (see "Every part that is off gets a spike"). This happens once per problem: if the repair part reaches the limit too, it stays off and the product owner decides.

`--rounds N`, `--small N` and `--big N` correct the numbers, for example `update.py 1.1 --rounds 3 --small 2 --big 1 --by reviewer`; the total cannot be lower than small plus big. When the same command moves the part back to `coding`, that repair is counted too: `update.py 1.1 coding --big 2 --by reviewer` sets big to 2 and also adds 1 to the total. If a part goes back to `coding` only to switch it off, that is not a repair: use `update.py 1.1 coding --rounds N` with the number it already has.

## Describe the finished parts

**Do this every time a part finishes.** Save its text with `update.py PART --text FILE`, where the file holds only the object of that part. It checks the text and the pictures, and is safe when several agents write at once. `update.py` and `status.py` name every finished part that has no text yet. If a part that was off is merged later, it needs a new text for `/done`.

The block "develop" and the row of each finished part link to `/done`. That page lists every part that is `merged` or `done`. `done.json` in the state folder holds the groups, which you write once, and the texts; a part without a text is listed with its note.

```json
{ "repo": "https://github.com/me/project/pull/",
  "groups": [{ "id": "new", "title": "New for users", "text": "…" }],
  "parts": { "3.1": {
    "group": "new", "title": "…", "result": "…", "numbers": [["Time", "3 s", "1 s"]],
    "facts": ["…"], "try": "…", "limits": ["…"], "prs": [12], "pictures": [{ "text": "…", "image": "a.png" }]
} } }
```

## Record the changelog post

**Do this every time a part is merged or done.** Write its post as a draft on the website (`content/changelog/<slug>.json`, with the slug in `index.json`), then record it with `update.py PART --post SLUG`. It refuses a part that is not merged or done, a post that does not exist, and a post of another part. `update.py` and `status.py` name every finished part without a post. A part that is switched off or left out gets none, and `status.py` names one that still has a post.

The posts are read from `../penpot-ai-wizard/content/changelog`, next to the repository. Set `SRS_FACTORY_POSTS` to use another folder, for example from a worktree.

## Explain a part that is off

The block "Off or left out" and the part's row link to `/off`. That page lists every part that is `switched-off` or `left-out`, with its note. The explanations and pictures are in `off.json` in the state folder, and are saved in the same way:

```json
{ "5.5": {
  "title": "Fixes by code", "goal": "…", "happened": "…", "why": "…", "size": "Medium",
  "missing": ["…"],
  "pictures": [
    { "title": "Dashboard", "text": "…", "before": "a.png", "after": "b.png" },
    { "title": "How it works", "text": "…", "image": "c.png" }
  ]
} }
```

To mark places in a pair, add `points` (`n`, `text`) and `marksBefore` and `marksAfter` (`n`, `good`, and `x`, `y`, `w`, `h` in percent of the picture). `how` is a line above the pictures that explains the marks.

A text for `/done` needs `title`, `group` and `result`, and one for `/off` needs `title` and `why`. The other fields are optional. Pictures are PNG files in `shots/` in the state folder; `image` may also name a short MP4 video there. Only pictures named in `off.json` or `done.json` are served.

If a part gets a repair task, name it with `update.py PART --repair REPAIR_PART`. The block "Off or left out" then counts it as having a repair part, and `/off` lists it under "To be repaired". In the column "Result" the first part stays "Not working" until a repair works. Then `/off` lists it under "Repaired".

## On in develop, known faults

`update.py PART on-with-faults --pr N --note "..."` is for a part that is switched on in develop although its faults are known. The page shows it as "On in develop, known faults". It counts neither as successful nor as not working, and it is not in "Off or left out". It needs no spike; a spike it has stays linked. No card on `/done` and no changelog post is asked for until the release decision. Its faults are its text in `off.json`, shown on `/off` with a link in its row: write or change it with `--text` (`happened` holds the faults). `update.py` and `status.py` name such a part while it has no text. Its note is not shown as a fault.

## Every part that is off gets a spike

| What it is | What happens |
|---|---|
| Outside the defined scope: no SRS says what must happen | A new SRS, then a part in the plan |
| A fault inside the current scope: an SRS says what must happen, and the code does not do it | No new SRS. It is repaired under its own SRS and part. If the part ends off or left out, a spike finds out why, then one repair part follows |

The diagram shows the second way. If a spike shows that a requirement is missing, that piece goes the first way.

When `update.py` sets a part to `switched-off` or `left-out`, whatever the reason, it adds the spike itself (unless the repair of that part already works): a waiting part with the next free number in the same stage, linked to the part that is off. The planned hours of that stage grow by one average part. The orchestrator starts the spike next, without asking.

There is one spike per problem:

- Parts with the same cause share one. Name it in the same command, and no new one is added: `update.py 1.1 switched-off --spike 1.3`. `update.py 1.1 --spike 1.3` sets or changes the link later. If a spike that was added automatically and has not started is then for nobody, it is removed again, with its hours.
- Parts linked with `--repair`, also through a chain, are one problem: they share its spike.
- A part that goes off again keeps its spike, and a spike that ends off gets none.

If the reason is only a decision the product owner has to make, say so with `--owner`; the spike then prepares what is needed to decide. `update.py` and `status.py` name every part that is off without a spike, for example one that was already off before this rule.

## Good to know

- **Estimated finish** takes the planned `hours` of the work that is left and multiplies them by the pace so far. It gets earlier when a part finishes and slowly later while none does. It is a rough guess: parts of one stage count as equally long.
- **Agent activity** is read from Claude Code's own logs on this computer. It shows what agents say and which steps they take, not commands or their output. Common key formats are hidden, but not every secret can be recognised, so do not share the page without reading it first.
- **Agents per block** are sorted by name. Start the description of each agent with Orchestrate, Plan, Code, Fix, Review, Trial or Test. Active means it did something in the last 15 minutes, or waits for an agent that did.
- **Only this computer** can open the page.
- **From another worktree,** set `SRS_FACTORY_STATE` to the state folder and `SRS_FACTORY_LOGS` to the log folder, because the defaults follow the path of the checkout.
- `SRS_FACTORY_PORT` changes the port.

## Chat with the session

The Chat bar, at the foot of the left column (of the window, on a narrow screen), sends what you type to a running Claude Code session, and shows its replies. Nothing extra has to be installed.

**Connect a session**

1. Start the server, then open the Claude Code session that runs the factory.
2. Paste this to the session:

   > Run `python3 scripts/srs-factory/chat.py watch` with the Monitor tool, with `timeout_ms` 1800000. Each time the watch expires, start it again, until I tell you to stop. If your worktree is not the one the server runs from, start every `chat.py` command (`watch`, `reply`, `show`, `status`) with `SRS_FACTORY_STATE=` and the server's state folder.

   Each message arrives there as one line of JSON. A watch lasts at most 30 minutes, then ends with one notice. While none runs, the page says "No session is listening". Messages sent in that gap are kept and delivered when the watch starts again.
3. **In that session's own window, tell it once that it may act on messages from the factory chat.** A message arrives as the output of a tool, not as something you typed to the session, so without this it should not follow it. Actions that cannot be undone or that reach outside this computer (pushing, publishing, deleting, spending) still need your confirmation there.

The page says "A session is listening" while the watcher runs. Only one watcher can run at a time. Messages you send while none runs are kept and delivered when one connects.

The server and every `chat.py` command (`watch`, `reply`, `show`, `status`) must use the same state folder. From another worktree, set `SRS_FACTORY_STATE` for each of them. Without it, `reply` with no `--to` writes to a different folder and still prints "Reply saved.".

**Reply and read**

```
printf '%s' 'Done. The part is merged.' | python3 scripts/srs-factory/chat.py reply --to MESSAGE_ID
python3 scripts/srs-factory/chat.py reply --file answer.txt   # a general message, answers nothing
python3 scripts/srs-factory/chat.py show MESSAGE_ID           # the full text of a long message
python3 scripts/srs-factory/chat.py status
```

A reply may use headings, `-` and numbered lists, `**bold**`, `` `code` ``, fenced code blocks, tables (shown as typed, in a fixed-width font) and `http(s)` links; everything else is shown as written. Your own messages are never formatted.

`--to` can be given more than once. A line with `"truncated": true` holds only the start of the message, so the session has to run `show` before it acts.

**What the labels mean**

| Label | Meaning |
|---|---|
| Waiting to be delivered | Stored, not yet shown to a session |
| Delivered | Shown to the session. It does not mean the session read it or acted on it |
| Answered | A reply names this message |
| May be a repeat | The message was printed, or was about to be, more than once |

A repeat happens when the watcher stops after it prints a message and before it records that. The next watcher prints the message again with `"repeat": true`, so the session should check whether it already acted on it. In the other direction there is a small gap too: if the session ends at the very moment a line is printed, the message can show "Delivered" although nothing saw it. If a message gets no answer, send it again.

**Limits**

- Messages are up to 4,000 characters and replies up to 20,000. The page shows the last 200 entries.
- The chat is kept in `chat.jsonl` in the state folder, readable only by you. Past 5 MB no new messages are accepted. Renaming the file drops the messages still waiting, so first check that `chat.py status` shows "Waiting: 0". Then stop the watcher and rename the file.
- Other websites cannot send messages. Other programs on this computer can: they can ask the page for its key and then post like the page does.
