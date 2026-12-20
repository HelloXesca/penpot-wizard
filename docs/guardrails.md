# Guardrails: a second look at every design

[← Back to the README](../README.md#features)

<img src="../.github/assets/readme/feature-guardrails.svg" alt="A board with two cards under a ruler. A dashed guide shows that one card is a few pixels out of line. Beside the board, a shield with a check mark and an eye stand for the rules and the design judge." width="360">

Agents check their own work with a layout check and a preview. The guardrails add two more checks, and you decide what each one does in **Settings > Guardrails**:

- **The beauty linter** measures the design in code, with fixed rules.
- **The design judge** shows a picture of the screen to a decision model, for the things a ruler cannot measure. It is off until you switch it on.

## The beauty linter

The linter reads the shapes on the page and measures them. No AI is involved, so it is fast, free and gives the same answer every time. It runs on its own a moment after the canvas changes (never while an agent is working), and you can run it again at any time.

There are 22 rules in two groups.

**Beauty** (12 rules): off-centre content, edges that are nearly aligned, uneven spacing, low text contrast (WCAG), type sizes too close to tell apart or lines too long, grouping, visual balance, colour harmony, near-duplicate values (colours, sizes or radii that differ by a hair), alignment lines, copies of one part that drift apart, and the rule of thirds.

**Quality** (10 rules): uneven side margins, parts too close to an edge, lopsided empty space, an uneven spacing rhythm, crowded neighbours, text that does not fit its box, half-empty repeats, card paddings that differ, touch targets and text that are too small on mobile, and nested corner radii that do not match.

Each finding is a **warning** or a **hint**. The rule of thirds is off by default, and balance is given to the agent but not shown in the list.

### What you see, and what the agent gets

Findings appear in a row under the message box. Open it to see each finding with a short fix. **Show** selects the shape in Penpot, **Ignore** marks it as not a problem or hides it for now, and **Ask the agent to fix these** sends the warnings to the agent. If the agent dismisses a finding, you see its reason and can **Restore** it.

The agent gets the measured issues about **what it just created or changed**, never about shapes it did not touch. It can fix a finding or dismiss it with a reason. When you ask it to review or polish existing work, it runs a full beauty check and gets every finding in scope.

## The design judge

Some things cannot be measured: does the layout feel calm, does it look broken, do the colours fit the mood. When you switch on **Use a design judge**, the plugin sends a picture of the screen to a decision model and asks it short, fixed questions such as:

- Do any elements overlap so that content is hidden?
- Is any important text hard to read against its background?
- How clear and orderly is the structure?
- Do elements with the same role look alike?

The agent can ask the judge about a screen it built, and the judge also runs in the review after each turn if you switch that on. The answers come back as scores and yes/no judgements with a confidence. A run makes at most 8 requests and costs under $0.002. A judgement the model is not sure about is marked **Unsure**.

You choose which model answers:

| Judge | Route | Notes |
|---|---|---|
| **OpenAI GPT-6 Luna** (default) | Through your main provider | Image input is production-ready |
| **TypeSafe Jev** | Through OpenRouter | Cheaper. Image input is experimental at TypeSafe. Needs an OpenRouter key, used for the judge only |

> [!NOTE]
> The judge sends a picture of your design to the model you chose. With Jev, the picture goes to TypeSafe through OpenRouter.

## Settings > Guardrails

| Setting | Default | What it does |
|---|---|---|
| **Give suggestions to the agent** | On | The agent gets measured issues about what it just drew. Turn it off and the agent gets no suggestions, and the judge cannot be switched on. |
| **Review after each turn** | Off | When a message ends, the agent gets one more turn to look at the findings it has not seen yet. Costs one more agent answer per message. |
| **Include hints** | Off | Adds hints, not only warnings, to the suggestions. |
| **Attach a picture to the review** | Off | Adds an image to each review, about 1,000 to 2,000 tokens. |
| **Show findings under the message box** | On | Shows the findings row. |
| **Show hints** | On | Shows hints in the row as well as warnings. |
| **Use a design judge** | Off | Turns the judge on. |
| **Judge in the review** | On | Judges one screen the agent changed, in the review after each turn. Needs **Review after each turn**. |
| **Include unsure judgements** | On | Gives the agent up to 3 judgements marked Unsure. |

Below the switches, a table lists every rule with its own **Show** and **Suggest** switches, and **Reset to defaults**. A log counts, for each rule and judge question, how often a finding was shown, fixed or dismissed by the agent, or restored by you. The log is kept in this browser only and never sent anywhere.

---

Next: [how we test it](testing.md) · [code mode](code-mode.md) · [the agent team](agents.md) · [where everything runs](architecture.md)
