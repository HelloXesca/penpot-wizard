# S-6: does a decision model understand edits? (SRS-34, AC-26)

S-6 asked a decision model about 100 short edit messages in English and Spanish on 10 invented screens. 50 messages set the limit of each answer; the limits were then frozen and 50 other messages, on other screens, checked them (40 that Fast edits could take, 10 that it must leave to the agent).

**An agent wrote the 100 messages and the labels. No person has checked them.** The messages are tidier than real ones may be.

## Result so far (the 50 check edits, the built decision on the stored answers)

**The score covers what the model understood** (which change, which shape, how much), **not the edit that code then carries out.** No edit was made on a design. So these numbers do not show that AC-26 is met.

| Model and route | Taken | Understood as the agent's label says | Still taken after the "all alike" and edge rules |
|---|---|---|---|
| Luna, OpenAI | 28 (56%) | 28 | 17 to 26 |
| Luna, OpenRouter | 28 (56%) | 28 | 17 to 26 |
| Jev, OpenRouter's `v1` address | 23 (46%) | 23 | 15 to 22 |

The last column is a range because code now leaves to the agent an "all alike" that would change one shape or only some, a line-up whose edge has another likely line, and a change of space or a line-up asked for "all". The stored tables give no parents, positions or fonts: of the 28, 2 are refused for certain and 9 cannot be told (of the 23: 1 and 7).

`npm run srs34:s6:score` prints these numbers again. It uses no network.

SRS-34 §6.2.1 also reports 26 of 26 for Jev on the address the plugin uses. Those answers cannot be scored again: the later run on the `v1` address was saved under the same file name and replaced them. A new run on the plugin's address on 31 December 2026 is kept in `answers-jev-openrouter.json`: 24 taken, 24 understood as the label says.

## Spike 6.20 (1 January 2027)

`node .gluecharm/docs/plans/spike-results/srs34-s6/spike620.mjs` counts again what SRS-34 §10 says about bigger texts, the rule for "clearly", Jev's answers and the 150 ms limit. It uses no network and takes about 3 s.

With 28 of 28 understood, the true share is above about 90% with 95% confidence; it does not prove 95%.

Limits of the built code, known and not covered:

- "All alike" looks for other shapes to leave as they are only among the siblings of the named shape. A repeated shape elsewhere that differs a little (a wider label in one card) is missed and the rest are still changed.
- "Left", "right", "top" and "bottom" mean the line of one neighbour within 24 px; only "centre" can also use the parent. So with a neighbour 10 px away and the board's edge 50 px away, "left" takes the neighbour. When the parent's edge is as near or within 24 px, the message goes to the agent. With several shapes selected the line is picked by the smallest change, which may not be the leftmost.
- "Centre" means the horizontal centre only.

Not measured by S-6: the built plugin in Penpot, and a colour list made from the design (most colours without a name; S-6 had 5 named colours per screen).

## What is asked of the product owner, in this order

1. Quick way: read `sentences.md`, where the 10 doubtful sentences come first, and say which ones you see differently. Full way: in `labels.md`, read the 50 rows of the check set and mark each label: yes or no, and the right label when it is no.
2. Say whether the messages are like what users write, or give 20 of your own.
3. D-11: may the names and texts of shapes go to the provider of the decision model? SRS-16 NFR-6 rules this out today.
4. Questions the approved text leaves open:
   - Does Fast edits need the Decisions switch on, or only a usable route? Built: only a usable route and its own switch.
   - What makes a colour edit "better" (FR-9.6), and which colours are "of the design"? Built: kept when the real page has no more layout errors and warnings and the colour reads back; offered are up to 12 solid colours of the board and up to 30 named library colours.
   - Several selected shapes: FR-11.3 has one shape question. Built: the edit runs on the selected shapes, and the shape named must be one of them.
   - A message that starts a command (`/name`) goes to the agent. Is that right?
   - Should "all alike" include shapes side by side in one parent? Today it does not, so such a message goes to the agent.

AC-26 asks that at least 95% of the edits that Fast edits **carries out** are right, by **your** labels. Your marks check what was understood; the edits themselves still have to be made on real designs and looked at before AC-26 can be claimed.

To count your marks, set the `owner` field of an edit in `edits.json` to `"yes"`, `"no"`, or the right label (the same form as `label`), and run the command again.

## Files

| File | Holds |
|---|---|
| `labels.md` | The edits with their labels and what Luna decided, to mark by hand; the 10 screens |
| `sentences.md` | The 50 check edits in plain words, the 10 doubtful ones first |
| `edits.json` | The same screens, messages and labels as data |
| `answers-*.json` | The stored answers for the check set: values and confidences only, and the time in `answers-jev-openrouter.json` |
| `spike620.mjs` | Repeats the counts of spike 6.20 |
| `spike620-screens.json` | Two screens drawn by the plugin, as its page reading gave them, with names, texts and ids replaced |
| `score.mjs` | Scores what was understood (`decisionOf` and the limits of `src/assets/editQuestions.js`) and counts what the later rules may still refuse |
