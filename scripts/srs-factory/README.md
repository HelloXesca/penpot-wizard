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
python3 scripts/srs-factory/update.py 1.1 merged --pr 12
python3 scripts/srs-factory/update.py 1.1 --text part-1.1.json   # its text on /done or /off
python3 scripts/srs-factory/update.py --spend 0.35
python3 scripts/srs-factory/status.py          # the same data as a table
```

| Status | Meaning |
|---|---|
| `waiting` | Not started |
| `trial`, `planning`, `coding`, `review`, `checks`, `penpot-test` | In progress |
| `merged`, `done` | Finished |
| `switched-off`, `left-out` | Finished, but not working |

The column "ID" is the part id that `update.py` takes, and every part has its own.

The column "Result" shows how a finished part turned out. "Successful": it is merged or done. "Not working": it is switched off or left out. "Repaired in X": it was off, and its repair part X is merged or done (also through a chain of repairs); this counts as successful. A dash means the part is not finished. The column "Status" shows "Merged" for a switched-off part that has a pull request: its code is in, but users do not get it, which is why "Result" says it does not work. The totals show how many finished parts are successful and how many are not working. "Finished" and the estimated finish still count the work of parts that are not working. The number not working can be higher than the one in the block "Off or left out", because that block leaves out parts with a repair part.

The column "Plan to fix" says, for a part that is not working, whether a repair is planned, running or finished, and links to the part that does it. It reads the part named with `--repair` (see below). "Needs your decision" shows what the product owner has to decide, set with `update.py PART --owner TEXT` (an empty text removes it). "No repair planned" means that neither is set. A dash means there is nothing to fix.

The column "Repair rounds" counts how often a part went back to `coding` after `review`, `checks` or `penpot-test` found a problem; the first coding is not one. `update.py` counts this itself for a part that starts from `waiting`. "Not counted" means nobody counted that part, while 0 means it needed no repair. The limit is 2 rounds; a higher number is marked. `--rounds N` sets the number, for example `update.py 1.1 --rounds 3`. If a part goes back to `coding` only to switch it off, that is not a repair: use `update.py 1.1 coding --rounds N` with the number it already has.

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

A text for `/done` needs `title`, `group` and `result`, and one for `/off` needs `title` and `why`. The other fields are optional. Pictures are PNG files in `shots/` in the state folder. Only pictures named in `off.json` or `done.json` are served.

If a part gets a repair task, name it with `update.py PART --repair REPAIR_PART`. The part then leaves the block "Off or left out" and is listed on `/off` under "To be repaired". In that block the repair part stands for it from then on: if the repair fails and that part is switched off, it is counted there. In the column "Result" the first part stays "Not working" until a repair works. Then `/off` lists it under "Repaired".

## Good to know

- **Estimated finish** takes the planned `hours` of the work that is left and multiplies them by the pace so far. It gets earlier when a part finishes and slowly later while none does. It is a rough guess: parts of one stage count as equally long.
- **Agent activity** is read from Claude Code's own logs on this computer. It shows what agents say and which steps they take, not commands or their output. Common key formats are hidden, but not every secret can be recognised, so do not share the page without reading it first.
- **Agents per block** are sorted by name. Start the description of each agent with Orchestrate, Plan, Code, Fix, Review, Trial or Test. Active means it did something in the last 15 minutes, or waits for an agent that did.
- **Only this computer** can open the page.
- **From another worktree,** set `SRS_FACTORY_STATE` to the state folder and `SRS_FACTORY_LOGS` to the log folder, because the defaults follow the path of the checkout.
- `SRS_FACTORY_PORT` changes the port.
