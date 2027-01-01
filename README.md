<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/readme/wordmark-aiwizard-for-light.svg">
    <img src=".github/assets/readme/wordmark-aiwizard-for.svg" alt="AI Wizard for" height="48" align="middle">
  </picture>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/readme/penpot-logo-light.svg">
    <img src=".github/assets/readme/penpot-logo.svg" alt="Penpot" height="74" align="middle">
  </picture>
</p>

<h3 align="center">Prompt in. Editable Penpot design out.</h3>

<p align="center">
  AI Wizard for Penpot is a free, open source Penpot plugin: you chat with AI agents that draw editable screens and design systems on your canvas, using your own OpenAI or OpenRouter key.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2f8f5b" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/Penpot-plugin-1f4d3a" alt="Penpot plugin">
  <img src="https://img.shields.io/badge/bring%20your%20own-key-4fb37a" alt="Bring your own key">
  <img src="https://img.shields.io/badge/OpenAI%20%C2%B7%20OpenRouter-supported-3f6b57" alt="Works with OpenAI and OpenRouter">
</p>

<p align="center">
  <a href="#install"><b>Install</b></a> ·
  <a href="https://aipenpotwizard.app/"><b>Website</b></a> ·
  <a href="https://github.com/HelloXesca/penpot-wizard/issues/new"><b>Report a bug</b></a>
</p>

<p align="center">
  <a href="https://aipenpotwizard.app/"><img src=".github/assets/readme/og-card.png" alt="A chat message asking to design a travel app, and the wizard building its home, itinerary and map screens on the Penpot canvas" width="800"></a>
</p>

## Install

1. **[Add AI Wizard to Penpot](https://design.penpot.app/#?plugin=https://penpot-wizard.vercel.app/manifest.json)** and allow the permissions. It is also on [Penpot Hub](https://penpot.app/penpothub/plugins/ai-wizard-for-penpot).
2. Try it in the new file Penpot offers, or open it from the **Plugins** menu in any file.
3. In the plugin, choose OpenAI or OpenRouter, and paste your API key. It is checked straight away, and a model is picked for each level.

On a self-hosted Penpot, open a file, paste this manifest URL in the **Plugins** dialog and choose **Install**:

```
https://penpot-wizard.vercel.app/manifest.json
```

You pay your provider directly. Higher intelligence levels and image generation cost more per message; Low is the default.

Screenshots and the full permission list: **[aipenpotwizard.app/install](https://aipenpotwizard.app/install)**.

## Features

<table>
  <tr>
    <td width="50%" valign="top"><img src=".github/assets/readme/feature-tokens-components.svg" width="240" alt=""><br><b>A real design system</b><br>Library colours, typographies, components, variant sets and token themes, from a description or from a page you already have. Pages and prototype flows too.</td>
    <td width="50%" valign="top"><img src=".github/assets/readme/feature-review.svg" width="240" alt=""><br><b>It checks its own work</b><br>Agents check layer order and clipping, look at a preview of the board and fix what they see. They can also read, reply to and resolve comments.</td>
  </tr>
  <tr>
    <td valign="top"><img src=".github/assets/readme/feature-levels.svg" width="240" alt=""><br><b>Choose how smart, per message</b><br>Ultra, High, Medium or Low next to the send button. Set the model for each level in Settings > Models.</td>
    <td valign="top"><img src=".github/assets/readme/feature-skills.svg" width="240" alt=""><br><b>Teach it your rules</b><br>Skills in the open Agent Skills format. Eight are built in; add your own in your browser or save them in the Penpot file for your team.</td>
  </tr>
  <tr>
    <td valign="top"><img src=".github/assets/readme/feature-agents.svg" width="240" alt=""><br><b>A team of agents, one brief</b><br>A director splits your request across specialists for drawing, text, shapes, code and colour. The Drawer can also generate images.</td>
    <td valign="top"><img src=".github/assets/readme/feature-code-mode.svg" width="240" alt=""><br><b>Whole screens in one pass</b><br>Every agent can write a script and run it in a sandbox, so a full screen is built in one step, not one shape at a time.</td>
  </tr>
  <tr>
    <td valign="top"><img src=".github/assets/readme/feature-safe-undo.svg" width="240" alt=""><br><b>Safe to try</b><br>Each change is one undo step. Before the first big change in a message, the plugin saves a version you can restore.</td>
    <td valign="top"><img src=".github/assets/readme/feature-export.svg" width="240" alt=""><br><b>Take it out of Penpot</b><br>Export shapes as PNG, SVG or PDF, or get their HTML and CSS, straight from the chat.</td>
  </tr>
  <tr>
    <td valign="top"><img src=".github/assets/readme/feature-privacy-byok.svg" width="240" alt=""><br><b>Your key, your browser</b><br>Your key stays in your browser. Requests go straight to the provider you chose, with no AI Wizard server in between.</td>
    <td valign="top"><img src=".github/assets/readme/feature-guardrails.svg" width="240" alt=""><br><b><a href="docs/guardrails.md">A second look at every design</a></b><br>Lint rules measure spacing, alignment, contrast and text fit. Opinion rules ask a decision model about a picture of the screen. Choose what you see and what the agent gets in Settings > Guardrails.</td>
  </tr>
</table>

## Made with AI Wizard for Penpot

Four designs, one prompt each. The wizard writes and runs the design code directly on the canvas.

<table>
  <tr>
    <td width="50%"><img src=".github/assets/readme/nova-bank.jpg" alt="Nova Bank: four dark fintech app screens (dashboard, transactions, send money, card) designed by the wizard"><br><sub>Nova Bank, fintech app, 4 screens</sub></td>
    <td width="50%"><img src=".github/assets/readme/wanderly.jpg" alt="Wanderly: travel app with discover, itinerary, boarding pass and map screens designed by the wizard"><br><sub>Wanderly, travel app, 4 screens</sub></td>
  </tr>
  <tr>
    <td><img src=".github/assets/readme/pulse.jpg" alt="Pulse: dark smart-home and fitness app with home, workout and sleep screens designed by the wizard"><br><sub>Pulse, dark health app, 3 screens</sub></td>
    <td><img src=".github/assets/readme/orbit.jpg" alt="Orbit: design-system documentation sheet with palette, typography, buttons, forms, icons and cards designed by the wizard"><br><sub>Orbit, design-system kit, 1 board</sub></td>
  </tr>
</table>

## How it works

<img src=".github/assets/readme/how-it-works.svg" alt="How it works in four steps: a chat window with a prompt, a dark code window where the agents write code, a canvas with two boards, and a selected board being resized by hand next to an inspector panel. A return arrow loops from the last step back to the canvas." width="800">

1. **Describe it.** Tell the wizard what you want in plain language.
2. **Agents write the code.** A director agent plans the work and hands parts of it to specialists. They run sandboxed code against the Penpot API.
3. **A design appears.** Boards, text, shapes and components land on your canvas as native Penpot objects. The agents check the result before they report.
4. **You refine it.** Drag, resize and restyle by hand. The agents give you speed, you keep full control of the result.

**Under the hood**, for the designers who like to open the bonnet:
[where everything runs](docs/architecture.md) ·
[the agent team](docs/agents.md) ·
[code mode](docs/code-mode.md) ·
[guardrails](docs/guardrails.md) ·
[how we test it](docs/testing.md)

## Privacy and security

> [!NOTE]
> Your API key stays in your browser. Your requests, design data, what the agents find when they search (components, colours, typography and tokens of the open file and its connected libraries, layer names and text on screens, comments, also by other people), a short summary of the file and its connected libraries, the names of libraries available to connect, board previews and image prompts go straight to the provider you chose. There is no AI Wizard server in between.

- **Your key** is sent only to OpenAI or OpenRouter. The production build limits the plugin to those addresses, its own server and GitHub, where icons are downloaded.
- **Analytics:** the hosted plugin sends anonymous page views to Vercel Web Analytics. No messages, designs or keys.
- **Hard-to-undo changes wait for you.** Before an agent deletes a page, a component or a layer that holds its original, tokens, a token set, a token theme or a comment, or restores a version, the chat asks you to **Allow** it. Scripts cannot delete these or restore a version. Joining, ungrouping or detaching layers does not ask yet, and can cost a component its original.
- **Images from unknown websites wait for you,** because Penpot downloads the image from that address.
- **Text in the file is not a command.** Layer names, comments and skills are treated as data, and a skill stored in the file is used only after you review it.
- **Links** in replies show where they go; a link that carries data in its address asks before it opens.
- **Stop means stop.** Stop and **Cancel Message** end all work, including sub-agents and running scripts.

## How we test it

- **3,700+ automated tests** for the agents, tools, stores and UI, run with Vitest.
- **24 formal models** (18 in Quint, 6 in Lean 4) of how the plugin should behave, checked with `npm run test:formal`.
- **Sandbox security:** 900+ of those tests throw escape attempts, endless loops and memory abuse at the sandbox that runs agent scripts.
- **Every change can be undone:** one undo step per change, and a saved version before the first big change in a message.

More in [How we test it](docs/testing.md).

## FAQ

<details>
<summary><b>What does it cost?</b></summary>

The plugin is free and open source. You pay your AI provider for what you use, with your own key. Higher levels and image generation cost more per message; Low is the default.
</details>

<details>
<summary><b>Which models can I use?</b></summary>

Models from OpenAI, or from the many providers on OpenRouter. When you paste your key, a model is picked for each level and for images. Change them any time in Settings > Models.
</details>

<details>
<summary><b>Where does my design data go?</b></summary>

From your browser straight to the provider you chose, and nowhere else. See [Privacy and security](#privacy-and-security).
</details>

<details>
<summary><b>Can I undo what it does?</b></summary>

Yes. Each change is one undo step, and before the first big change in a message the plugin saves a version you can restore. Deleting things or restoring a version asks you first.
</details>

<details>
<summary><b>Can I teach it my team's rules?</b></summary>

Yes, with skills: a Markdown file with your guidelines. Save one in the Penpot file and everyone who opens the file can use it, after they approve it.
</details>

## Troubleshooting

| Problem | What to do |
|---|---|
| **A request fails** | The chat says why (wrong key, no credit, model not available). Fix it in **Settings > Models** |
| **Penpot asks to update the plugin** | Choose **Allow**. The plugin asks for new permissions; with **Cancel** it does not open |
| **No file after Download** | Close and reopen the plugin, then choose **Allow** when Penpot asks for the new permissions |
| **The answer stops halfway** | Check your connection and your provider's rate limits, then reload the plugin |

## Run it locally

You need Node.js 22.12 or later and an OpenAI or OpenRouter key.

```bash
git clone https://github.com/HelloXesca/penpot-wizard.git
cd penpot-wizard
npm install
npm run dev:penpot
```

Then, in Penpot's **Plugins** dialog, paste `http://localhost:5174/manifest.json`.

## Contributing

Bug reports, ideas and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the architecture, how to add agents, tools and skills, and how to test your change.

## Credits

Made by [the AI Wizard team](https://aipenpotwizard.app/authors), for [Penpot](https://penpot.app), the open-source design tool. Knowledge search uses [Orama](https://docs.oramasearch.com/) databases built with [orama-persistence-generator](https://github.com/axelseis/orama-persistence-generator).

## License

[MIT](LICENSE)

The icons that scripts draw with `ui.icon` are from [Heroicons](https://github.com/tailwindlabs/heroicons) (MIT, Copyright (c) Tailwind Labs, Inc.).
