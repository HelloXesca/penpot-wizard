# SRS-22 launch kit: accounts and listings (FR-2.4, FR-6)

Texts to paste and steps to follow. After each one, write the URL and date in the checklist in SRS-22 §11.

**Before the posts:** the website release with `/compare` must be live, because the posts link to the site.

## 1. Google Search Console

1. Open https://search.google.com/search-console and choose **Add property** > **Domain**. Enter `aipenpotwizard.app`.
2. Copy the TXT record that Google shows (`google-site-verification=…`).
3. Add it in Vercel: team Spaii Labs > Domains > `aipenpotwizard.app` > DNS records. Type `TXT`, name empty, value as copied. Then choose **Verify** in Google.
4. Under **Sitemaps**, submit `https://aipenpotwizard.app/sitemap.xml`.
5. Under **URL inspection**, request indexing for:
   - `https://aipenpotwizard.app`
   - `https://aipenpotwizard.app/install`
   - `https://aipenpotwizard.app/compare`

## 2. Bing Webmaster Tools

1. Open https://www.bing.com/webmasters and import the site from Google Search Console. This needs no second DNS record.
2. Check that the sitemap is listed. If it is not, submit the same URL.

## 3. GitHub "About"

On https://github.com/HelloXesca/penpot-wizard, choose the gear next to **About** and paste:

> AI Wizard for Penpot is a free, open source Penpot plugin: you chat with AI agents that draw editable screens and design systems on your canvas, using your own OpenAI or OpenRouter key.

Keep the website and the topics as they are.

## 4. Penpot community forum

Post at https://community.penpot.app, in the category for plugins.

**Title:** AI Wizard for Penpot: a free, open source plugin to design with AI agents inside Penpot

**Text:**

> Hi all. We are Axel and Xesca, and we make AI Wizard for Penpot.
>
> AI Wizard for Penpot is a free, open source Penpot plugin: you chat with AI agents that draw editable screens and design systems on your canvas, using your own OpenAI or OpenRouter key.
>
> A few things to know:
>
> - The chat is inside Penpot. You don't need an MCP server or a separate AI app.
> - It can build library colours, typographies, components, variants and tokens, and it can work on designs you already have.
> - Agents check their own work for things like spacing, alignment and contrast, and fix what they find.
> - Your key is stored in your browser, and requests go straight to the provider you chose. You pay that provider for what you use.
>
> To try it, paste this URL in Penpot's Plugins dialog: `https://penpot-wizard.vercel.app/manifest.json`
>
> Install steps: https://aipenpotwizard.app/install
> How it compares with Penpot's MCP server and other AI plugins: https://aipenpotwizard.app/compare
> Code (MIT): https://github.com/HelloXesca/penpot-wizard
>
> We would like to hear what works and what doesn't. If a result looks wrong, tell us what you asked for and what you got.

## 5. AlternativeTo

- **Name:** AI Wizard for Penpot
- **Website:** https://aipenpotwizard.app
- **Licence:** open source (MIT), free
- **Platform:** web (Penpot plugin)
- **Description:** AI Wizard for Penpot is a free, open source Penpot plugin: you chat with AI agents that draw editable screens and design systems on your canvas, using your own OpenAI or OpenRouter key. The chat runs inside Penpot, so there is no MCP server or separate AI app to set up. Your key is stored in your browser, and you pay your AI provider for what you use.

## 6. Product Hunt

- **Name:** AI Wizard for Penpot
- **Tagline:** Chat with AI agents that design inside Penpot
- **Link:** https://aipenpotwizard.app
- **Description:** AI Wizard for Penpot is a free, open source Penpot plugin: you chat with AI agents that draw editable screens and design systems on your canvas, using your own OpenAI or OpenRouter key.
- **First comment:**

> Hi Product Hunt, we are Axel, an industrial designer, and Xesca, a software engineer.
>
> AI Wizard puts an AI chat inside Penpot, the open source design tool. You describe a screen or a design system, and agents draw it as normal Penpot layers that you can keep editing.
>
> The plugin is free and MIT licensed. You bring your own OpenAI or OpenRouter key, so you pay the provider for what you use. The key stays in your browser.
>
> What would you want it to design first?
