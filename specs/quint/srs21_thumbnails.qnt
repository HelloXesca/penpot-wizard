// SRS-21 FR-8: thumbnails in the Diagnosis panel, in both views and always on (D-17).
// The panel asks the plugin's LOOK_AT export step for PNG thumbnails of the rows the user can see,
// lazily, at most MAXBATCH ids per request and one request at a time, and keeps them until Refresh.
// D-22 (FR-8.9 to FR-8.11): in By surface a row with surface content (a "crop row") shows a crop of
// its screen. The screen is one more exportable item under the same rules; the row's own export is
// asked for only after its screen failed in this tree read.
//
// The G_* vals are guards. All are true in the product model. Flipping one to false in a scratch
// copy is the non-vacuity mutant: the matching invariant must then be violated.
//
// Abstractions: rows 1..10. Rows 1..8 are eligible (on the current page, not hidden); row 9 is on
// another page; row 10 is hidden. Which rows are visible changes freely (scroll, expand, collapse).
// Items 11 and 12 are the screen images (the large export of a screen, used only for crops; the
// screen's own row thumbnail is a plain row). Rows 1 and 2 are crop rows of screen 11, row 3 of
// screen 12; rows 4..8 are plain. The model is the By surface view; in Layers there are no crop rows.
// Image bytes, sizes, the crop rectangle, the hover preview and timing are not modelled. A reply can
// fail for some ids.
module srs21_thumbnails {
  val G_ONE   = true // FR-8.3: at most one request in flight
  val G_BATCH = true // FR-8.3: at most MAXBATCH ids per request
  val G_ONCE  = true // FR-8.4: an id is requested at most once per tree read (epoch)
  val G_EPOCH = true // FR-8.4: a reply to a request from before the last Refresh is dropped
  val G_ELIG  = true // FR-8.2, FR-8.5: hidden rows and rows on other pages are never requested
  val G_CROP  = true // FR-8.9: a slot shows a crop only while its own screen's image is ready
  val G_FALLBACK = true // FR-8.11: a crop row's own export is asked for only after its screen failed

  pure val ROWS = 1.to(10)
  pure val SCREENS = Set(11, 12)
  pure val ITEMS = ROWS.union(SCREENS)
  pure val ELIGIBLE = 1.to(8).union(SCREENS)
  pure val CROPROWS = Set(1, 2, 3)
  pure val MAXBATCH = 6
  pure val MAXEPOCH = 3
  pure def screenOf(r: int): int = if (r == 3) 12 else 11

  // ---- state
  var visible: Set[int]                // rows on screen
  var epoch: int                       // tree reads: Refresh adds one (FR-8.4)
  var thumb: int -> str                // per item: "none" | "loading" | "ready" | "failed"
  var thumbEpoch: int -> int           // the epoch a ready/failed thumb came from
  var inflight: Set[(Set[int], int)]   // (ids, epoch of the request)
  var reqCount: int -> int             // ghost: requests per item in the current epoch
  var badRequest: bool                 // ghost: a request was sent for an ineligible item
  var badOwn: bool                     // ghost: a crop row's own export was asked while its screen had not failed

  pure def allowedRow(r: int): bool = if (G_ELIG) ELIGIBLE.contains(r) else true

  // FR-8.10, FR-8.11: the item a visible row asks for.
  def want(r: int): int =
    if (CROPROWS.contains(r) and G_FALLBACK and thumb.get(screenOf(r)) != "failed") screenOf(r) else r

  // FR-8.9, FR-8.11: what the slot of row r draws. 0 = no image; r = its own export; a screen = a crop of it.
  def draws(r: int): int =
    if (CROPROWS.contains(r) and (thumb.get(screenOf(r)) == "ready" or not(G_CROP))) screenOf(r)
    else if (thumb.get(r) == "ready") r
    else 0

  action init = all {
    visible' = Set(),
    epoch' = 0,
    thumb' = ITEMS.mapBy(_ => "none"),
    thumbEpoch' = ITEMS.mapBy(_ => 0),
    inflight' = Set(),
    reqCount' = ITEMS.mapBy(_ => 0),
    badRequest' = false,
    badOwn' = false,
  }

  action unchangedThumbs = all {
    thumb' = thumb, thumbEpoch' = thumbEpoch, inflight' = inflight, reqCount' = reqCount,
    badRequest' = badRequest, badOwn' = badOwn,
  }

  action scroll = nondet v = ROWS.powerset().oneOf()
    all { visible' = v, epoch' = epoch, unchangedThumbs }

  // FR-8.3: ask for what the visible rows want and has no thumbnail yet.
  action request = {
    val cands = visible.map(r => want(r)).filter(i => allowedRow(i) and (not(G_ONCE) or thumb.get(i) == "none"))
    val batches = cands.powerset().filter(s => s.size() > 0 and (not(G_BATCH) or s.size() <= MAXBATCH))
    nondet pick = batches.oneOf()
    all {
      not(G_ONE) or inflight.size() == 0,
      batches.size() > 0,
      inflight' = inflight.union(Set((pick, epoch))),
      thumb' = ITEMS.mapBy(i => if (pick.contains(i)) "loading" else thumb.get(i)),
      thumbEpoch' = thumbEpoch,
      reqCount' = ITEMS.mapBy(i => if (pick.contains(i)) reqCount.get(i) + 1 else reqCount.get(i)),
      badRequest' = (badRequest or pick.exists(i => not(ELIGIBLE.contains(i)))),
      badOwn' = (badOwn or pick.exists(i => CROPROWS.contains(i) and thumb.get(screenOf(i)) != "failed")),
      visible' = visible, epoch' = epoch,
    }
  }

  // A reply arrives; some ids may have failed.
  action reply = {
    nondet req = inflight.oneOf()
    nondet ok = req._1.powerset().oneOf()
    val apply = req._2 == epoch or not(G_EPOCH)
    all {
      inflight.size() > 0,
      inflight' = inflight.exclude(Set(req)),
      thumb' = ITEMS.mapBy(i =>
        if (apply and req._1.contains(i)) (if (ok.contains(i)) "ready" else "failed") else thumb.get(i)),
      thumbEpoch' = ITEMS.mapBy(i => if (apply and req._1.contains(i)) req._2 else thumbEpoch.get(i)),
      reqCount' = reqCount, badRequest' = badRequest, badOwn' = badOwn,
      visible' = visible, epoch' = epoch,
    }
  }

  // FR-8.4: Refresh reads the tree again and drops every thumbnail, screen images included.
  action refresh = all {
    epoch < MAXEPOCH,
    epoch' = epoch + 1,
    thumb' = ITEMS.mapBy(_ => "none"),
    thumbEpoch' = thumbEpoch,
    reqCount' = ITEMS.mapBy(_ => 0),
    inflight' = inflight, badRequest' = badRequest, badOwn' = badOwn,
    visible' = visible,
  }

  action step = any { scroll, request, reply, refresh }

  // ---- invariants
  val inv_one = inflight.size() <= 1                                         // FR-8.3
  val inv_batch = inflight.forall(q => q._1.size() <= MAXBATCH)              // FR-8.3
  val inv_once = ITEMS.forall(i => reqCount.get(i) <= 1)                     // FR-8.4, FR-8.10
  val inv_fresh = ITEMS.forall(i =>                                          // FR-8.4
    (thumb.get(i) == "ready" or thumb.get(i) == "failed") implies thumbEpoch.get(i) == epoch)
  val inv_gate = not(badRequest)                                             // FR-8.2, FR-8.5
  val inv_loading = ITEMS.forall(i =>                                        // FR-8.3: a "loading" item has a request on its way
    thumb.get(i) == "loading" implies inflight.exists(q => q._1.contains(i) and q._2 == epoch))
  val inv_crop = ROWS.forall(r =>                                            // FR-8.9: a crop comes from the row's own screen, ready, of this tree read
    SCREENS.contains(draws(r)) implies
      (CROPROWS.contains(r) and draws(r) == screenOf(r)
        and thumb.get(draws(r)) == "ready" and thumbEpoch.get(draws(r)) == epoch))
  val inv_plain = ROWS.forall(r =>                                           // FR-8.9: a plain row never draws a crop
    not(CROPROWS.contains(r)) implies (draws(r) == 0 or draws(r) == r))
  val inv_fallback = not(badOwn)                                             // FR-8.11
  val all_inv = inv_one and inv_batch and inv_once and inv_fresh and inv_gate and inv_loading
    and inv_crop and inv_plain and inv_fallback

  // ---- witnesses (each must be violated, so the state is reachable)
  val w_ready = ITEMS.forall(i => thumb.get(i) != "ready")
  val w_staleDropped = not(inflight.exists(q => q._2 < epoch))
  val w_failed = ITEMS.forall(i => thumb.get(i) != "failed")
  val w_crop = CROPROWS.forall(r => not(SCREENS.contains(draws(r))))          // a crop is shown
  val w_twoCrops = not(SCREENS.contains(draws(1)) and SCREENS.contains(draws(2)) and reqCount.get(11) == 1) // two rows, one screen export
  val w_fallbackOwn = CROPROWS.forall(r => draws(r) != r)                     // a crop row shows its own export after its screen failed
  val w_fallbackFailed = CROPROWS.forall(r =>                                 // screen failed and own export failed: "No preview"
    not(thumb.get(screenOf(r)) == "failed" and thumb.get(r) == "failed"))
}
