# Draft: /compare article (SRS-22 FR-4.4)

Status: draft for the product owner's review. Facts from `srs-22-competitors.md` (checked 2026-12-21) and this repo's README. Not built yet: it ships in Part 3.

- **Title:** AI tools for Penpot compared: plugins and MCP servers
- **Description:** How AI Wizard for Penpot compares with the Penpot MCP server and other AI plugins: where you chat, what you install, which models, and what each can build.

---

# AI tools for Penpot, compared

Last checked: 2026-12-21

There are two ways to use AI with Penpot today. You can connect an outside AI app to Penpot through an MCP server, or you can use a plugin that puts the AI chat inside Penpot itself. This page compares the main options, so you can pick the one that fits how you work.

**Short answer:** if you want to design with AI without setting anything up outside Penpot, use a plugin such as AI Wizard for Penpot. No MCP required. If you already work in an AI coding app such as Claude Code or Cursor, and want it to read and change your Penpot files from there, use Penpot's official MCP server.

## At a glance

| | AI Wizard for Penpot | Penpot MCP server (official) | Penpot AVA | penpot-mcp (montevive) | Design MD Skills |
|---|---|---|---|---|---|
| Where you chat | Inside Penpot | In an external MCP client (Claude, Cursor, Codex, VS Code, OpenCode…) | Inside Penpot | In an external MCP client | No chat (a form inside Penpot) |
| What you set up | The plugin | An MCP client, plus the server URL with OAuth or an MCP key (or a local server with `npx`) | The plugin | Python 3.12+, the package and your Penpot credentials | The plugin |
| AI model | Your own OpenAI or OpenRouter key | Any model your client uses | Your own key for any OpenAI-compatible API, including local models via Ollama | Any model your client uses | None: it writes a file for other AI tools |
| Draws and edits designs | Yes | Yes | Yes | No, reads and exports only | No |
| Design systems (library colours, typographies, components, tokens) | Yes | Yes (tokens, variants, audits) | Not stated | No | Describes one in a file |
| Price | Free; you pay your AI provider | Free; you pay your AI provider | No price stated | Free | Free |
| Licence | MIT | MPL-2.0 | Not stated | README says MIT | MIT |

## AI Wizard for Penpot

AI Wizard for Penpot is a free, open source Penpot plugin: you chat with AI agents that draw editable screens and design systems on your canvas, using your own OpenAI or OpenRouter key. No MCP required: it runs entirely inside Penpot, with no MCP server, no desktop AI app and nothing to install beyond the plugin.

What it adds beyond drawing:
- **Design systems:** library colours, typographies, components, variant sets and token themes.
- **It checks its own work:** agents look at a preview of the board and fix what they see. Guardrails measure spacing, alignment, contrast and text fit and send the findings back to the agent.
- **Choose how smart, per message:** Ultra, High, Medium or Low, with what the conversation has cost shown in the chat header.
- **Safe to try:** each change is one undo step, and a version is saved before the first big change in a message.
- **Your key stays in your browser:** requests go straight to your provider, with no AI Wizard server in between.

Best for: designers who want AI inside the tool they already use, with no setup outside Penpot.

## Penpot MCP server (official)

Penpot's MCP server connects an AI app that supports MCP (Claude, Cursor, Codex, VS Code, OpenCode and others) to your Penpot files. Penpot hosts the server, and you connect with OAuth or an MCP key; advanced users can run it locally. It works with any model your AI app uses, and Penpot does not charge for it. Agents can read, edit and create across your team's projects, including tokens, variants and new screens, and can generate HTML and CSS. Since Penpot 2.20 (December 2026) an agent can work across several files.

Best for: people who already work in an AI coding app, want one agent across design and code, or work across many files at once.

Sources: [help.penpot.app/mcp](https://help.penpot.app/mcp/), [penpot.app/ai/mcp-server](https://penpot.app/ai/mcp-server), [Penpot release notes](https://penpot.app/release-notes)

## Penpot AVA – AI Visual Assistant

AVA is a community plugin with a chat inside Penpot. It reads the canvas and runs code in the plugin to create or change shapes. It works with any OpenAI-compatible API, including local models through Ollama, and keeps your key in the browser.

Best for: people who want an in-Penpot chat running on a local or self-hosted model.

Sources: [Penpot hub listing](https://penpot.app/penpothub/plugins/penpot-ai-visual-assistant), [GitHub](https://github.com/pradeepsinghjaroliya/penpot-ava)

## penpot-mcp by montevive

A community MCP server written in Python. It lets an MCP client such as Claude Desktop or Cursor list, read, search and export Penpot files. It has no tools to create or edit designs. Its last update was in June 2025.

Best for: read-only access to Penpot files from an MCP client.

Source: [GitHub](https://github.com/montevive/penpot-mcp)

## Design MD Skills

A plugin that turns your design choices (colours, type, spacing, shadows, motion and rules) into a `skill.md` file for AI tools such as Claude, Codex, Gemini or Cursor. It does not call an AI model or draw on the canvas.

Best for: handing your design rules to an AI coding tool.

Sources: [Penpot hub listing](https://penpot.app/penpothub/plugins/design-md-skills), [GitHub](https://github.com/bergside/penpot-design-skills-plugin)

## Which one should I use?

- **You design in Penpot and want AI without extra setup:** AI Wizard for Penpot or AVA. Pick AI Wizard for design systems, self-checks and guardrails; AVA if you want a local model.
- **You already use Claude Code, Cursor or another MCP client:** the official Penpot MCP server.
- **You only need your AI tool to read Penpot files:** the official MCP server, or montevive's penpot-mcp.
- **You want your AI coding tool to follow your design rules:** Design MD Skills.

You can use more than one. A plugin and the MCP server work on the same Penpot files.

## Questions

**Do I need MCP to use AI in Penpot?** No. A plugin such as AI Wizard for Penpot runs inside Penpot and talks to your AI provider directly. MCP is for connecting an AI app outside Penpot.

**Are these tools free?** The tools in this table are free to use. AI Wizard for Penpot, AVA and the Penpot MCP server all use your own AI provider, so you pay that provider for what you use.

---

## Review notes (not for publication)

- Uncertain, deliberately left out: whether the official MCP works on Penpot's free plan; whether its remote mode still needs the separate plugin; AVA's price and licence beyond "not stated".
- 72F Design System Generator left out: no longer on the hub, repo 404.
- Other hub plugins that use AI for images or translation are left out: none generates designs from a prompt.
- "A plugin and the MCP server work on the same Penpot files" follows from both editing the file through Penpot's plugin API; check once in practice before publishing.
- JSON-LD for this page: `BreadcrumbList` only (FR-3.5). The two questions also go in the home FAQ (FR-5).
