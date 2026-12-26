# Guardrails: a second look at every design

[← Back to the README](../README.md#features)

<img src="../.github/assets/readme/feature-guardrails.svg" alt="A board with two cards under a ruler. A dashed guide shows that one card is a few pixels out of line. Beside the board, a shield with a check mark and an eye stand for the rules." width="360">

Guardrails check what the agent draws and send it their findings. They never block the agent or undo its work. You decide what each rule does in **Settings > Guardrails**.

## Two rule types

Settings > Guardrails shows two cards, each with an **On** switch.

- **Lint** measures the design in code. It gives the same answer every time, runs in the plugin and is free.
- **Opinion** asks a decision model about a picture of one screen. It covers what a ruler cannot measure, such as whether the layout looks broken. It can be wrong. The card says "Less than 1 cent per screen".

A type that is off does not run, and its findings reach neither you nor the agent.

## Levels

Every finding has a level:

- **Issue**: the design is broken or a reader is blocked. Fix it. Only Opinion rules report Issues.
- **Warning**: a measurable slip or a clear problem. It should be fixed unless it is intended.
- **Hint**: taste, or a finding the rule is not sure of. Worth a look.

## Where a finding goes

For each rule and level you choose where its findings go. The table in Settings > Guardrails has three columns:

- **Show me**: the list under the message box. It is on by default for Opinion Issues and Warnings, and for a Warning that needs the decision model to confirm it. It is off for Opinion Hints. An Opinion finding appears in the list after the agent's check of that screen, marked "Opinion, can be wrong". The list never starts a check itself. To turn an Opinion rule off, turn off all three of its switches.
- **Send to agent**: lint findings go to the agent while it draws, with a picture of the part. For Opinion rules this switch only keeps the rule on.
- **End of turn**: the findings are sent again when the agent finishes, if they are still open. This costs one more agent reply per message.

When the agent asks for a check, it gets every level of every rule that is on, whatever the switches in the table say. A rule that is off is not run, even then.

## Six topics

The table groups the rules into six topics. Some examples:

- **Spacing**: Uneven spacing, Crowded neighbours, Related items apart.
- **Composition**: Off centre, Nearly aligned, No focal point.
- **Readability**: Low contrast, Type sizes too close, Unreadable text.
- **Colour**: Colour harmony, Colours clash, Mismatched colours.
- **Consistency**: Near-duplicate values, Card paddings, Inconsistent look for the same role.
- **Finish**: Text that does not fit, Hidden content, Broken layout.

Use the filter above the table to show all rules, only Lint or only Opinion.

## The list under the message box

Findings that have **Show me** on appear in a list under the message box. Open it to see each finding with why it matters and, when it is known, a short fix. With Lint off, the list holds Opinion findings only.

After the decision model has looked at a screen, a lint finding can also say its **impact**: how noticeable it is, High, Medium or Low. It is not a level: it never turns a Hint into a Warning, and a Low impact is no reason to skip a finding. Within one level, High findings come first. It is shown only when it is known, and only until the finding changes or the file is closed.

- **Show** selects the shape in Penpot.
- **Ignore** marks a finding as not a problem, or hides it for now.
- **Ask the agent to fix these** puts a request for the open findings in the message box.
- **Restore** brings back a finding you ignored, or one the agent dismissed. You see the agent's reason.

## The decision model

Opinion rules use a decision model, chosen in **Settings > Models** in the **Decisions** row. Turn the row off and Opinion rules do not run. The Opinion card then says "Not running: Decisions is off in Models."

- With OpenAI as your provider, the model is "OpenAI: gpt-6-luna (Decisions)". It runs on the OpenAI Decisions endpoint.
- With OpenRouter as your provider, you can choose Luna Decisions or TypeSafe Jev. Jev is only offered when OpenRouter is your primary provider. The OpenRouter picker lists them under their OpenRouter names (OpenAI and TypeSafe).

The decision model uses the key of your primary provider. There is no separate key.

If the Opinion card says "Not running: needs a valid key. Add it in Models.", open Settings > Models and add or fix the key of your primary provider.

> [!NOTE]
> Opinion rules send a picture of one screen of your design to the decision model, through your primary provider. Lint rules run in the plugin. Their findings, with a picture of the part, go only to the agent's own model through your primary provider.

---

Next: [how we test it](testing.md) · [code mode](code-mode.md) · [the agent team](agents.md) · [where everything runs](architecture.md)
