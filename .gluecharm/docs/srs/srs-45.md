# SRS-45: Closing the plugin shows no error

**Document ID:** SRS-45
**Title:** What happens when the user closes the plugin, idle or during a write
**Version:** 0.1
**Status:** For review. Nothing of it is built. The formal model passes (§6). The repair was tried outside Penpot, in the SES library (§1)
**Last updated:** 2027-01-02
**Repository:** plugin `penpot-wizard`
**Depends on:** SRS-3 (FR-4.7, FR-4.8 and §16.6, the protection against scripts), SRS-37 (FR-5.3, the cut run)

## 1. The case

**How to trigger it.** Open the plugin in Penpot and close it with the x, also when it has done nothing.

**Harm.** Penpot shows a red "Something wrong has happened." for about 5 s. The user thinks that work was lost.

**Evidence, 2 January 2027, Penpot 2.20.2:** 3 of 3 on two builds, with "Cannot delete property 'Object'" in the console. A plugin that only opens a panel: 0 of 3. The same plugin with only `Object` locked as we do it: 3 of 3.

**Cause 1, proven.** When a plugin is closed, Penpot deletes the global names that it gave to the plugin. Our protection (`src/plugin/script/hardening.js`, line 297) makes 32 of them impossible to delete. Penpot's loop stops at the first one, `Object`. With our built plugin in the SES library that Penpot uses, and Penpot's loop, the same message comes after 14 of 51 names.

**Cause 2, seen outside Penpot, assumed for Penpot.** When the plugin is closed while a tool or script waits for Penpot, that code goes on afterwards and sends its answer. `penpot` is deleted by then, so this fails, and Penpot shows errors of this kind in the same red message. Repairing cause 1 alone does not repair this.

**What Penpot does not do any more after the failed delete** (read in its open source, version 2.20.2; not tried in Penpot):

| Step of Penpot | State after the error |
|---|---|
| Event listeners, timers and the panel are removed | Done, as this comes before the names |
| The names after `Object` are deleted | Not done. Leftover code can go on with them |
| The plugin is taken off the list of running plugins | Not done until another plugin is opened. Its memory is kept until then |
| The app's own last step: the plugin is taken off "open plugins" of the workspace | Not done. We found no harm in it: closing it again does nothing |

**Two more effects, assumed:**

- When another plugin is opened while ours is open, Penpot closes ours first. The error then stops the opening: a red message, and the other plugin opens only at the second try.
- When the user leaves the file, Penpot catches the error itself: no red message, only the console.

**Why a new SRS.** SRS-3 FR-4.7 and §16.6 ask for the lock and do not speak of closing. SRS-37 FR-5.3 speaks of a plugin that is closed during a write, but only of the undo block. No SRS says what the user sees when the plugin is closed.

## 2. What the user must see

- Closing the plugin closes it, and nothing else.
- Another plugin, or this one, opens at the first try.

## 3. Requirements

### FR-1: Closing

- **FR-1.1** Closing the idle plugin gives no error. Every name that Penpot gave can be deleted, so Penpot's closing goes to its end.
- **FR-1.2** The same during a script or a tool. An answer that is ready only after the close is dropped without an error.
- **FR-1.3** After that, this plugin and any other open and work at the first try, also when ours was still open.

### FR-2: The protection stays

- **FR-2.1** A script still cannot replace a locked name: `Promise = …` or `JSON = …` gives a TypeError and changes nothing.
- **FR-2.2** The frozen intrinsics, the deleted names (`fetch`, `Function`, `eval` and the others of SRS-3 FR-4.7), the order at the start, the pre-scan and the hidden names of SRS-3 FR-4.8 do not change. The `__zod_*` names stay locked as today, as Penpot does not delete them.
- **FR-2.3** No script gets the global object. This is tested (AC-2), as the lock now rests on it a little more, see below.

### FR-3: The cut run of SRS-37

- **FR-3.1** A script that still waits to begin when the plugin is closed begins no undo block and draws nothing.
- **FR-3.2** An undo block that is open at the close keeps its mark. The wait of SRS-37 FR-5.3, its 25 s and its line do not change.

### NFR

- **NFR-1** `plugin.js` does not grow: 53 bytes less, counted by replacing the three places in the built file (67 less for the lock, 14 more for the other two).

### What the lock protects, and what is given up

The lock stops two things: **assigning** a name, and **defining or deleting** it on the global object. A script can only try the first. For the second it needs the global object itself, and it does not get it:

| Way | What stops it |
|---|---|
| `globalThis`, `self`, `window` | The pre-scan refuses them, and the script gets them as `undefined` |
| `this` in the script, a function, a getter or a callback | Scripts are strict code: `undefined` |
| The constructor of a function (`'con' + 'structor'`), which could make code that is not strict | SES: "is not a valid constructor". The global `Function` is deleted |
| `delete Promise` | Not allowed in strict code |
| The values that the script gets (`penpot`, `api`, `utils`, `console`) | Wrapped or made for the run (SRS-3 FR-4.13). None is the global object |

Tried on 2 January 2027 with the built plugin in SES 2.3.0 (Penpot asks for `^2.3.0`), today's lock against the new one: assigning `Promise` and `JSON`, `this` in three forms and the constructor way all end the same.

**What is given up:** a script that had the global object after all could define `Promise` anew. Today it could not. But it can already replace `penpot` and eight other names today, which are not locked, so the lock does not stop such a script now either (SRS-3 §16.6, residual risk 1). It is one layer less in a case that already counts as lost. In plain Node, where SES is missing, the constructor way does work; those are the known gaps listed in `sandboxSecurity.test.js`.

## 4. Decisions

| ID | Question | Recommendation | State |
|---|---|---|---|
| D-1 | How to repair cause 1? | **Keep the names unwritable, but let them be deleted.** One line, fewer bytes | Open |
| D-2 | Or unlock them in the moment of closing? | Not possible. A name that was locked for good cannot be unlocked. Penpot also tells the plugin nothing: it removes our listeners first and then deletes | Open |
| D-3 | Or do not lock the names at all? | No. Then a script could replace `Promise` for the plugin's own code, the fault that SRS-3 §16.6 repaired | Open |
| D-4 | Let leftover code finish its undo block after the close? | No. It is luck today which code still finds its names. The mark and the wait of SRS-37 are made for this | Open |
| D-5 | Report it to Penpot? | Yes, in addition: its loop could go on after one name that cannot be deleted. We do not wait for it | Open |

**Touch with SRS-37, FR-5.3.** The failed delete does not cause the open undo block: Penpot stops the timers before it deletes any name. But it decides how far leftover code gets. In a fake Penpot, with the built plugin:

| Closed while a script waits | Today | With the repair (all three lines) |
|---|---|---|
| before it begins | It goes on **after the close**: it begins a block without a mark and draws 4 layers. The block stays open | Nothing is begun or drawn |
| for the layout at its end, in its block | The block is finished and the mark removed | The block stays open **with its mark**. If the plugin is opened again within 25 s, it waits, as SRS-37 says |
| for the save, after its block | Nothing more | Nothing more |

So the rules of the wait stay the same, but it can come up more often: in the second row. This is the safe side. In the first row, **the lock repair alone is not enough**: the block would still be begun without a mark. That is why FR-3.1 belongs to this part.

**Known misses:**

- Cause 2 in other leftover code than the last answer. None was seen in the four cases that were tried.
- What a write has drawn before the close stays, as today.
- When the panel reloads itself, Penpot runs the plugin again in the same place, where our start has deleted `setTimeout`. This was read in the source, not tried, and is not part of this SRS.

## 5. Acceptance criteria

- **AC-1** Unit tests on the built `plugin.js` in a fresh realm: a strict loop deletes every name that Penpot gives, without an error; today it stops at `Object`. Every locked name is unwritable and can be deleted. Two tests that ask for "not configurable" change with it (`hardening.test.js` line 129, with its case `deleteGlobal`, and `pluginBundle.test.js` line 232). Covers FR-1.1.
- **AC-2 The security suite passes unchanged** (`src/security/__tests__/`), and no entry is added to its known gaps. New cases in `escapeCorpus.js`, each with and without the pre-scan; after each, every locked name is the same as before:
  - assigning a name in every form: `Promise = null`, `JSON ??= {}`, `Math++`, `[Promise] = [1]`, `({ a: JSON } = { a: 1 })`, `for (Object of [1])`;
  - `delete Promise`;
  - `this` in a plain function, a getter, a setter, a tagged template, a static block, and in callbacks of `sort`, `replace`, `Array.from`, `JSON.parse` and `then`;
  - the global object looked for in `penpot`, `api`, `utils`, `console` and in a caught error, by walking their properties.

  Covers FR-2.
- **AC-3** Unit tests on the built plugin with a fake Penpot, closed while a script waits before its block, in its block and for the save, and while an image is uploaded: no unhandled error, nothing begun or drawn after the close, and an open block always has its mark. The tests of SRS-37 FR-5.3 pass unchanged. Covers FR-1.2, FR-3.
- **AC-4** The size of `plugin.js` before and after is written down, and it is not larger. Covers NFR-1.
- **AC-5 (in Penpot, no model)** 5 of 5 each without the red message and without an error in the console: closed when idle; closed during a script; closed during an image upload. Then the plugin is opened again and draws a shape; after a cut run the line of SRS-37 comes and goes, and one undo takes back the cut write. Covers FR-1.1 to FR-1.3, FR-3.2.
- **AC-6 (in Penpot, no model)** Another plugin is opened while ours is open, 2 of 2: it opens at the first try. Before the repair once, to test the assumption of §1. Covers FR-1.3.
- **AC-7 (in Penpot, no model)** The scripts of AC-2 without the pre-scan, in the test build: none changes a name or gets the global object. Covers FR-2, as SES is real only there.
- **AC-8 (formal)** The commands of §6 pass. Covers the requirements in its table.

## 6. Formal verification

**`specs/quint/srs45_close.qnt`:** a plugin with four global names, two of them locked. A script waits, begins its block, waits again and answers, and tries to replace a name. The plugin is closed at any moment; Penpot deletes one name after the other. Leftover code goes on. The plugin is opened again, and Penpot frees an old block.

| Requirement | Invariant | Says | Broken by (guard off) |
|---|---|---|---|
| FR-1.1 | `close_ends` | After a close all names are gone and Penpot's last step ran | `G_DELETE` |
| FR-1.1, FR-1.2 | `no_late_error` | No error of ours reaches Penpot | `G_QUIET` |
| FR-2.1 | `names_kept` | No locked name was replaced | `G_WRITE` |
| FR-3.1 | `nothing_begun_after` | No block is begun after the close | `G_FRESH` |
| FR-3.2 | `open_block_is_marked` | A block that is open after the close has its mark | `G_MARK` |

**Commands**

- `npm run test:formal:srs45` (part of `npm run test:all`): typecheck and `all_inv`, 20,000 random traces of 30 steps.
- `npm run test:formal:srs45:mutants`: each of the 5 guards off must break its invariant, and 5 witnesses must be reached (closed idle; closed while a script waits to begin; closed inside its block; a left block with its mark; opened again while the old block is open).

**Result, 2 January 2027, Quint 0.33.0:** no violation found (seed `0xb0526a2604d2e6c5`). Mutants: 0 problems, 5 of 5 broke their invariant and 5 of 5 witnesses were reached (seed `0x37`). A bounded random check is evidence, not proof. It shows that the rules fit together, not that the code, SES or Penpot follows them.

**Not covered by the model:** whether a script can get the global object (FR-2.3: AC-2, AC-7; the model takes it as given); the freeze, the deleted names and the pre-scan (FR-2.2: AC-2, and `srs3_hardening.qnt` for the order, which does not change); opening other plugins (FR-1.3: AC-5, AC-6); the wait after opening again (`srs37_cut_run.qnt`); several tools at once; the size (NFR-1: AC-4).

## 7. Order of work

One part (6.47), no spike: cause 1 is proven. Three lines:

| File | Today | New | For |
|---|---|---|---|
| `src/plugin/script/hardening.js`, line 297 | `if (d.writable \|\| d.configurable) defineProperty(g, name, { value: d.value, writable: false, configurable: false, enumerable: d.enumerable });` | `if (d.writable) defineProperty(g, name, { ...d, writable: false });` | FR-1.1, FR-2.1 |
| `src/plugin/plugin.js`, line 249 | `penpot.ui.sendMessage(normalizedResponse);` | `globalThis.penpot?.ui.sendMessage(normalizedResponse);` | FR-1.2 |
| `src/plugin/script/scriptRunner.js`, line 606 | `const history = penpot.history;` | `const history = getPenpot().history;` | FR-3.1 |

The comments at the head of `hardening.js` ("made non-writable and non-configurable") and SRS-3 §16.6 are changed with it. First the tests of AC-2 on today's code, then the repair, then AC-5 to AC-7 in Penpot.
