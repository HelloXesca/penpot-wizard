# SRS-22: Search and AI-assistant visibility for aipenpotwizard.app

**Document ID:** SRS-22
**Title:** Get aipenpotwizard.app indexed, fix its metadata, and make it the page that search engines and AI assistants (ChatGPT, Claude, Perplexity, Gemini, Copilot) find, read and cite when people ask about AI in Penpot
**Version:** 0.1
**Status:** Parts 1 to 3 live since 2026-12-28 and checked on the live site (§11.6). Part 4: README, manifest and Penpot hub listing done. To do by the product owner: Search Console, Bing, GitHub "About", community posts. FR-7 (monthly visibility checks) not started. D-4 and D-9 confirmed 2026-12-21; the other decisions are proposals, built as proposed
**Last updated:** 2026-12-28
**Repositories:** plugin `penpot-wizard` (this repo: this SRS, the formal model, `README.md`, `public/manifest.json`), website `penpot-ai-wizard` (most of the change)
**Depends on:** SRS-11 (website content), SRS-13 (README), SRS-20 (guardrails pages on the site)

## 1. Purpose

On 2026-12-21 the product is invisible to search. Web search does not return aipenpotwizard.app, the GitHub repository or the product name, even for the exact query "AI Wizard for Penpot". Assistants that answer from search results therefore say the product does not exist, and they recommend the Penpot MCP server or other plugins instead (§2.3).

The site itself is in decent shape: static HTML, every crawler allowed, fast responses, alt text and image sizes set. Its problems are a handful of metadata bugs, no `llms.txt`, no quotable definition or FAQ, structured data that is vague, and no presence where Penpot users and assistants look (the Penpot plugin hub above all).

This SRS fixes the bugs, adds what assistants need to quote the site, and sets up the accounts and listings that get it indexed. It also sets up a way to measure the result, because AI answers change between runs and need to be tracked over time.

## 2. Current state (diagnosis of 2026-12-21)

Measured on the live site with `curl` (browser and crawler user agents), the website repo at branch `feat/home-guardrails-and-tech`, and web search.

### 2.1 What works

- Static export: the full text is in the HTML. ~1,400 words on the home page.
- `robots.txt` is `User-agent: * / Allow: /` with the sitemap. Googlebot, Bingbot, OAI-SearchBot, GPTBot, ClaudeBot, Claude-SearchBot and PerplexityBot all get HTTP 200.
- HTTPS with HSTS; `http://` and `/install/` redirect with 308 to the canonical form.
- One `<h1>` per page, headings in order. Every `<img>` has `alt`, `width` and `height`. Hero image preloaded.
- The guardrails pages (SRS-20) use the `pageMeta` helper, so they have full Open Graph and X tags. Their titles (e.g. "Uneven spacing · Guardrails — AI Wizard for Penpot", 50 chars) are fine.
- The 404 page returns 404 with `noindex`.
- `SoftwareApplication` JSON-LD on the home page, price 0.

### 2.2 Technical findings

| ID | Finding | Impact | Evidence |
|---|---|---|---|
| F-1 | The site, the repo and the product name are not in the search index | Critical: nothing else matters until it is indexed | `"AI Wizard for Penpot"`, `aipenpotwizard.app` and `penpot-wizard HelloXesca` return no result for the site or repo. No Search Console or Bing verification tag in the HTML |
| F-2 | The plugin is not listed on the Penpot plugin hub | Critical: penpot.app is the top result for every "AI in Penpot" query, and competing plugins are listed there | `penpot.app/penpothub/plugins` has no "Wizard" entry |
| F-3 | Home URL in three forms: canonical and `og:url` are `https://aipenpotwizard.app`, sitemap and JSON-LD use `https://aipenpotwizard.app/` | Medium: mixed signal on the most important URL | `<link rel="canonical">` vs `sitemap.xml` |
| F-4 | `/feedback` is missing from the sitemap | Low | `app/sitemap.js` |
| F-5 | `/install`, `/authors`, `/feedback` lose `og:image`, `og:type`, `og:site_name` and show the home page's `twitter:title` and `twitter:description` (the shallow-merge trap in the seo skill) | Medium: shared links show no picture and the wrong text | `openGraph: { url, title }` in those three `page.jsx` files |
| F-6 | Short, generic titles and descriptions: "Install" (30 chars rendered), "Authors" (30), "Feedback" (31); authors description 85 chars, feedback 76 | Medium | §2 measurement |
| F-7 | `www.aipenpotwizard.app` redirects with **307** (temporary), not 308 | Low: link equity on www links may not consolidate | `curl -I https://www.aipenpotwizard.app/` |
| F-8 | `/llms.txt` returns 404 | Medium for coding agents and some assistants | `curl` |
| F-9 | `meta keywords` on every page | None (ignored by engines); remove as noise | layout `metadata.keywords` |
| F-10 | JSON-LD is weak: author is an invented "AI Wizard for Penpot Authors" organisation; `featureList` holds UI labels ("Safe to try", "A real design system") that mean nothing out of context; no `license`, `softwareVersion`, `dateModified`, `sameAs`, `image`, `screenshot`; `WebSite` has no `name`; JSON-LD only on the home page | Medium | home `jsonLd` |
| F-11 | `sitemap.xml` has no `lastmod` | Low | sitemap |
| F-12 | Gallery and photo JPEGs are 65–85 KB each; no WebP or AVIF | Low (LCP is the SVG hero) | `curl` sizes |

### 2.3 AI-assistant findings ("chat positioning")

Search results are what most assistants read before they answer. Four queries on 2026-12-21:

| Query | What came back | The product? |
|---|---|---|
| AI plugin for Penpot | Penpot's official MCP server (help.penpot.app, penpot.app/ai), montevive/penpot-mcp, Penpot AVA plugin, Drupal "AI Penpot", Smashing Magazine on Penpot MCP | No |
| "AI Wizard for Penpot" | The answer said no such product exists and suggested AVA, the Drupal module and the MCP server | No |
| generate design with AI in Penpot, open source alternative to Figma AI | Penpot's own pages (including `penpot.app/llms.txt`), news on Penpot, Drupal module. Conclusion: "the route is an external agent through the MCP server" | No |
| Penpot AI design system generator plugin OpenRouter | Penpot's blog post on MCP + OpenRouter + OpenCode, 72F Design System Generator, Design MD Skills, AVA. Conclusion: "no plugin connects to OpenRouter directly" | No, though that is exactly what the product does |

What this means:

- **F-13** The product's actual differentiators (a chat inside Penpot with no external AI client, the key stays in the browser, OpenRouter directly, design systems, guardrails) answer the questions people ask, but no indexed page says so. Assistants fill the gap with the Penpot MCP server.
- **F-14** Penpot shipped "AI workflows" in Penpot 2.20 (December 2026) and promotes its MCP server heavily. Every assistant will compare against it. The site never mentions it, so it cannot be cited in a "Penpot MCP vs plugin" answer.
- **F-15** The home page has no sentence an assistant can lift as a definition. The `<h1>` is "Prompt in. Editable Penpot design out." and the lead starts "Chat with specialized AI agents…", without the product name.
- **F-16** The one-line description differs on every surface: meta description, JSON-LD description, GitHub "About" ("AI chat plugin for Penpot: …"), plugin manifest ("AI Wizard for Penpot | An AI-powered chat assistant for Penpot"). Consistent wording across sources helps assistants trust and connect them.
- **F-17** Off-site footprint is small: GitHub (8 stars), r/PenpotWizardPlugin, LinkedIn. No listing on the Penpot hub, Penpot community forum, AlternativeTo, Product Hunt or AI tool directories, which are the sources assistants returned for neighbouring queries.
- **F-18** No visible "last updated" date or release history, so assistants cannot tell the facts are current.

## 3. Scope

### 3.1 In scope
- Search Console and Bing Webmaster Tools setup, sitemap submission, indexing requests (FR-2).
- Metadata, sitemap, redirects and structured data fixes on the website (FR-1 to FR-3).
- `llms.txt`, a definition sentence, a visible FAQ, a "last updated" date and one comparison page (FR-4, FR-5).
- Listing on the Penpot plugin hub and consistent descriptions on GitHub, the manifest and the README (FR-6).
- An automated check in the website build (FR-8) and a monthly AI-visibility log (FR-7).

### 3.2 Out of scope
- Paid search, ads, link buying, or posting in communities on anyone's behalf. FR-6 lists where to post; people post.
- New languages or `hreflang`.
- A blog or a docs site. Candidates for a later SRS once the site is indexed and FR-7 shows which questions people ask.
- Plugin features. Nothing here changes the plugin's behaviour.

## 4. Definitions

- **Indexable page.** A route meant to be found: every route except the 404 page.
- **URL form.** How a URL is written, here whether it ends with `/`. D-2 picks one form.
- **One-liner.** The single sentence that defines the product (D-3). The short form is the meta description.
- **Assistant.** ChatGPT (search), Claude (web search), Perplexity, Google AI Mode / AI Overviews, Microsoft Copilot.
- **Cited.** The assistant's answer links aipenpotwizard.app or the GitHub repo.
- **Prompt panel.** The fixed list of questions in FR-7.2.

## 5. Functional requirements

### FR-1: Page metadata (website)
- **FR-1.1** Every indexable page builds its metadata with one helper (move `pageMeta` from `lib/guardrails/site.js` to `lib/seo.js`), so each page has `title`, `description`, `alternates.canonical`, and complete `openGraph` (`type`, `siteName`, `locale`, `url`, `title`, `description`, `images`) and `twitter` (`card`, `title`, `description`, `images`) of its own. Fixes F-5.
- **FR-1.2** The canonical, `og:url`, the sitemap `<loc>` and any JSON-LD `url` of a page are the same string, in the D-2 form. Fixes F-3.
- **FR-1.3** Rendered titles are 30 to 60 characters and descriptions 120 to 160 (rule pages: 70 to 160, since their description is the rule's summary). No two indexable pages share a title or a description. Planned values (lengths checked in the model, §10):

  | Page | Title | Description |
  |---|---|---|
  | `/` | AI Wizard for Penpot: free, open source AI design plugin | Free, open source Penpot plugin: chat with AI agents that draw editable screens and design systems on your canvas, with your own OpenAI or OpenRouter key. |
  | `/install` | How to install AI Wizard in Penpot, hosted or self-hosted | Install AI Wizard in Penpot: paste the manifest URL, allow the permissions, pick OpenAI or OpenRouter and add your key. Steps for self-hosting too. |
  | `/authors` | AI Wizard for Penpot authors: Axel Claver and Xesca Alabart | AI Wizard for Penpot is built by Axel Claver, an industrial designer, and Xesca Alabart, a software engineer. It is open source on GitHub. |
  | `/feedback` | Feedback and bug reports for AI Wizard for Penpot | Found a bug in AI Wizard for Penpot or want a feature? Report it on GitHub, or talk it through with other users on Reddit. Say what you asked. |
  | `/guardrails` | Guardrails: checks on AI-made designs in Penpot | (unchanged) |
  | `/compare` | AI tools for Penpot compared: plugins and MCP servers | How AI Wizard for Penpot compares with the Penpot MCP server and other AI plugins: where you chat, what you install, which models, and what each can build. |

  Titles are set with `title.absolute` where the template would repeat the product name.
- **FR-1.4** Remove `keywords` from the layout metadata. Fixes F-9.
- **FR-1.5** Every page keeps exactly one `<h1>`.

### FR-2: Crawling and indexing
- **FR-2.1** `app/sitemap.js` lists every indexable page, including `/feedback` and the compare page, and nothing else. Fixes F-4.
- **FR-2.2** Each sitemap entry has `lastModified`: the date of the last commit that touched the page's source, read at build time (fallback: build date). Fixes F-11.
- **FR-2.3** `robots.txt` stays allow-all (D-5). If rules are ever added, the search and user-fetch crawlers of §1 of the ai-search skill stay allowed.
- **FR-2.4** Verify the domain in Google Search Console and Bing Webmaster Tools by DNS TXT record (no tag in the HTML), submit `https://aipenpotwizard.app/sitemap.xml` to both, and request indexing of the home, install and compare pages. Enable IndexNow in Bing (Vercel needs only the key file in `public/`). Fixes F-1.
- **FR-2.5** The 404 page stays `noindex` with no canonical.
- **FR-2.6** Every indexable page is reachable from the header or footer, except rule pages, which are linked from `/guardrails`. The compare page gets a footer link.
- **FR-2.7** In Vercel, set `www.aipenpotwizard.app` to redirect permanently (308) to the apex. Fixes F-7.

### FR-3: Structured data
- **FR-3.1** Home `SoftwareApplication`: `name` = the product name, `description` = the one-liner, `applicationCategory` `DesignApplication`, `operatingSystem` "Web (Penpot plugin)", `offers` price 0, `isAccessibleForFree` true, `license` the MIT licence URL on GitHub, `softwareVersion` and `dateModified` from the plugin release, `image` the OG card, `screenshot` one gallery image, `sameAs` GitHub, Reddit and (after FR-6.1) the Penpot hub listing, `featureList` as short plain sentences that match the visible feature cards (e.g. "Builds library colours, typographies, components and tokens"), not UI labels.
- **FR-3.2** `author` is two `Person` nodes (name, `jobTitle`, `url` → `/authors`, `sameAs` LinkedIn), the same people as the authors page. No invented organisation. Fixes F-10.
- **FR-3.3** `FAQPage` on the home page, built from the same data as the visible FAQ (FR-5), same questions, same order, same answer text.
- **FR-3.4** `WebSite` with `name` "AI Wizard for Penpot" and `url`.
- **FR-3.5** `BreadcrumbList` on rule pages (Home › Guardrails › rule) and on the compare page, matching visible breadcrumbs.
- **FR-3.6** A page marks up only what it visibly shows.
- **FR-3.7** Each change is checked with the Rich Results Test and the Schema.org validator (recorded in §11).

### FR-4: Content assistants can quote
- **FR-4.1** The home page shows the one-liner (D-3) as visible text in the hero, starting with "AI Wizard for Penpot is…". The `<h1>` may stay as it is. Fixes F-15.
- **FR-4.2** `public/llms.txt` in the llmstxt.org format: name, one-liner as the summary, a paragraph of key facts (plugin inside Penpot, OpenAI or OpenRouter key, key stays in the browser, MIT licence, hosted or self-hosted), and links to home, install, guardrails, compare, authors, feedback and the GitHub repo. Only pages in the sitemap. Fixes F-8.
- **FR-4.3** A visible "Last updated: YYYY-MM-DD" line on home and install, from one build constant (the plugin release date). Fixes F-18.
- **FR-4.4** A comparison article at `/compare` (D-4, widened 2026-12-21 at the product owner's request): AI Wizard for Penpot compared with the other AI tools for Penpot found in §2.3, at least the official Penpot MCP server, the community `montevive/penpot-mcp` server, Penpot AVA, 72F Design System Generator and Design MD Skills (the final list follows the research in `.gluecharm/docs/research/srs-22-competitors.md`). For each: what it is, where you chat (inside Penpot or an external client such as Claude Desktop, Cursor or OpenCode), what you install, which models and whose key, what it can create or edit, price and licence. One comparison table in HTML (not an image), then a short section per tool, then "Which one should I use?" by need. Leads with D-9 ("No MCP required"). Every claim about another product links that product's own page or repo, with the date read; anything not verifiable is left out. Fair and factual: say where another tool is the better choice (for example, working from an AI coding client). No "best", no invented numbers. A visible "Last checked: YYYY-MM-DD" date. Fixes F-13, F-14.
- **FR-4.5** Section leads on home and install name the product instead of starting with "it" or "this", where it reads naturally.
- **FR-4.6** The one-liner is word for word the same on the home hero, `llms.txt`, JSON-LD `description`, README first paragraph, GitHub "About", plugin manifest `description` and the Penpot hub listing. Website code takes it from one constant in `lib/seo.js`. Fixes F-16.

### FR-5: Visible FAQ
- **FR-5.1** A FAQ section on the home page, before "Get started", with these questions, each answered in one to three sentences that stand alone: Is AI Wizard for Penpot free? Which AI providers and models does it support? Does my API key leave my browser? Which Penpot version does it need? Can it edit an existing design? Which permissions does it ask for, and why? How is it different from the Penpot MCP server? Who makes it? Can I self-host it?
- **FR-5.2** Each answer is written from its source of truth and checked against it: free → install page and licence (and that you pay your AI provider for usage); providers → SRS-4; key → SRS-4 and `docs/architecture.md`; Penpot version → manifest and install page; editing → SRS-12, SRS-10; permissions → `public/manifest.json`; MCP → the compare page; authors → authors page; self-host → install page.
- **FR-5.3** Native `<details>`/`<summary>` or headings with paragraphs; answers are in the HTML, not loaded by script.

### FR-6: Presence off the site (people do these, the SRS tracks them)
- **FR-6.1** Submit the plugin to the Penpot plugin hub with the one-liner, the manifest URL, screenshots and a link to the site. Fixes F-2.
- **FR-6.2** GitHub "About" = the one-liner (shortened only if GitHub's limit forces it), website set, topics kept. README first paragraph = the one-liner.
- **FR-6.3** Plugin manifest `description` = the one-liner (in this repo, ships with the next plugin release).
- **FR-6.4** One post each, written for that community, linking the site: Penpot community forum (plugins category), AlternativeTo (as an alternative listing under Penpot add-ons), Product Hunt. Optional: AI tool directories. Each post states the same facts as the site.
- **FR-6.5** A checklist in §11 records each listing's URL and date.

### FR-7: Measurement
- **FR-7.1** §2 is the baseline (2026-12-21).
- **FR-7.2** Prompt panel, run monthly and after each release in ChatGPT (search on), Claude (web search on), Perplexity, Google AI Mode and Copilot: "What is AI Wizard for Penpot?", "Is there an AI plugin for Penpot?", "How can I generate a design system in Penpot with AI?", "Penpot plugin that uses OpenRouter", "How do I install AI Wizard for Penpot?", "Penpot MCP server or a Penpot AI plugin: which should I use?", "Open source alternative to Figma AI that works in Penpot".
- **FR-7.3** Results go to `docs/seo/ai-visibility-log.md` in the website repo: date, assistant, question, cited (y/n), mentioned (y/n), correct (y/n), competitors named. Judge the trend, not one answer.
- **FR-7.4** Monthly from Search Console and Bing: indexed pages, impressions and clicks for queries containing "penpot", top queries. Logged in the same file.

### FR-8: Automated check (website build)
- **FR-8.1** `scripts/checkSeo.mjs`, run by `npm run build` after `checkContent.mjs`, reads `out/` and fails the build if any indexable HTML page: is missing from `sitemap.xml` (or the sitemap lists a page that does not exist or is `noindex`); has a canonical, `og:url` and sitemap `<loc>` that differ; lacks `og:image`, `og:type`, `og:site_name` or its own `twitter:title`; has a title outside 30–60 or a description outside FR-1.3; shares a title or description with another page; has other than one `<h1>`; has a `keywords` meta; has JSON-LD that does not parse.
- **FR-8.2** It also fails when: `out/llms.txt` is missing, links a URL not in the sitemap, or misses a top-level page; the home `FAQPage` questions and answers differ from the visible FAQ text; the home hero, `llms.txt` and JSON-LD `description` do not contain the one-liner verbatim.
- **FR-8.3** A `node --test` test feeds the script a fixture with each fault above and checks that it fails, plus a clean fixture that passes.

## 6. Non-functional requirements

- **NFR-1** Core Web Vitals at the 75th percentile on mobile, from PageSpeed Insights on the live URLs: LCP < 2.5 s, INP < 200 ms, CLS < 0.1. No regression from the new FAQ or compare page.
- **NFR-2** No cloaking: crawlers and people get the same HTML. No hidden text.
- **NFR-3** Every claim on the new content is supportable (copywriting skill rules). No invented numbers, users or reviews.
- **NFR-4** The site stays a static export; no server code.
- **NFR-5** Optional, low priority: gallery and photo JPEGs exported as WebP at displayed size (F-12).

## 7. Constraints and risks

- **R-1** Indexing takes days to weeks after FR-2.4, and AI answers lag search by more. Expect FR-7 to show change over one to three months, not days.
- **R-2** Penpot's MCP server is backed by Penpot itself and will keep ranking above any third-party page for generic queries. The realistic aim is to be cited alongside it for "plugin", "OpenRouter", "design system" and "inside Penpot" questions, and to own the brand query.
- **R-3** The comparison article names other products. Claims about it can go stale when Penpot ships changes. Mitigation: cite and date each claim, recheck on every Penpot release (FR-7 cadence).
- **R-4** The Lean model's titles and descriptions are transcribed by hand into `lib/seo.js`. The FR-8 script is the bridge that checks the built site; the model checks the plan.
- **R-5** Hub listing acceptance and timing depend on Penpot.
- **R-6** `llms.txt` is a proposal; few assistants confirm they read it. Low cost, kept.

## 8. Decisions (proposed, to confirm)

| ID | Question | Proposal |
|---|---|---|
| D-1 | Order of work | Part 0 (no code): FR-2.4, FR-2.7, FR-6.1, FR-6.2 today. Part 1: FR-1, FR-2.1, FR-2.2, FR-8. Part 2: FR-3, FR-4.1–4.3, FR-4.5, FR-5. Part 3: FR-4.4 comparison article (all competitors). Part 4: FR-6.3, FR-6.4. FR-7 starts after Part 0 |
| D-2 | Home URL form | No trailing slash (`https://aipenpotwizard.app`), as Next.js already emits it; sitemap and JSON-LD follow |
| D-3 | The one-liner | "AI Wizard for Penpot is a free, open source Penpot plugin: you chat with AI agents that draw editable screens and design systems on your canvas, using your own OpenAI or OpenRouter key." |
| D-4 | Comparison: own page or a home section? | **Confirmed 2026-12-21, widened:** own article at `/compare` covering all the competitors found, plus the FAQ entry on MCP. Linked from the footer, the FAQ and `llms.txt` |
| D-5 | robots.txt and training crawlers | Keep allow-all, including GPTBot and ClaudeBot (open source, more exposure is the aim) |
| D-6 | FAQ placement | Home page, before "Get started" |
| D-7 | Who does Part 0 and FR-6 | The product owner (accounts, DNS, Penpot hub form, community posts). Claude prepares the texts |
| D-8 | Rename the GitHub repo or domain? | No. Renames cost more than they bring; consistency of the name in text is enough |
| D-9 | Positioning against the Penpot MCP server | **Confirmed by the product owner 2026-12-21.** Lead with "No MCP required": it runs inside Penpot, the tool people already use, with no MCP server, no desktop AI app and nothing to install beyond the plugin. Many users find the MCP setup hard. Use this line in the home hero next to the one-liner (FR-4.1), as the first answer of the FAQ's MCP question (FR-5.1), at the top of the compare page (FR-4.4) and in `llms.txt` (FR-4.2). It is already in the Penpot hub description |

## 9. Acceptance criteria

- **AC-1** `npm run build` in the website repo passes with FR-8 checks on; the FR-8.3 test fails on each faulty fixture and passes on the clean one.
- **AC-2** On the deployed site, the `curl` loop of the seo skill shows for every page a unique title and description in range, canonical = `og:url` = sitemap `<loc>`, `og:image` present, own `twitter:title`.
- **AC-3** `curl -I https://www.aipenpotwizard.app/` returns 308.
- **AC-4** `curl -s https://aipenpotwizard.app/llms.txt` returns 200 and the one-liner.
- **AC-5** Rich Results Test shows `SoftwareApplication`, `FAQPage` (detected; Google does not show FAQ rich results for this kind of site) and `BreadcrumbList` with no errors.
- **AC-6** Search Console and Bing show the sitemap processed, and the home page indexed. Within 30 days of Part 0: a search for "AI Wizard for Penpot" returns the site.
- **AC-7** The plugin is listed on the Penpot hub (or the submission is recorded with its date if review is pending).
- **AC-8** The one-liner is identical on every FR-4.6 surface (`grep` on the built site, README, manifest; GitHub "About" checked by `gh repo view`).
- **AC-9** The FR-7.3 log has the first monthly panel run. Target after 90 days: the site is cited for "What is AI Wizard for Penpot?" in at least 3 of 5 assistants, and mentioned for "Penpot plugin that uses OpenRouter" in at least 2.
- **AC-10** PageSpeed Insights mobile meets NFR-1 on home and install.
- **AC-11** `npm run test:formal:srs22` passes in this repo.

## 10. Formal verification

Model: [`specs/lean/srs22/`](../../../specs/lean/srs22/) (Lean 4, toolchain `leanprover/lean4:v4.37.1`, no Mathlib). It is a finite model of the plan, in three files:

- `Srs22/Site.lean`: `Route` (8 values; `rule` stands for every published rule page, which share one metadata and sitemap template), `Url` with its `Slash` form, the planned `PageMeta` per route with the real title and description strings of FR-1.3, the planned sitemap, `llms.txt` links, nav links, `Crawler` (11 values) and the robots rule.
- `Srs22/Facts.lean`: `Surface` (8 places that describe the product), the one-liner per surface, the FAQ `Question` list (9), the visible FAQ and its JSON-LD, JSON-LD node types per page and what each page shows, and the authors.
- `Srs22/Before.lean`: the live site as measured in §2, to show the properties fail on it.

Every theorem is over finite types or concrete strings and is proved by `decide`, `rfl` or case analysis, so it checks every case, not a sample.

### 10.1 Requirements covered

| Requirement | Theorem | What it states |
|---|---|---|
| FR-2.1 | `sitemap_complete` | Every indexable page is in the sitemap |
| FR-2.1, FR-2.5 | `sitemap_sound` | The sitemap lists only indexable, non-`noindex` pages |
| FR-1.2 | `canonical_agrees` | Canonical = `og:url` = sitemap entry, per page |
| FR-1.2, D-2 | `one_url_form` | One URL form in the sitemap |
| FR-1.1 | `social_complete` | Every indexable page has complete Open Graph and its own social title |
| FR-1.3 | `title_length`, `description_length` | The planned strings are 30–60 and 120–160 characters (rule pages 70–160) |
| FR-1.3 | `titles_unique`, `descriptions_unique` | No two indexable pages share a title or description |
| FR-1.5 | `one_h1` | One `<h1>` per page |
| FR-1.4 | `no_keywords_meta` | No `keywords` meta |
| FR-2.5 | `not_found_hidden` | 404 is `noindex` with no canonical |
| FR-2.6 | `reachable` | Every indexable page is one click from the nav (rule pages via guardrails) |
| FR-4.2 | `llms_covers`, `llms_sound` | `llms.txt` links every top-level page and only sitemap pages |
| FR-2.3, D-5 | `search_crawlers_allowed` | No search or user-fetch crawler is blocked from an indexable page |
| FR-4.4, FR-2.6 | `compare_wired` | The compare page is in the sitemap, the nav and `llms.txt` |
| FR-4.6, D-3 | `one_liner_everywhere`, `one_liner_names_product` | Every surface but the meta description carries the one-liner verbatim; it opens with the product name |
| FR-3.3 | `faq_jsonld_matches` | FAQ JSON-LD = visible FAQ, same order |
| FR-5.1 | `faq_complete`, `faq_nodup`, `faq_has_positioning` | All 9 questions visible, none twice, the MCP question included |
| FR-3.6 | `jsonld_only_visible` | Each page marks up only what it shows |
| FR-3.1, FR-3.3 | `home_has_product_and_faq` | Home has `SoftwareApplication` and `FAQPage` |
| FR-3.2 | `authors_match` | JSON-LD authors = the authors page |
| FR-3.2, FR-3.6 | `home_authors_visible` | Home nests the two `Person` authors and shows them (FAQ "Who makes it?"); added in Part 2 |
| §2 (non-vacuity) | `Before.feedback_missing`, `Before.home_url_forms_disagree`, `Before.social_incomplete`, `Before.no_llms`, `Before.lines_disagree`, `Before.fails_sitemap_complete` | Today's site breaks FR-2.1, FR-1.2, FR-1.1, FR-4.2 and FR-4.6 |

### 10.2 Not covered (not formalized)

- That the built site matches the model: checked by the FR-8 script on `out/` (AC-1, AC-2). Titles and descriptions are transcribed from the model into `lib/seo.js` by hand (R-4).
- FR-2.2 (`lastModified` from git), FR-2.4 and FR-2.7 (Search Console, Bing, IndexNow, Vercel domain settings): vendor configuration; checked by AC-3 and AC-6.
- FR-3.1 field contents, FR-3.7: checked by the Rich Results Test and the Schema.org validator (AC-5).
- FR-4.1, FR-4.3, FR-4.4 wording, FR-4.5, FR-5.2 answer accuracy, NFR-2, NFR-3: editorial; checked by review against the named sources.
- FR-6 (hub listing, GitHub, posts): actions by people; checked by AC-7, AC-8 and the §11 checklist.
- FR-7 and AC-9 (assistant answers): measured, not modelled; results vary between runs.
- NFR-1, NFR-5 (performance): measured with PageSpeed Insights (AC-10).

### 10.3 Checks (run from the repo root, 2026-12-21)

```
npm run test:formal:srs22      # = cd specs/lean/srs22 && lake build
```

Result: `Build completed successfully (11 jobs)`. Bounds: none needed; all types are finite (8 routes, 11 crawlers, 8 surfaces, 9 questions, 5 node types) and the strings are concrete, so each theorem is decided over every case. This proves properties of the plan as written in the model, not of the website.

Mutation check (to show the theorems can fail), each reverted afterwards, build passing again:
1. `/feedback` removed from the planned sitemap → `sitemap_complete`, `canonical_agrees`, `llms_sound` fail.
2. Authors title lengthened to 65 characters → `title_length` fails.
3. Install page `ogComplete := false` (the shallow-merge bug) → `social_complete` fails.
4. `FAQPage` added to the authors page → `jsonld_only_visible` fails.
5. Compare page removed from the nav → `reachable` and `compare_wired` fail.

## 11. Implementation notes

- Implementation follows the four-role pattern of `CLAUDE.md`, on a feature branch of `penpot-ai-wizard` (and of this repo for FR-6.3), one part at a time per D-1.
- Use the `seo`, `ai-search`, `copywriting` and `site-structure` skills of the website repo. Check Next.js metadata and sitemap APIs in `node_modules/next/dist/docs/` before changing them (`AGENTS.md`).
- Off-site checklist (FR-6.5), filled in as done:

  | Item | URL | Date |
  |---|---|---|
  | Google Search Console verified, sitemap submitted | | |
  | Bing Webmaster Tools verified, sitemap submitted, IndexNow on | | |
  | `www` → 308 in Vercel | https://www.aipenpotwizard.app/ (added to the project as a 308 redirect; checked with `curl -I`) | 2026-12-28 |
  | Penpot plugin hub submission | https://penpot.app/penpothub/plugins/ai-wizard-for-penpot | submitted 2026-12-21, seen live 2026-12-28 |
  | GitHub "About" = one-liner | | |
  | Penpot community forum post | | |
  | AlternativeTo listing | | |
  | Product Hunt | | |

- Rich Results Test and validator runs (FR-3.7): record date and result here.

### 11.1 Part 1 (built 2026-12-21, merged to the website's `develop` 2026-12-22)

Branch `feat/srs-22-seo` of `penpot-ai-wizard` (from `origin/develop` at `02307ae`), in the worktree `penpot-ai-wizard-srs22`. Four-role pattern: Fable plan, Sonnet coder, Opus reviewer (PASS, no blockers; one fix round with five of its findings).

| Requirement | Where |
|---|---|
| FR-1.1 | `lib/seo.js` `pageMeta` (moved from `lib/guardrails/site.js`): `title.absolute`, description, canonical, complete Open Graph and X tags; used by home, install, authors, feedback, guardrails and rule pages |
| FR-1.2, D-2 | Home URL `https://aipenpotwizard.app` (no slash) in canonical, `og:url`, sitemap and the three JSON-LD `url` fields. The layout sets no canonical, so the 404 page has none |
| FR-1.3 | Strings as in the §5 table and `Site.lean`. Rule pages: `ruleMeta` in `lib/seo.js` (see 11.2) |
| FR-1.4 | `keywords` removed from `app/layout.jsx` |
| FR-2.1 | `app/sitemap.js`: 5 pages incl. `/feedback` + 35 rule pages |
| FR-2.2 | `lib/lastModified.mjs`: last git commit date per page source; falls back to build date when git is missing or the clone is shallow |
| FR-8.1, FR-8.3 | `scripts/checkSeo.mjs` (in `npm run build` after `checkContent.mjs`; also `npm run check:seo`), `scripts/__tests__/seo.test.mjs`. Beyond FR-8.1 it also checks JSON-LD urls, unique valid `<lastmod>`, one `<title>`, all og/twitter fields, and that twitter tags equal the page's own title and description |
| FR-8.2 | Built in Part 2, see 11.3 |

Checks run 2026-12-21 in the worktree: `npm run build` → "SEO check passed: 40 pages, 40 sitemap entries" (and the content check passed); `npm test` → 69 tests, 69 pass, 0 fail, 0 skipped. In this repo: `npm run test:formal:srs22` → "Build completed successfully (11 jobs)".

### 11.2 Decided during Part 1 (to confirm with the product owner)

- **Rule pages.** 19 of 35 published rules broke FR-1.3 (18 summaries under 70 characters, 2 titles over 60). `ruleMeta` drops " — AI Wizard for Penpot" from a title that would pass 60 characters (j-figure-ground, j-similarity). Descriptions (changed in Part 2 at the product owner's request): the 19 rules whose plugin summary is short have an optional `description` (120–160 characters, written from the rule's own prose) in the website prose file `content/guardrails/rules/<slug>.mjs`; `ruleMeta(rule, content)` uses it, else the `rules.json` summary. There is no generic suffix: a summary under 70 with no description fails the SEO check. The plugin's `rules.json` summaries stay short on purpose, because the plugin shows them. The Lean model checks one representative rule; the unit test runs over every published rule.
- **lastmod in production.** Vercel clones shallowly and CLI deploys have no `.git`, so every page will likely get the build date. Real dates need a full clone or prebuilt deploys.
- **404 page** had two `<title>` tags (Next's own and the home default). Fixed in Part 2 with `app/not-found.jsx`.
- `node --test` warns `MODULE_TYPELESS_PACKAGE_JSON` for `lib/seo.js`; harmless.

### 11.3 Part 2 (built 2026-12-21, merged to the website's `develop` 2026-12-22)

Same branch and worktree as Part 1. Four-role pattern: Fable plan, Sonnet coder, Opus reviewer (PASS, no blockers; one fix round with its one should-fix and six nits). The scope also covers the rule-page `description` field the product owner added during Part 2 (11.2).

| Requirement | Where |
|---|---|
| FR-3.1 | `lib/jsonLd.js` `homeJsonLd`: `SoftwareApplication` with `description` = `ONE_LINER`, `DesignApplication`, "Web (Penpot plugin)", price 0, `isAccessibleForFree`, MIT `license` URL, `dateModified`, `image` (OG card), `screenshot` (one gallery image), `sameAs` GitHub and Reddit, `downloadUrl`, `featureList` of 9 plain sentences, one per visible feature card. No `softwareVersion` (see below). The old `WebPage` node is removed |
| FR-3.2 | `lib/authors.js` is the single source for the authors page and the two `Person` nodes (name, `jobTitle`, `url` → `/authors`, `sameAs` LinkedIn). Nested as `author` on home; full nodes on `/authors`. No organisation |
| FR-3.3, FR-5 | `lib/faq.js`: the 9 FR-5.1 questions in `Facts.lean` order. It feeds both the visible `<details>`/`<summary>` FAQ on home (`#faq`, before "Get started", D-6) and the `FAQPage`. Answers are checked against the FR-5.2 sources (plugin `LICENSE`, `README.md`, `public/manifest.json`, `src/stores/settingsStore.js`, SRS-4, SRS-10, SRS-12, `research/srs-22-competitors.md`, the site's install and authors pages) |
| FR-3.4 | `WebSite` with `name` and `url` |
| FR-3.5 | Rule pages: visible breadcrumb Home › Guardrails › Rules › topic › rule (last item `aria-current="page"`), and a `BreadcrumbList` built from the same `ruleBreadcrumb()`. The compare page follows in Part 3 |
| FR-3.6 | Home: `SoftwareApplication`, `WebSite`, `FAQPage` (the Person names are visible in the "Who makes it?" answer). Authors: `Person`. Rule pages: `BreadcrumbList`. Other pages: none. `components/JsonLd.jsx` escapes `<` |
| FR-4.1, D-3, D-9 | Home hero: `ONE_LINER` (from `lib/seo.js`) replaces the old lead, followed by "**No MCP required.** The chat runs inside Penpot, so there is no MCP server or desktop AI app to set up. The plugin is the only thing you install." The `<h1>` is unchanged |
| FR-4.2 | `/llms.txt`, generated at build time by `app/llms.txt/route.js` from `lib/llms.js` (`force-static`, so it is emitted as `out/llms.txt`). It contains the one-liner, a key-facts paragraph that leads with "No MCP required", and links to home, install, guardrails, authors, feedback and GitHub. `/compare` is added in Part 3, when it is in the sitemap |
| FR-4.3 | `PLUGIN_RELEASE_DATE` in `lib/seo.js` (2026-12-21) feeds "Last updated" on home (under the FAQ) and install (under the intro), plus `dateModified` |
| FR-4.5 | Home: "How it works" → "How AI Wizard for Penpot works"; gallery, under-the-hood and get-started leads name the product. Install: `<h1>` "How to install AI Wizard for Penpot"; intro and self-host paragraph name the product |
| FR-8.2 | `scripts/checkSeo.mjs` fails when: `llms.txt` is missing, links an on-site URL not in the sitemap, misses a top-level sitemap page, or lacks the one-liner; the home hero or `SoftwareApplication` description lacks the one-liner; `FAQPage` questions or answers differ in count, order or text from the visible FAQ. It also checks: the `WebSite` name; Person names visible; `BreadcrumbList` = visible breadcrumb (name, position, URL); "Last updated" on home and install = `dateModified`; one `<title>` on every HTML file, including 404; 404 `noindex`, no canonical, one `<h1>` |
| FR-8.3 | `scripts/__tests__/seo.test.mjs`: one fixture fault per new check, helper tests, and unit tests of `lib/faq.js`, `lib/jsonLd.js` and `lib/llms.js`. One test reads `Facts.lean` and checks that `ONE_LINER` and the question ids match the model |
| §11.2 (404) | `app/not-found.jsx`: one `<title>` "Page not found — AI Wizard for Penpot", `noindex` (from Next), no canonical, one `<h1>` |
| 11.2 (rule descriptions) | `lib/guardrails/model.mjs` accepts an optional `description` of 70–160 characters (counted by code point). `ruleMeta(rule, content)` is in `lib/seo.js`; `RULE_DESCRIPTION_SUFFIX` is removed. Tests are in `model.test.mjs` and `seo.test.mjs` |

Model change: `Facts.lean` `nodesOn .home` adds `.person`, `visibleOn .home` adds `.authorBio`, and there is a new theorem `home_authors_visible` (§10.1).

Checks run 2026-12-21 after the fix round:
- `npm run build` in the worktree: "Content check passed: 40 pages, 9 permissions, table matches the plugin manifest; 35 of 35 rule pages published; …" and "SEO check passed: 40 pages, 40 sitemap entries".
- `npm test`: 91 tests, 91 pass, 0 fail, 0 skipped.
- In this repo, `npm run test:formal:srs22`: "Build completed successfully (11 jobs)".
- `grep -c` of the one-liner: `out/index.html:1`, `out/llms.txt:1`. `out/404.html` has one `<title>`.

Reviewer mutation check on a copy of `out/`, each change reverted afterwards. Each of these is caught:
- an FAQ answer changed only in the JSON-LD;
- the same answer changed only in the visible text;
- one word of the one-liner changed in the hero;
- a breadcrumb name changed on a rule page;
- a canonical added to the 404 page;
- the one-liner changed in `llms.txt`.

Deviations from the FRs, for the product owner to confirm:
- **`softwareVersion` is omitted** (FR-3.1). The plugin has no tagged release; `package.json` says 0.0.0. `PLUGIN_RELEASE_DATE` is set by hand to the date of the plugin's last develop → main merge until releases exist.
- **`llms.txt` is generated** from a route, not hand-written in `public/` (FR-4.2). The URL is the same, and the one-liner keeps one source.
- **The breadcrumb has 5 levels** (FR-3.5 says Home › Guardrails › rule). It keeps the SRS-20 Rules and topic crumbs, and the `BreadcrumbList` mirrors them, including two `/guardrails#…` URLs.
- **The old hero lead is replaced** by the one-liner. Its detail (library colours, typographies, components, tokens) stays in the first feature card.
- **The FAQ is collapsed** by default (`<details>`). The answers are in the HTML.
- **The install page linked a README anchor that does not exist** (`#getting-started`). It now points to `#run-it-locally`.
- **Facts not confirmed in the repo, so the answers leave them out:**
  - the minimum Penpot version. The answer says the plugin is built on Plugin API 1.7 and that no minimum version for self-hosted Penpot has been tested;
  - what installing Penpot's MCP server takes. The MCP answer names only the external clients (Claude, Cursor, VS Code), from the research file;
  - why `user:read` is needed. The answer repeats the install page's "(your name)".
- **Still open:** FR-3.7 (Rich Results Test, Schema.org validator) runs on the deployed site. AC-4 and AC-5 also need the deploy.


### 11.4 Part 3 (built and released 2026-12-28)

Branch `feat/srs-22-compare` of `penpot-ai-wizard`, from `origin/develop` at `c438f3b`. Four-role pattern: Opus orchestrator, Fable plan, Sonnet coder, Opus reviewer (PASS after one fix round, no blockers).

| Requirement | Where |
|---|---|
| FR-4.4, D-4, D-9 | `app/compare/page.jsx`: five tools, an HTML table, a section per tool with its sources, "Which one should I use?", two questions, "Last checked: 2026-12-28" |
| FR-3.5, FR-3.6 | `components/Breadcrumb.jsx` (shared with the rule pages) and a matching `BreadcrumbList`; no other JSON-LD |
| FR-2.1, FR-2.6, FR-4.2 | Sitemap entry, footer link, `llms.txt` link, and a link in the home FAQ's MCP answer |
| FR-3.1 | Penpot hub listing added to the home page's `sameAs` |
| FR-8 | `checkSeo.mjs` also requires the top-level pages, a header or footer link to each, and the `/compare` breadcrumb, table, date, one-liner and "No MCP required"; a failing fixture for each |

The claims about other tools were read again on their own pages on 2026-12-28. Changes from the draft: AVA can read and change libraries; penpot-mcp and Design MD Skills state no price; the claim that a plugin and the MCP server work on the same files was dropped, because no source states it.

Deviation: 72F Design System Generator (named in FR-4.4) is left out. Its hub page is empty and its repository returns 404.

Checks run 2026-12-28: `npm run build` → "SEO check passed: 41 pages, 41 sitemap entries"; `npm test` → 99 tests, 99 pass, 0 skipped. The formal model already covered `/compare` and did not change.

### 11.5 Part 4 (2026-12-28, merged to `main`)

- FR-6.2 and FR-6.3: the README's first paragraph and the manifest `description` are the one-liner. Branch `feat/srs-22-part-4` of this repo. The manifest change is live.
- FR-6.4 and the accounts of FR-2.4: texts and steps in `.gluecharm/docs/research/srs-22-launch-kit.md`.
- Checks: `npm run check:readme`, ESLint and `npm run test:formal:srs22` ("Build completed successfully (11 jobs)") pass. In `vitest`, 4 tests of the script sandbox and its hardening fail on Node 23.7, with and without this change. The full `test:all` was not run.

### 11.6 Live checks (2026-12-28)

| Criterion | Result |
|---|---|
| AC-2 | Pass: 41 pages in the sitemap, each with a unique title and description in range, canonical = `og:url` = `<loc>`, `og:image`, its own `twitter:title`, one `<h1>`, no `keywords` |
| AC-3 | Pass: 308 |
| AC-4 | Pass: 200, with the one-liner and `/compare` |
| AC-5 | Partly: the Schema.org validator gives 0 errors and 0 warnings on home, `/compare`, `/authors` and one rule page. Google's Rich Results Test was not run |
| AC-7 | Pass: listed on the Penpot hub |
| AC-8 | Open: GitHub "About" still has the old text |
| AC-10 | Not measured with PageSpeed Insights (daily quota used up). Local Lighthouse, mobile: performance 99 (home), 100 (install), 100 (compare); LCP 1.1 to 1.3 s, CLS 0 |
| AC-6, AC-9 | Open: they need Search Console, Bing and time |

Crawler access: Googlebot, bingbot, OAI-SearchBot, GPTBot, ClaudeBot, Claude-SearchBot and PerplexityBot user agents all get 200 on `/compare`.

Follow-up, on branch `chore/srs-22-follow-up` of the website (not released yet): descriptive names for the 11 source links on `/compare` (Lighthouse SEO was 92 because of them), and the IndexNow key file in `public/` (FR-2.4). After the release, submit the sitemap URLs to IndexNow once.

## Sources (read 2026-12-21)

- Penpot MCP server: https://help.penpot.app/mcp/ and https://penpot.app/ai/mcp-server
- Penpot plugin hub: https://penpot.app/penpothub/plugins
- Penpot 2.20 news: https://alternativeto.net/news/2026/12/penpot-2-20-arrives-with-ai-workflows-webgl-performance-boost-and-smarter-design-tokens/
- Penpot MCP with OpenRouter: https://penpot.app/blog/set-up-penpot-mcp-with-openrouter-and-opencode-in-6-steps/
- Smashing Magazine on Penpot MCP: https://smashingmagazine.com/2026/01/penpot-experimenting-mcp-servers-ai-powered-design-workflows/
- Community plugins seen in results: https://penpot.app/penpothub/plugins/penpot-ai-visual-assistant, https://penpot.app/penpothub/plugins/72f-design-system-generator, https://github.com/montevive/penpot-mcp
- llms.txt proposal: https://llmstxt.org
