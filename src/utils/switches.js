// Part 6.16: everything built is on in develop. One line turns a feature off. Before a release to main the
// product owner decides each one again (release-decisions.json, npm run check:release). The faults of each switch are
// the numbers of SRS-37 §3. No imports: the plugin
// bundle and the build configuration read this file too.
export const SWITCHES = Object.freeze({
  // Moving components (SRS-25, SRS-36). Known faults: after an interrupted move and a change by hand on a screen
  // without layout, Continue can put a copy in a wrong place (screen turned) or ask without end (copy resized;
  // Ignore ends it). SRS-36 §10. Part 6.15 narrows it.
  // Off: waits for the product owner's decision (SRS-37 FR-2.1). After an interrupted move: Continue deletes a copy
  // whose text or colour the user edited, without saying so; and undo pressed three times or more after Continue
  // can leave a component missing without a question (repaired on the branch of part 6.15, the first one not).
  // SRS-37 faults: 1-13, 36, 37.
  relocation: false,
  // Several screens at once (SRS-34 FR-8). Each Drawer reviews in one round (FR-8.11, part 6.18). Open: this version
  // is not tried in Penpot, the blind look, and about 12% more cost than one agent expected once its big reads are
  // limited (SRS-37 FR-13). One small fault is kept with the test notes until the blind look. SRS-34 §10.
  // SRS-37 faults: 19-24.
  buildScreens: true,
  // Fast edits (SRS-34 FR-11). Known faults: labels of S-6 not checked by the owner (AC-26), D-11 provisional;
  // large boards often fail because a reading stops at 150 ms; "much bigger" took a text from size 13 to 14;
  // "all alike" looks only at siblings.
  // SRS-37 faults: 25-30.
  fastEdits: true,
  // Fixes by code (SRS-34 phase 5). Known faults: repairs about 23% of the findings; on one real screen one of
  // four equal texts becomes 15 px (real-s7-6); the plugin closed during a fix can leave undo dead for about a
  // minute. Above about 500 shapes one press makes fewer repairs, above about 1,800 often one or none; pressing
  // again goes on when something was repaired. SRS-34 §5 and §10.
  // SRS-37 faults: 14-16.
  fixNow: true,
  // Scripts for the Component Builder. Known faults: missed its 20% mark (18% faster, 41% cheaper).
  // Fault 31 is repaired by part 6.23, not yet tried in Penpot.
  // SRS-37 faults: 31.
  scriptsComponentBuilder: false,
  // Scripts for the Modifier. Not decided yet. Details wait until the pictures are compared.
  // SRS-37 faults: 18.
  scriptsModifier: false,
  // Drawing helpers. Known faults: screens took longer with the helpers (140 s against 79 s); the smaller sets
  // U1 to U3 are not decided.
  // SRS-37 faults: 17.
  drawingHelpers: false,
});
