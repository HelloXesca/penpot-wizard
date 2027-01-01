# SRS-35: Changelog on the website

**Document ID:** SRS-35
**Title:** A changelog page on aipenpotwizard.app with one post for every finished part
**Version:** 0.1
**Status:** For review. Formal model written and checked (§9). D-6 is decided by the product owner; D-1 to D-5 and D-7 are proposals (§6). Part 6.5 (FR-1 to FR-5) is built and merged into the website's `develop` on 2026-12-31 (§8). Part 6.6 (FR-6) is built on feature branches (§8)
**Last updated:** 2027-01-01
**Repositories:** website `penpot-ai-wizard` (page, posts, checks), plugin `penpot-wizard` (this SRS, the formal model, the progress scripts)
**Depends on:** SRS-22 (site structure, page texts for search engines, `checkSeo`), SRS-30 (release date)

## 1. Purpose

The plugin changes often, and users cannot see what is new. This SRS adds a changelog page to the website and makes a post part of finishing any piece of work. The page is linked from the footer only, as the product owner asked.

## 2. State before this SRS

- The website has no changelog. It is a static Next.js site: every page is built in advance, and content such as the guardrail rules lives in files that a build check reads.
- The plugin has no version numbers and no tagged releases. The website holds the date of its last release in `PLUGIN_RELEASE_DATE` (`lib/seo.js`), today 2026-12-21.
- Finished work reaches `develop` first and users only later, when the product owner releases it to `main`. So a post written when a part is finished describes something users do not have yet.
- The SRS Factory page (`/done`) describes every finished part, but only on the product owner's computer.

## 3. Scope

**In:** the page `/changelog`; its footer link; the format of a post; drafts and release; the build checks; a step in the plan and a check in the progress scripts; posts for the parts that were finished before the page existed.

**Out:** a link in the header, the mobile menu, the home page or any other page text; a notice inside the plugin; an RSS feed; e-mail; comments; a page per post; version numbers for the plugin.

## 4. Requirements

### FR-1: The page

- **FR-1.1** `/changelog` shows all visible posts on one page.
- **FR-1.2** The footer of every page has the link "Changelog", after "Compare AI tools". No other place on the site links to the page. A link to one post (FR-2.4) counts as a link to the page.
- **FR-1.3** Title for search engines: "Changelog: what is new in AI Wizard for Penpot". Description: "What changed in AI Wizard for Penpot: new features, faster answers and repairs, release by release, with what each change does and its known limits."
- **FR-1.4** `sitemap.xml` and `llms.txt` list the page, because the site's own checks require it for every page that search engines may show. Visitors do not see these files (D-3).
- **FR-1.5** While no post is released, the page says: "Nothing here yet. The first posts appear with the next release."

### FR-2: How posts are shown

- **FR-2.1** Posts are grouped by release. The heading is the release date, for example "21 December 2026".
- **FR-2.2** A post shows its title, its group, its text, its known limits if it has any, and at most one picture.
- **FR-2.3** The newest release comes first. Inside a release the groups are in this order: New, Faster, Fixed, Behind the scenes. Posts of one group keep the order of the list of posts.
- **FR-2.4** Every post has its own address, `/changelog#<slug>`, so that it can be shared.

### FR-3: Drafts and released posts

- **FR-3.1** A post without a release date is a draft.
- **FR-3.2** The live site never shows a draft.
- **FR-3.3** A preview build (`CHANGELOG_PREVIEW=1`) shows every post. Drafts come first, under the heading "Not released yet". The build check fails if a preview is built for the live site.
- **FR-3.4** The build fails if a post has a date later than `PLUGIN_RELEASE_DATE`, or a date that does not exist. The page therefore never announces something before users have it.

### FR-4: What a post contains

- **FR-4.1** One file per post, `content/changelog/<slug>.json`, and its slug in the list `content/changelog/index.json`. The slug has small letters, digits and hyphens, and does not change after the release.

| Field | Rule |
|---|---|
| `title` | Required, at most 60 characters. Says what changed, not which SRS |
| `group` | Required: `new`, `faster`, `fixed` or `behind` |
| `text` | Required, one to three paragraphs, at most 600 characters in total |
| `limits` | Optional, at most three sentences |
| `picture` | Optional: a file in `public/img/changelog/` and a description for screen readers |
| `prs` | Optional: numbers of the pull requests, shown as links to GitHub |
| `released` | The release date, or absent for a draft |

- **FR-4.2** `npm run build` checks these rules, and that the list and the files match.
- **FR-4.3** Text is plain English for designers. It holds no SRS or part numbers, no agent or file names, and only results that were measured and recorded in the SRS. A result from a few runs says so ("in 3 of 3 tries").
- **FR-4.4** A picture shows the plugin as users see it: without the yellow "E2E panel" button, and without private designs, names or keys.
- **FR-4.5** The results and pictures of the blind comparison of SRS-34 phase 1 are not used until the product owner has made the comparison.

### FR-5: Release

- **FR-5.1** `npm run changelog:release -- YYYY-MM-DD` gives every draft that date and sets `PLUGIN_RELEASE_DATE` to it. Posts that already have a date do not change. It refuses a date before the last release.
- **FR-5.2** Order of a release: the plugin goes live, the command runs, then the website goes live. The product owner starts each of these. Agents never release.

### FR-6: A post for every finished part

- **FR-6.1** When a part is `merged` or `done`, the orchestrator writes its post as a draft and records it with `update.py PART --post SLUG`. The script refuses a part that is not finished, a post that does not exist, and a post that another part already has.
- **FR-6.2** `update.py` and `status.py` name every finished part without a post, in the same way as for the cards on `/done`.
- **FR-6.3** Parts that users cannot see (tests, trials, documents) also get a post, in one or two sentences, in the group "Behind the scenes" (D-2).
- **FR-6.4** A part that is switched off or left out gets no post, because users do not have it. It gets one when it is switched on.
- **FR-6.5** Every part that was finished before the page existed gets a post, based on its card on `/done`.
- **FR-6.6** If a later part changes or removes something that a draft describes, the draft is corrected before the release.

### Non-functional

- **NFR-1** The page works without JavaScript, like the other pages, and at 320 px wide without scrolling sideways.
- **NFR-2** Headings are in order (`h1` page, `h2` release, `h3` post), dates use the `<time>` element, and links have a visible focus.
- **NFR-3** The page uses the site's existing styles and adds no package.
- **NFR-4** Pictures load only when they come into view and have a set size, so that the text does not move.

## 5. Risks

| Risk | What reduces it |
|---|---|
| A post promises something users do not have | Drafts stay hidden (FR-3.2), and the build stops on a date after the release (FR-3.4) |
| One release adds more than 30 posts, about a third of them "Behind the scenes" | Order of the groups (FR-2.3); short posts; D-2 can be changed |
| A post becomes wrong because a later part changes the feature | FR-6.6, and a read of all drafts in the final retest |
| Private content in a picture | FR-4.4, checked by the reviewer |

## 6. Decisions (proposed, except D-6)

| ID | Decision | Alternative |
|---|---|---|
| D-1 | Posts stay hidden as drafts until the plugin's release | Show them at once with the label "Coming soon" |
| D-2 | Parts that users cannot see also get a post, as "every new part done" says | Only parts that users notice |
| D-3 | `sitemap.xml` and `llms.txt` list the page, so search engines can find it | Hide the page from search engines |
| D-4 | One page with all posts | A page for each post |
| D-5 | The 22 parts already finished also get a post | Start with the next finished part |
| D-6 | **Decided by the product owner on 2026-12-31.** Agents merge the page and drafts into the website's `develop`, never into `main` | Agents prepare a branch, and the product owner merges it |
| D-7 | The heading of a release is its date, because the plugin has no version numbers | Introduce version numbers |

D-6 covers the changelog page and its posts only. Each change goes in through a merge request into `develop`, after `npm run build` and `npm test` pass.

## 7. Acceptance criteria

| ID | Criterion | Requirement | How it is checked |
|---|---|---|---|
| AC-1 | Every page has the footer link; no page has another link to `/changelog` | FR-1.2 | Check on the built site |
| AC-2 | `/changelog` is in the sitemap and `llms.txt`, with the texts of FR-1.3 | FR-1.3, FR-1.4 | `checkSeo` |
| AC-3 | The live build shows every released post and no draft | FR-1.1, FR-3.1, FR-3.2 | Formal model; test on a live build that contains a draft |
| AC-4 | The preview build shows every post, once | FR-3.3 | Formal model; test on a preview build |
| AC-5 | The build fails on a date after the plugin's release or a date that does not exist | FR-3.4 | Formal model (later date); unit test |
| AC-6 | Releases, groups and posts are in the order of FR-2.3 | FR-2.1, FR-2.3 | Formal model; unit test |
| AC-7 | The build fails for each broken rule of FR-4.1 | FR-4.1, FR-4.2 | Unit test per rule |
| AC-8 | The scripts name exactly the finished parts without a post | FR-6.2, FR-6.4 | Formal model; unit test |
| AC-9 | Two parts cannot have the same post | FR-6.1 | Formal model; unit test |
| AC-10 | The release command dates all drafts, changes no other post, and refuses an earlier date | FR-5.1 | Formal model; unit test |
| AC-11 | Every finished part of the run has a post | FR-6.3, FR-6.5 | `status.py` |
| AC-12 | The page is right at 320, 768 and 1440 px, with the keyboard and without JavaScript; the empty page shows the text of FR-1.5 | FR-1.5, FR-2.2, FR-2.4, NFR-1 to NFR-4 | Browser |
| AC-13 | All texts and pictures follow FR-4.3 to FR-4.5 | FR-4.3 to FR-4.5, FR-6.6 | Reviewer, then the product owner |

## 8. Implementation plan

| Part | Repository | Work |
|---|---|---|
| 6.5 Page | Website | FR-1 to FR-5: page, footer, format, checks, preview, release command, tests |
| 6.6 Posts and step | Both | FR-6: `--post` in the progress scripts, posts for all parts finished so far, pictures without the test button |

**Part 6.5, result (2026-12-31):** merge request 21 of the website. `npm run build` passes; `npm test`: 124 pass, 0 fail, 1 skipped (it passes when the plugin's SRS-35 model is next to it); `npm run test:changelog`: 3 of 3. AC-1 to AC-7 and AC-10 pass. AC-12 passes at 320, 768 and 1440 px, with the keyboard and with the scripts taken out. Pictures of drafts are deleted from the live build too. Not tested: the page on Vercel, a screen reader, a real release. The live build is recognised by Vercel's variables, so a live build made by hand on a computer is not.

**Part 6.6 (FR-6):** the progress scripts have `--post` and name every finished part without a post. The posts of the parts finished so far are drafts on a branch of the website, five of them with a picture.

**Part 6.6, result (2027-01-01):** website: the changelog check passes with 29 drafts; `node --test`: 125 pass, 0 fail; the live build shows no draft and keeps no picture of one; the preview shows all 29 under "Not released yet"; `npm run test:changelog`: 3 of 3. The builds ran without a plugin checkout beside the website, as on the deploy, because the website's `rules.json` differs from the plugin's export; that difference is not from this part. Plugin: `srsFactory.test.js`: 70 pass. Against the run's own state, read only, `status.py` names the 28 finished parts before their posts are recorded. Not done yet: recording the posts (AC-11), the browser check of the preview and the read of the texts.

6.5 comes before 6.6. From then on, every finished part gets its post in the same step as its card on `/done`. The final retest reads all drafts again (FR-6.6).

## 9. Formal verification

Lean 4 model in `specs/lean/srs35`. Command, from the repository root:

```
npm run test:formal:srs35      # cd specs/lean/srs35 && lake build
```

### 9.1 Requirements covered

| File | What is proved | Covers |
|---|---|---|
| `Page.lean` | The live page has no draft (`live_no_draft`) and has every released post (`live_complete`) | FR-3.1, FR-3.2, AC-3 |
| | The preview has every post exactly as often as the list (`preview_all`); no duplicates (`page_nodup`) | FR-3.3, AC-4 |
| | If the check of dates passes, no visible post is newer than the plugin's release (`live_not_ahead`) | FR-3.4, AC-5 |
| | The page is sorted by release and group (`page_sorted`) | FR-2.3, AC-6 |
| | After a release there is no draft, released posts are unchanged, and the check of dates still passes (`release_no_draft`, `release_keeps`, `release_datesOk`) | FR-5.1, AC-10 |
| | The two texts of FR-1.3 have the length that `checkSeo` asks for | FR-1.3 (length) |
| `Coverage.lean` | An empty report means that every finished part has a post that exists (`missing_nil`); only finished parts are named (`missing_finished`) | FR-6.2, FR-6.4, AC-8 |
| | Recording a post never makes two parts share one (`record_unshared`) | FR-6.1, AC-9 |

These are proofs for lists of any length, so there are no bounds. They are about the model. That the JavaScript and Python code do the same is tested by the unit tests of §7, which use the examples of the model. For FR-6 these are the tests "changelog posts" in `scripts/__tests__/srsFactory.test.js`.

### 9.2 Not covered (not formalized)

- FR-1.1, FR-1.2, FR-1.4, FR-1.5, FR-2.1, FR-2.2, FR-2.4 and NFR-1 to NFR-4: the look and the links of the built page. Checked on the built site and in a browser.
- FR-3.3, the part that a preview is never built for the live site: a setting of the build. Unit test.
- FR-3.4, dates that do not exist, and the refusal of an earlier date in FR-5.1: the model uses day numbers, and the refusal is an assumption of `release_datesOk`. Unit test.
- That posts of one group keep the order of the list (FR-2.3): only an example in the model. Unit test.
- FR-4.1 and FR-4.2: rules for the fields. Unit tests.
- FR-4.3 to FR-4.5, FR-6.3, FR-6.5 and FR-6.6: the content of the posts. Read by people.
- FR-5.2: the order in which the product owner releases.

### 9.3 Check

2026-12-31, Lean 4.37.1: `npm run test:formal:srs35` passes, with no `sorry`. The theorems use only Lean's standard axioms.

2027-01-01, Lean 4.37.1, after part 6.6: `npm run test:formal:srs35` passes (9 jobs). It covers FR-6.1, FR-6.2, FR-6.4, AC-8 and AC-9 through `Coverage.lean`.
