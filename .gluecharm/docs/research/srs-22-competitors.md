# SRS-22 research: AI tools for Penpot (checked 2026-12-21)

Source for the comparison article (SRS-22 FR-4.4). Every claim comes from the product's own page, repo or registry. Recheck on every Penpot release (SRS-22 R-3).

## Summary

| Product | Where you chat | What you install | Model and key | Creates designs? | Price, licence |
|---|---|---|---|---|---|
| Penpot MCP server (official) | External MCP client (Claude, Cursor, Codex, VS Code, OpenCode…) | Remote: server URL + OAuth or MCP key, plus an MCP client. Local: `npx @penpot/mcp@stable` + plugin | Any LLM through your client; you pay the LLM | Yes: read, edit, create; tokens, variants, screens; HTML/CSS | Free ("No paywalls"); MPL-2.0 |
| montevive/penpot-mcp (community) | External MCP client (Claude Desktop, Cursor) | Python 3.12+ package + Penpot credentials | The client's LLM | No: read and export only | Free; README says MIT, no LICENSE file |
| Penpot AVA (PSJ) | Inside Penpot | Plugin (hosted manifest or self-host) | Own key, any OpenAI-compatible API incl. Ollama; key in browser | Yes: creates and modifies shapes via JS | No price or licence stated |
| Design MD Skills (TypeUI / bergside) | Inside Penpot, a form (no chat) | Plugin | Calls no AI | No: writes a `skill.md` for external AI tools | MIT |
| 72F Design System Generator | — | — | — | — | Not verifiable: gone from the hub, repo 404. Left out |

## Penpot MCP server (official)

- Connects an MCP-compatible AI client to your Penpot files. Clients named: Cursor, Claude Code, Codex, Claude.ai, Claude Desktop, VS Code; Penpot's guide uses OpenCode.
- Remote mode (hosted by Penpot, "best option for most users"): add `https://<your-penpot-domain>/mcp/stream` to the client, sign in with OAuth or pass an MCP key (from Integrations). Local mode: `npx @penpot/mcp@stable` (Node 22), keep the terminal open, load the plugin from `http://localhost:4400/manifest.json`. In both: open the file, MCP → Connect.
- "Any agent. Any LLM." Penpot hosts no model; you pay your own LLM. Help page: a vision-language model is required for image understanding.
- Read, edit and create across projects and files of the team. Documented tasks: tokens, variants, renaming layers, organising pages and components, design-system audits, new screens from an existing system, HTML/CSS, asset export.
- Free and open, "Unlimited MCP calls". MPL-2.0 (`penpot/penpot`, code in `mcp/`).
- Penpot 2.20 (3 Dec 2026): multi-file agents, OAuth connection, MCP feedback from inside Penpot.
- Related: `penpot/penpot-ai-kit` (CC-BY-4.0): 16 skills/workflows for MCP clients.
- Sources: https://help.penpot.app/mcp/ · https://penpot.app/ai/mcp-server · https://penpot.app/ai/ai-workflows · https://penpot.app/blog/set-up-penpot-mcp-with-openrouter-and-opencode-in-6-steps/ · https://penpot.app/release-notes · https://github.com/penpot/penpot/tree/develop/mcp · https://github.com/penpot/penpot-ai-kit
- Not verified: whether remote mode still needs the separate plugin; whether it works on Penpot's free plan; which version `@stable` installs (npm stable 2.15.4, next 2.20.0).

## montevive/penpot-mcp

- Community MCP server, Python. Tools: list projects, get files, get object tree, search, export. No create or edit tools.
- Last commit 2025-06-29; PyPI 0.1.2. README warns Cloudflare on penpot.app can block API requests.
- Sources: https://github.com/montevive/penpot-mcp · https://pypi.org/pypi/penpot-mcp/json

## Penpot AVA – AI Visual Assistant

- Chat inside Penpot that controls the canvas through natural language. One `execute_penpot_code` tool runs JavaScript in the plugin to create or modify shapes.
- Own key for any OpenAI-compatible API (OpenAI, local models via Ollama; Anthropic via a proxy). Settings in localStorage; README: the key never leaves the browser.
- Tokens, components and code export not mentioned. No price or licence stated. Last commit 2026-03-23.
- Sources: https://penpot.app/penpothub/plugins/penpot-ai-visual-assistant · https://github.com/pradeepsinghjaroliya/penpot-ava

## Design MD Skills

- Form-based configurator inside Penpot that writes a `design.md`/`skill.md` (colours, type, spacing, shadows, motion, rules) for external AI tools (Claude, Codex, Gemini, Cursor). Calls no model, draws nothing. MIT.
- Sources: https://penpot.app/penpothub/plugins/design-md-skills · https://github.com/bergside/penpot-design-skills-plugin

## Other hub plugins using AI (hub descriptions only, not verified further)

Image tools (Maskr-AI, Sprite AI), translation (Lingolense, OIM), token descriptions (Token Mode Matrix), design-to-code (Locofy Lightning), HTML to layers (HTML TO DESIGN, HTML2PP). None generates designs from a prompt. Not in the article's table; one line at most.
