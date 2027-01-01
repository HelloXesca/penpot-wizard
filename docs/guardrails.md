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

- **Show me**: where you see the finding. A lint finding is in **Page check**, under the message box. An Opinion finding is on the **AI review** card in the chat. It is on by default for Opinion rules at every level, and for most lint rules; a Hint of an Opinion rule is on the card behind "Show unsure opinions". Looking at either place never starts a review by the decision model. With Show me off for every lint rule there is no Page check row. To turn an Opinion rule off, turn off all three of its switches.
- **Send to agent**: lint findings go to the agent while it draws, with a picture of the part. For Opinion rules this switch only keeps the rule on.
- **End of turn**: the findings are sent again when the agent finishes, if they are still open. This costs one more agent reply per message.

When the agent asks for a check, it gets every level of every rule that is on, whatever the switches in the table say. A rule that is off is not run, even then.

## Eight topics

The table groups the rules into eight topics. Some examples:

- **Spacing**: Uneven spacing, Crowded neighbours, Text on the card's edge, Related items apart.
- **Composition**: Off centre, Nearly aligned, No focal point.
- **Readability**: Low contrast, Type sizes too close, Unreadable text.
- **Colour**: Colour harmony, Colours clash, Mismatched colours.
- **Consistency**: Near-duplicate values, Card paddings, Inconsistent look for the same role.
- **Finish**: Text that does not fit, Merged surfaces, Hidden content, Broken layout.
- **Reuse**: Colour not linked. A fill or stroke has exactly the colour of a library colour or an active colour token, but is not linked to it. It is a Warning, on **Show me** and **Send to agent** by default. Layers inside a copy of a component are not reported. The findings are also in the **Diagnosis** panel, in its Reuse section, and a layer with one is marked "Not linked" in the tree.
- **Reuse**: Copy of a component. A group or board has the structure, size and look of a component of this file or of a connected library, but is not an instance of it. It is a Warning, on **Show me** and **Send to agent** by default. **Replace with** the component opens a preview of what is kept and what is lost, and one undo takes it back. Not reported: instances, a main compared with its own component or variant set, hidden layers and parts of more than 60 layers. A part that is built the same way and has about the same size, but looks different, is a Hint.
- **Reuse**: Could be a component. Three or more parts of one screen are alike and none is an instance. It is a Hint, on **Show me** by default. Its button is **Ask the agent**.
- **Reuse**: Detached by the agent. The agent detached an instance in this session, so it no longer follows its component. It is a Hint, on **Show me** and **Send to agent** by default. **Link back to** the component works as the replacement above. The notes are kept until the plugin is reloaded; a detach made by you is not reported.
- **Reuse**: Text close to a library style. A text has the font, weight and style of a library text style and nearly its size (2 px or less), but does not equal any style. It is a Hint, on **Show me** by default and not sent to the agent. **Use** the style opens a preview of the values that change. Texts with mixed styles or with a token on one of those values are not reported.
- **Reuse**: Value has a token. A corner radius, gap, padding, font size or stroke width equals an active token of that type, no token is applied to it, and the page already uses tokens of that type. It is a Hint, on **Show me** by default and not sent to the agent. **Use token** applies it. If a theme can change the token, or several tokens fit, a preview opens first.

- **Design system**: ten Lint rules about the health of the file's design system, not about the page. See [Design system](#design-system).

A **Near-duplicate values** finding about two colours, one of them from this file's library, also has a button that links the layers with the other colour to it. It changes their colour, so a preview opens first. All these buttons work in Page check and in the Diagnosis panel, and one undo takes a click back. A click links or changes at most 100 layers; **Replace with** replaces at most 20 parts.

Use the filter above the table to show all rules, only Lint or only Opinion.

## Design system

These rules check the components, colours, text styles and tokens of the file. They do not look at the page, and they never run while you edit by hand. **Check design system** in the Diagnosis panel runs all ten and shows every finding, whatever **Show me** says. With Lint off they do not run after an agent turn, but a check still works.

| Rule | Reports | Level | Default |
|---|---|---|---|
| Component out of place | A component that is not in the home of the design system | Warning | Show me. Never sent to the agent |
| Wrong folder or set | A colour or text style outside the folder that at least 80% of its kind share (from 5 of them), or a token in a set of the other kind | Hint | Off in Page check. Never sent to the agent |
| Unclear name | A default name, an invalid variant name (Warnings), an empty part, one family written in two ways (Hints) | Warning, Hint | Show me for Warnings. Never sent to the agent for now |
| Duplicate in the system | Two assets with the same folder and name (Warning), equal colours in one folder or equal text styles (Hint) | Warning, Hint | Show me and Send to agent for Warnings |
| Missing variants or states | An interactive family without a focus or disabled state, or a variant set with a few combinations missing | Hint | Off in Page check. Never sent to the agent |
| Broken token | A reference to a missing token, a circle, or no value in a theme | Warning | Show me and Send to agent |
| Not used in this file | A component, colour or token that no layer of this file uses. Other files may use it. Text styles are left out: a plugin cannot read which one a text uses | Hint | Off in Page check. Never sent to the agent |
| Low contrast between roles | A text colour token on a surface colour token below 3:1 (Warning) or below 4.5:1 (Hint), in each theme | Warning, Hint | Show me and Send to agent for Warnings |
| Not documented | No documentation board in a system of 5 or more units, or an interactive component without a note | Hint | Off in Page check. Never sent to the agent |
| Broken in Penpot | A component without a main, or an error of Penpot about a component or variant | Warning | Show me and Send to agent |

With fewer than 5 components only Broken token and Broken in Penpot report.

Some findings have a button that changes the asset:

- **Rename to** a name, for an Unclear name that differs only in capital letters.
- **Move to** a folder, for a Wrong folder or set finding about a colour or text style.

Both open a preview first. Ids and values stay, every file that uses the library gets the change, and one undo takes a click back. A component's layers that have its name are renamed too, and the whole variant set changes. One click changes at most 20 assets. Tokens are never renamed or moved.

**Check the rest** reads only what a stopped or failed check did not. In a file with no design system of its own, **Check** with a connected library's name reads that library. Its report is read only: open that file to change it.

## The first request of the decision model

The first request asks about one picture of the screen in one go:

- Four breakers. Hidden content, unreadable text and a broken layout end the run. So does an almost empty picture, when the screen also has fewer than 3 visible layers; then you get one line, "Not judged: the picture is almost empty". Clashing colours are an Issue, and the run goes on.
- Six rules on what is left undone or looks wrong: Placeholder content, Cut-off content, One part less finished, Unclear main action, Something left behind and Distorted picture. A rule that is off is not asked. Cut-off content is not asked when a long page was cut to its first screen.
- What kind of screen it is, whether it is a wireframe, and 39 questions on what is seen on it. You and the agent get this as information, for example "Judged as: a landing page. Seen: header, hero, button." and, when a part that this kind of screen usually has is not seen, "No call to action is seen.". It can be wrong. These lines have no level and no Ignore.

The switch **Describe what the reviewer sees** in Settings > Guardrails turns the 39 questions and the lines about what is seen off. With it on, the first request is about 11,500 tokens; with it off, about 4,000. A provider with a low limit per minute can refuse several checks in a row; the message of the agent's check then names the limit.

Routes, which would let the kind of screen change what is asked next, are built and switched off until the two answers have been tested.

## The follow-up

When the decision model sees a problem, it is asked a second time about at most three of them: what causes each one, and where it is. For the "where", numbered tags are drawn on a copy of the picture; your design is not changed. When the answer points at one part, that part is pictured on its own and asked about once more. The finding then shows the part, the cause and what to try.

Each question is asked twice, with the answers in another order. When the two readings differ, or neither is sure, the cause or place is left out; the product does not guess. A follow-up that fails or takes too long loses no finding. A run with a problem costs up to two requests more. How noticeable each problem is comes with the first answers, at no extra request.

## Two places for findings

- **AI review** is in the chat, where the review ran. It gives the decision model's opinions on one screen, as it looked when its picture was taken. It never updates: a new review makes a new card, and the older card says "A newer review of this screen is further down".
- **Page check** is under the message box. It measures the current page, or your selection, in code. It updates after every change and costs nothing.

The first time one of them has something to show, a note "Two kinds of checks" explains both. "Got it" closes it for good. There is no note while there is no Page check row.

### The AI review card

The card is titled "AI review: <screen>" and always says what it covers, for example "Covers this screen only, as it looked at 10:54 PM. AI opinions, so they can be wrong." It lists Issues, then Warnings, each with what is wrong, why it matters, how noticeable it is when that is known, and what to try. Unsure opinions are behind a link such as "Show 4 unsure opinions". When the page is edited after the picture, the card says "The page has changed since this review". A review that failed says what happened and that your design is unchanged.

When a later review asks about a finding again and gets no clear answer, the finding stays, marked "Not confirmed by the latest review", below the others. One that was not asked again is marked "From an earlier review, not checked again".

### Page check

The line under the message box counts places, for example "Page check: 19 warnings, 29 hints on Page 1". Open it for the list. The list says what it covers: everything on the page, your selection only, or only part of the page when the check was cut off.

Findings of the same rule and level are one group, for example "Off centre, 12 places", with one explanation. A rule that reports different kinds of problem has one group for each kind. For many rules the group also gives the smallest and the largest measurement. "Show all 12 places" selects them in Penpot. "List the 12 places" opens the single places, each with its own Show and Ignore. Ignore on a group ignores the places it has now; a place that appears later is listed.

A measured hint that an AI review also noticed is listed as a Warning and says "Measured. An AI review noticed it too." While an AI review of this chat has open findings on the current page, the list ends with "Not included here: AI reviews" and a "Show in chat" button for each screen.

After the decision model has looked at a screen, a measured finding can also say its **impact**: how noticeable it is, High, Medium or Low. It is not a level: it never turns a Hint into a Warning, and a Low impact is no reason to skip a finding. Within one level, High findings come first. It is shown only when it is known, and only until the finding changes or the file is closed.

### Buttons in both places

- **Show** selects the shape or the part in Penpot.
- **Ignore** marks a finding as not a problem, or hides it for now. An ignored opinion stays ignored in later reviews of the same screen.
- **Ask the agent to fix these** puts a request for the open Issues and Warnings in the message box, at most 20; you send it. On a card it holds the findings of that card. Findings marked "Not confirmed by the latest review" are left out.
- **Review again** and **Try again** on a card also only write a message. No button starts a review by itself.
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
