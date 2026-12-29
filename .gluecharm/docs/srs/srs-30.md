# SRS-30: Pending SEO and AI-visibility tasks

**Document ID:** SRS-30
**Title:** Finish what SRS-22 left open: get aipenpotwizard.app indexed, publish the community posts, run the remaining checks, and measure for three months whether search engines and AI assistants find the plugin
**Version:** 0.1
**Status:** For review. Formal model written and checked (§10). Decisions D-1 to D-5 are proposals (§8). Tasks tracked in §11
**Last updated:** 2026-12-29
**Repositories:** website `penpot-ai-wizard` (visibility log, small content changes), plugin `penpot-wizard` (this SRS, the formal model)
**Depends on:** SRS-22 (the site changes, all live since 2026-12-29)
**Replaces:** the open parts of SRS-22: FR-2.4, FR-3.7, FR-6.4, FR-6.5, FR-7, NFR-1, NFR-5, and AC-5, AC-6, AC-9 and AC-10. SRS-22 keeps the history and the design of the site.

## 1. Purpose

The website work of SRS-22 is live. What is left is mostly not code: tasks in Google, Bing and community sites that need the product owner's accounts, checks on the live site, and measurement over time. This SRS lists all of it in one place, with an owner, an order and a condition for each task to be done.

## 2. Current state (2026-12-29)

| Item | State |
|---|---|
| Website release | Live: 41 pages, all in the sitemap, no problems in the live check |
| `www` redirect, Penpot hub listing, GitHub "About", README, manifest | Done |
| Google Search Console | TXT record added in Vercel DNS and visible in public DNS. **Verify** not confirmed yet |
| Bing Webmaster Tools | Not started |
| IndexNow | 41 URLs sent once, answer 202 (received, key check pending) |
| Community posts | Texts ready in [`srs-22-launch-kit.md`](../research/srs-22-launch-kit.md), none published |
| Structured data | Schema.org validator: 0 errors on 4 pages. Google's Rich Results Test not run |
| Speed | Local Lighthouse, mobile: performance 99 to 100 on home, install and compare. PageSpeed Insights: all three pages meet NFR-1 (§11.1) |
| Visibility runs | None. The only baseline is the four web searches of 2026-12-21 (SRS-22 §2.3), which did not find the product |
| "Last updated" on the site | Shows 2026-12-21. The plugin's `main` was last released on 2026-12-28 |

## 3. Scope

**In scope:** the tasks in §5, their order, and three months of measurement.

**Out of scope:** new pages or articles, paid ads, link buying, and changes to the plugin's behaviour. If the measurement shows questions the site does not answer, they go in a new SRS (FR-6.2).

## 4. Definitions

- **Owner.** Who does the task. **PO** is the product owner. **Claude** is a Claude Code session, started by the product owner.
- **Visibility run.** Asking the seven questions of SRS-22 FR-7.2 in the five assistants listed there, and logging the answers.
- **Baseline run.** The first visibility run, made before the first community post.
- **Current claims.** The claims about other tools on `/compare` were checked against their sources after the latest Penpot release.

## 5. Functional requirements

### FR-1: Indexing

- **FR-1.1 (PO)** Verify `aipenpotwizard.app` in Google Search Console as a Domain property. The TXT record stays in DNS afterwards.
- **FR-1.2 (PO)** After FR-1.1, import the site into Bing Webmaster Tools from Search Console, and check that the sitemap is listed there.
- **FR-1.3 (PO)** After FR-1.1, submit `https://aipenpotwizard.app/sitemap.xml` in Search Console. Then request indexing for the home page, `/install` and `/compare`.
- **FR-1.4 (PO, Claude helps)** One week after FR-1.3, read the Search Console page report. Note how many of the 41 pages are indexed and the reason given for the others.
- **FR-1.5 (Claude)** If the home page is not indexed one month after FR-1.3, write a diagnosis in the visibility log: the reason Google gives, what was checked, and what to change.

### FR-2: Community posts

- **FR-2.1 (PO)** Publish one post each on the Penpot community forum, AlternativeTo and Product Hunt, with the texts of the launch kit. Record the URL and date in §11.
- **FR-2.2** A post goes out only while the claims on `/compare` are current (FR-5.2), because the posts lead people to that page.
- **FR-2.3** One post per community. Answering comments is fine; posting again is not.
- **FR-2.4 (Claude)** When the AlternativeTo and Product Hunt pages exist, add their URLs to `sameAs` in the home page's structured data.

### FR-3: Visibility measurement

- **FR-3.1 (PO, Claude prepares)** Make the baseline run before the first post, so that its effect can be seen.
- **FR-3.2 (PO, Claude prepares)** Make a visibility run in each of the three months after the baseline.
- **FR-3.3 (Claude)** Create `docs/seo/ai-visibility-log.md` in the website repo, with the columns of SRS-22 FR-7.3: date, assistant, question, cited, mentioned, correct, competitors named.
- **FR-3.4 (PO or Claude, D-2)** With each run, log the Search Console and Bing numbers: indexed pages, and impressions and clicks for queries that contain "penpot".
- **FR-3.5** An assistant that could not be tested is logged as not tested, never as "not cited".

### FR-4: Remaining checks on the live site

- **FR-4.1 (PO, or Claude with the PO's sign-in)** Run Google's Rich Results Test on the home page, `/compare` and one rule page. Record the types found and any error.
- **FR-4.2 (Claude)** Run PageSpeed Insights, mobile, on the home page, `/install` and `/compare`, against the targets of NFR-1.

### FR-5: Keeping the site current

- **FR-5.1 (Claude)** After each website release that changes a page, send the changed URLs to IndexNow, once the release is live.
- **FR-5.2 (Claude)** After each Penpot release, check the claims on `/compare` again against their sources, correct them and update "Last checked".
- **FR-5.3 (Claude)** With each plugin release, set `PLUGIN_RELEASE_DATE` in the website's `lib/seo.js` to the release date. The first change is due now: 2026-12-28.
- **FR-5.4 (PO decides, D-3)** Find the oldest Penpot version that the plugin works on, and state it in the FAQ and on the install page. Until it is tested, the site keeps saying that no minimum has been tested.
- **FR-5.5 (optional, low priority)** Serve the gallery and photo images as WebP at the size shown (SRS-22 NFR-5).

### FR-6: Closing

- **FR-6.1** This SRS closes when FR-1.1 to FR-1.3, FR-2.1, FR-4.1 and FR-4.2 are done, the claims on `/compare` are current, the latest live version was sent to IndexNow, the home page is indexed or has a diagnosis (FR-1.5), and the baseline and three monthly runs are logged.
- **FR-6.2** On closing, write a short summary in the log: what changed since the baseline, which questions still get no mention of the plugin, and whether a follow-up SRS is worth it.

## 6. Non-functional requirements

- **NFR-1** On mobile: LCP under 2.5 s, INP under 200 ms, CLS under 0.1. PageSpeed Insights shows field data only when a page has enough visitors. Until then the lab values count, with Total Blocking Time under 200 ms in place of INP.
- **NFR-2** Every claim in a post or on the site can be backed by a source. No invented numbers, users or reviews.
- **NFR-3** No account password, API key or sign-in token goes into either repository. The IndexNow key and the Google TXT record are public by design.

## 7. Constraints and risks

- **R-1** Google decides if and when it indexes a page. Requesting indexing does not guarantee it. FR-1.5 covers the case where it does not happen.
- **R-2** Answers from AI assistants change between runs and between accounts. Judge the trend over the runs, not one answer.
- **R-3** Penpot can release at any time and make `/compare` out of date. FR-2.2 and FR-5.2 cover this.
- **R-4** Forum, AlternativeTo and Product Hunt moderators can reject a post. A rejection is recorded in §11, and the product owner decides whether to change the text or drop that community. Dropping one changes FR-2.1.
- **R-5** With a new site and few visitors, three months may show little change. That is a valid result, and FR-6.2 records it.

## 8. Decisions (proposed, to confirm)

| ID | Question | Proposal |
|---|---|---|
| D-1 | Baseline run before or after the posts? | Before. It costs one session, and without it the effect of the posts cannot be seen |
| D-2 | Read Search Console by hand or through its API? | By hand for the first run. Set up the API only if the monthly reading becomes a burden: it needs a Google Cloud project |
| D-3 | Test for the oldest Penpot version (FR-5.4)? | Yes, but it does not block closing. It needs a self-hosted Penpot in more than one version |
| D-4 | Order of the posts | Penpot forum first, because its readers already use Penpot. Then AlternativeTo. Product Hunt last, after fixing what the forum reports |
| D-5 | How long to measure | Baseline plus three monthly runs, as in SRS-22 AC-9 (90 days) |

## 9. Acceptance criteria

- **AC-1** Search Console shows the domain verified, the sitemap read with 41 pages, and indexing requested for the three pages. Bing shows the site and the sitemap.
- **AC-2** A Google search for "AI Wizard for Penpot" returns the site within 30 days of FR-1.3, or the log has the diagnosis of FR-1.5.
- **AC-3** §11 has the URL and date of the three posts, or a rejection with the product owner's decision.
- **AC-4** The log has a baseline dated before the first post, and three monthly runs after it.
- **AC-5** The Rich Results Test shows no errors on the three pages. `FAQPage` only has to be detected, because Google does not show FAQ results for this kind of site.
- **AC-6** PageSpeed Insights, mobile, meets NFR-1 on the three pages.
- **AC-7** "Last updated" on the site matches the plugin's latest release, and "Last checked" on `/compare` is not older than the latest Penpot release.
- **AC-8** Target, not a condition for closing: after three months the site is cited for "What is AI Wizard for Penpot?" in at least 3 of 5 assistants, and mentioned for "Penpot plugin that uses OpenRouter" in at least 2 (SRS-22 AC-9).
- **AC-9** `npm run test:formal:srs30` passes in this repo.

## 10. Formal verification

Model: [`specs/quint/srs30_seo_follow_up.qnt`](../../../specs/quint/srs30_seo_follow_up.qnt) (Quint). It is a state machine of the tasks. It checks that the order in §5 cannot be broken and that this SRS cannot be closed too early. Google may index at any time after the sitemap is sent, or never.

### 10.1 Requirements covered

| Requirement | Invariant or test | What it states |
|---|---|---|
| FR-1.1, FR-1.2, FR-1.3 | `inv_verified_first` | The sitemap and the Bing import come after the verification |
| FR-1.3 | `inv_sitemap_first` | Indexing is requested after the sitemap is submitted |
| FR-2.2, FR-5.2 | `inv_post_fresh`, `staleClaimsBlockPostTest`, `recheckThenPostTest` | No post goes out while the `/compare` claims are older than the latest Penpot release |
| FR-2.3 | `inv_post_once` | At most one post per community |
| FR-3.1, D-1 | `inv_baseline_first` | The baseline run comes before the first post |
| FR-5.1 | `inv_indexnow_live` | IndexNow never gets a version that is not live |
| FR-1.5, FR-3.2, FR-6.1 | `inv_close`, `closeNeedsDiagnosisTest`, `closeNeedsRunsTest`, `closeNeedsTasksTest` | Closing needs every required task, an indexed home page or a diagnosis, and four runs |
| FR-6.1 | `closeIndexedTest`, `closeNotIndexedTest` | Closing can be reached, whether or not Google indexes the site |

### 10.2 Not covered (not formalized)

- What Google, Bing, IndexNow and the communities really do: outside services, checked by AC-1 to AC-3.
- FR-1.4, FR-2.4, FR-3.3 to FR-3.5, FR-5.3 to FR-5.5 and FR-6.2: records and content, checked by reading them.
- FR-4.1, FR-4.2, NFR-1, and the answers of AI assistants (AC-8): measured, not modelled. The model only records that the two checks were done.
- NFR-2 and NFR-3: checked by review.
- Real dates. The model counts months and does not check the 30 days of AC-2.

### 10.3 Checks (run from the repo root, 2026-12-29)

```
npm run test:formal:srs30
```

Result: typecheck passes, 7 of 7 tests pass, and the simulation finds no violation of `all_inv`. Bounds: 5,000 random traces of up to 40 steps, at most 5 months and 2 Penpot releases (Quint 0.35.1). This is a bounded random check: evidence, not proof.

To show that the invariants can fail, each of the nine guards (`G_*`) was set to `false` in a scratch copy. All nine gave a violation of `all_inv`. The two reachability values `w_post` and `w_indexnow` are violated as intended, so posts and IndexNow submissions do happen in the simulation.

## 11. Task list

Fill in the date and the link when a task is done.

| # | Task | Requirement | Owner | When | Done |
|---|---|---|---|---|---|
| 1 | Press **Verify** in Search Console | FR-1.1 | PO | Now | |
| 2 | Submit the sitemap, request indexing for 3 pages | FR-1.3 | PO | After 1 | |
| 3 | Import into Bing, check the sitemap | FR-1.2 | PO | After 1 | |
| 4 | Rich Results Test on 3 pages | FR-4.1 | PO, or Claude with the PO's sign-in | Now | Tried 2026-12-29: the test asks for a Google sign-in |
| 5 | PageSpeed Insights on 3 pages | FR-4.2 | Claude | Now | 2026-12-29, all pass, see §11.1 |
| 6 | Set the plugin release date on the site to 2026-12-28 | FR-5.3 | Claude | Now | Built 2026-12-29, website merge request 16, not released |
| 7 | Create the visibility log | FR-3.3 | Claude | Now | Built 2026-12-29, website merge request 16, not merged |
| 8 | Baseline run | FR-3.1 | PO, Claude prepares | Before 9 | |
| 9 | Penpot forum post | FR-2.1 | PO | After 8 | |
| 10 | AlternativeTo listing | FR-2.1 | PO | After 9 | |
| 11 | Product Hunt post | FR-2.1 | PO | After 10 | |
| 12 | Add the listing URLs to `sameAs` | FR-2.4 | Claude | After 10 and 11 | |
| 13 | Read the page report | FR-1.4 | PO, Claude helps | 1 week after 2 | |
| 14 | Home page indexed, or a diagnosis | FR-1.5 | Claude | 1 month after 2 | |
| 15 | Monthly run 1 | FR-3.2, FR-3.4 | PO, Claude prepares | 1 month after 8 | |
| 16 | Monthly run 2 | FR-3.2, FR-3.4 | PO, Claude prepares | 2 months after 8 | |
| 17 | Monthly run 3 | FR-3.2, FR-3.4 | PO, Claude prepares | 3 months after 8 | |
| 18 | Summary, then close this SRS | FR-6.1, FR-6.2 | Claude | After 17 | |

**Each time it happens:** after a website release, send the changed pages to IndexNow (FR-5.1). After a Penpot release, check `/compare` again (FR-5.2). After a plugin release, update the date on the site (FR-5.3).

**Not needed for closing:** oldest Penpot version (FR-5.4), WebP images (FR-5.5).

### 11.1 PageSpeed Insights, mobile, 2026-12-29

| Page | Performance | LCP | Total Blocking Time | CLS | Accessibility, best practices, SEO |
|---|---|---|---|---|---|
| Home | 98 | 1.1 s | 10 ms | 0.09 | 100, 100, 100 |
| `/install` | 100 | 0.9 s | 0 ms | 0.005 | 100, 100, 100 |
| `/compare` | 100 | 0.9 s | 0 ms | 0.011 | 100, 100, 100 |

One lab run per page. There is no field data yet, because the pages have too few visitors. CLS on the home page is close to the 0.1 limit, so check it again after changes to that page.
