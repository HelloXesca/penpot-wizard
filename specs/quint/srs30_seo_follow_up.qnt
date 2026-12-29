// SRS-30: the order of the pending SEO tasks and the conditions for closing them.
// People do the tasks in Search Console, Bing and the communities. The model checks the plan, not those services.
//
// The G_* vals are guards, all true in the plan. Setting one to false in a scratch copy must violate the
// invariant named beside it. A w_* value must be violated in the unchanged model: the state it denies is reached.
//
// Abstractions: days are months, a site version and a Penpot version are counters, one "indexed" flag stands for
// the home page in Google. Google may index at any time after the sitemap is sent, or never.
module srs30_seo_follow_up {
  val G_VERIFY   = true  // FR-1.1, FR-1.2: nothing is submitted before the domain is verified -> inv_verified_first
  val G_SITEMAP  = true  // FR-1.3: indexing is requested after the sitemap is submitted -> inv_sitemap_first
  val G_BASELINE = true  // FR-3.1: the first visibility run comes before the first post -> inv_baseline_first
  val G_FRESH    = true  // FR-2.2: a post goes out only while the /compare claims are current -> inv_post_fresh
  val G_ONCE     = true  // FR-2.3: one post per community -> inv_post_once
  val G_LIVE     = true  // FR-5.1: IndexNow gets a version only after it is live -> inv_indexnow_live
  val G_DIAGNOSE = true  // FR-1.5: not indexed after 1 month needs a diagnosis before closing -> inv_close
  val G_RUNS     = true  // FR-3.2: closing needs the baseline and 3 monthly runs -> inv_close
  val G_ALL      = true  // FR-6.1: closing needs every required task -> inv_close

  pure val PAGES = Set("home", "install", "compare")
  pure val COMMUNITIES = Set("forum", "alternativeto", "producthunt")
  pure val CHECKS = Set("rich_results", "pagespeed")

  var month: int
  var verified: bool
  var sitemap: bool
  var bing: bool
  var requested: Set[str]
  var indexed: bool
  var diagnosed: bool
  var checks: Set[str]
  var runs: Set[int]            // months with a visibility run
  var posts: str -> int         // posts per community
  var penpot: int               // latest Penpot release
  var claimsAt: int             // Penpot release that /compare was last checked against
  var built: int                // latest website version, merged but maybe not live
  var live: int
  var pinged: int               // website version last sent to IndexNow
  var closed: bool
  // ghosts: what was true when a step was taken
  var badOrder: bool
  var badRequest: bool
  var stalePost: bool
  var earlyPost: bool

  val posted = COMMUNITIES.filter(c => posts.get(c) > 0)
  val tasksDone = and {
    verified, sitemap, bing, requested == PAGES, checks == CHECKS, posted == COMMUNITIES,
    claimsAt == penpot, pinged == live,
  }
  val indexSettled = indexed or diagnosed
  val runsDone = runs.size() >= 4

  action init = all {
    month' = 0, verified' = false, sitemap' = false, bing' = false, requested' = Set(), indexed' = false,
    diagnosed' = false, checks' = Set(), runs' = Set(), posts' = COMMUNITIES.mapBy(_ => 0), penpot' = 0,
    claimsAt' = 0, built' = 0, live' = 0, pinged' = 0, closed' = false,
    badOrder' = false, badRequest' = false, stalePost' = false, earlyPost' = false,
  }

  action keepSearch = all { verified' = verified, sitemap' = sitemap, bing' = bing, requested' = requested,
    badOrder' = badOrder, badRequest' = badRequest }
  action keepIndex = all { indexed' = indexed, diagnosed' = diagnosed, month' = month }
  action keepMeasure = all { checks' = checks, runs' = runs }
  action keepPosts = all { posts' = posts, stalePost' = stalePost, earlyPost' = earlyPost }
  action keepClaims = all { penpot' = penpot, claimsAt' = claimsAt }
  action keepSite = all { built' = built, live' = live, pinged' = pinged }

  action verify = all { not(verified), verified' = true, sitemap' = sitemap, bing' = bing, requested' = requested,
    badOrder' = badOrder, badRequest' = badRequest,
    keepIndex, keepMeasure, keepPosts, keepClaims, keepSite, closed' = closed }

  action submitSitemap = all { not(sitemap), not(G_VERIFY) or verified,
    sitemap' = true, verified' = verified, bing' = bing, requested' = requested,
    badOrder' = (badOrder or not(verified)), badRequest' = badRequest,
    keepIndex, keepMeasure, keepPosts, keepClaims, keepSite, closed' = closed }

  action importBing = all { not(bing), not(G_VERIFY) or verified,
    bing' = true, verified' = verified, sitemap' = sitemap, requested' = requested,
    badOrder' = (badOrder or not(verified)), badRequest' = badRequest,
    keepIndex, keepMeasure, keepPosts, keepClaims, keepSite, closed' = closed }

  action requestPage(p) = all { not(requested.contains(p)), verified, not(G_SITEMAP) or sitemap,
      requested' = requested.union(Set(p)), verified' = verified, sitemap' = sitemap, bing' = bing,
      badOrder' = badOrder, badRequest' = (badRequest or not(sitemap)),
      keepIndex, keepMeasure, keepPosts, keepClaims, keepSite, closed' = closed }
  action requestIndexing = { nondet p = PAGES.oneOf() requestPage(p) }

  action googleIndexes = all { sitemap, not(indexed), indexed' = true, diagnosed' = diagnosed, month' = month,
    keepSearch, keepMeasure, keepPosts, keepClaims, keepSite, closed' = closed }

  action diagnose = all { sitemap, not(indexed), not(diagnosed), month >= 1,
    diagnosed' = true, indexed' = indexed, month' = month,
    keepSearch, keepMeasure, keepPosts, keepClaims, keepSite, closed' = closed }

  action nextMonth = all { month < 5, month' = month + 1, indexed' = indexed, diagnosed' = diagnosed,
    keepSearch, keepMeasure, keepPosts, keepClaims, keepSite, closed' = closed }

  action checkWith(c) = all { not(checks.contains(c)), checks' = checks.union(Set(c)), runs' = runs,
      keepSearch, keepIndex, keepPosts, keepClaims, keepSite, closed' = closed }
  action check = { nondet c = CHECKS.oneOf() checkWith(c) }

  action visibilityRun = all { not(runs.contains(month)), runs' = runs.union(Set(month)), checks' = checks,
    keepSearch, keepIndex, keepPosts, keepClaims, keepSite, closed' = closed }

  action postTo(c) = all { not(G_ONCE) or posts.get(c) == 0, posts.get(c) < 2,
      not(G_BASELINE) or runs.size() > 0, not(G_FRESH) or claimsAt == penpot,
      posts' = posts.set(c, posts.get(c) + 1),
      stalePost' = (stalePost or claimsAt != penpot), earlyPost' = (earlyPost or runs.size() == 0),
      keepSearch, keepIndex, keepMeasure, keepClaims, keepSite, closed' = closed }
  action post = { nondet c = COMMUNITIES.oneOf() postTo(c) }

  action penpotReleases = all { penpot < 2, penpot' = penpot + 1, claimsAt' = claimsAt,
    keepSearch, keepIndex, keepMeasure, keepPosts, keepSite, closed' = closed }

  // Rechecking the claims changes /compare, so it makes a new website version.
  action recheckClaims = all { claimsAt < penpot, claimsAt' = penpot, penpot' = penpot,
    built' = built + 1, live' = live, pinged' = pinged,
    keepSearch, keepIndex, keepMeasure, keepPosts, closed' = closed }

  action deploy = all { live < built, live' = built, built' = built, pinged' = pinged,
    keepSearch, keepIndex, keepMeasure, keepPosts, keepClaims, closed' = closed }

  action indexNow = all { pinged < built, not(G_LIVE) or pinged < live,
    pinged' = if (G_LIVE) live else built, built' = built, live' = live,
    keepSearch, keepIndex, keepMeasure, keepPosts, keepClaims, closed' = closed }

  action close = all { not(G_ALL) or tasksDone, not(G_DIAGNOSE) or indexSettled, not(G_RUNS) or runsDone,
    // with G_ALL off, still need some progress, so the violation is a real early closing
    verified, live == built,
    closed' = true, keepSearch, keepIndex, keepMeasure, keepPosts, keepClaims, keepSite }

  action step = if (closed) all { keepSearch, keepIndex, keepMeasure, keepPosts, keepClaims, keepSite, closed' = closed }
    else any { verify, submitSitemap, importBing, requestIndexing, googleIndexes, diagnose, nextMonth, check,
      visibilityRun, post, penpotReleases, recheckClaims, deploy, indexNow, close }

  val inv_verified_first = not(badOrder)
  val inv_sitemap_first = not(badRequest)
  val inv_baseline_first = not(earlyPost)
  val inv_post_fresh = not(stalePost)
  val inv_post_once = COMMUNITIES.forall(c => posts.get(c) <= 1)
  val inv_indexnow_live = pinged <= live
  val inv_close = closed implies (tasksDone and indexSettled and runsDone)
  val all_inv = and { inv_verified_first, inv_sitemap_first, inv_baseline_first, inv_post_fresh, inv_post_once,
    inv_indexnow_live, inv_close }

  // The runs reach closing, so the invariants are not true only because nothing happens.
  run setup = init.then(verify).then(submitSitemap).then(importBing)
    .then(requestPage("home")).then(requestPage("install")).then(requestPage("compare"))
    .then(checkWith("rich_results")).then(checkWith("pagespeed")).then(visibilityRun)
    .then(postTo("forum")).then(postTo("alternativeto")).then(postTo("producthunt"))
  run threeMonths = 3.reps(_ => nextMonth.then(visibilityRun))

  run closeIndexedTest = setup.then(googleIndexes).then(threeMonths).then(close).expect(closed and all_inv)
  run closeNotIndexedTest = setup.then(threeMonths).then(diagnose).then(close).expect(closed and not(indexed) and all_inv)
  run closeNeedsDiagnosisTest = setup.then(threeMonths).then(close).fail()
  run closeNeedsRunsTest = setup.then(googleIndexes).then(close).fail()
  run closeNeedsTasksTest = init.then(verify).then(submitSitemap).then(googleIndexes).then(visibilityRun).then(threeMonths).then(close).fail()
  run staleClaimsBlockPostTest = init.then(visibilityRun).then(penpotReleases).then(postTo("forum")).fail()
  run recheckThenPostTest = init.then(visibilityRun).then(penpotReleases).then(recheckClaims).then(deploy).then(indexNow)
    .then(postTo("forum")).expect(pinged == 1 and all_inv)

  val w_post = posted.size() == 0
  val w_indexnow = pinged == 0
}
