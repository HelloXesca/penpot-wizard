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
  // Several screens at once (SRS-34 FR-8). Each Drawer reviews in one round (FR-8.11, part 6.18), and what a failed
  // script of a Drawer left loose on the page is removed (FR-8.13). The owner's blind look passed, and about 12% more cost than one agent, an
  // estimate once its big reads are limited (SRS-37 FR-13), is accepted; clearly more is not. Open: this version is
  // not tried in Penpot. SRS-34 §10.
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
  // Scripts for the Component Builder (SRS-34 FR-6). The owner compared the pictures: 3/1/1
  // and 5/5/5 (new better / old better / same). Known faults: with the pages read and the scripts of the joint repairs
  // it is not tried in Penpot (fault 31 is repaired by part 6.23).
  // SRS-37 faults: 31.
  scriptsComponentBuilder: true,
  // Scripts for the Modifier (SRS-34 FR-6). Known faults: a change asked for
  // "everywhere" can leave places, because the agent types the list of colours by hand (SRS-34 §10).
  // SRS-37 faults: 18.
  scriptsModifier: true,
});
