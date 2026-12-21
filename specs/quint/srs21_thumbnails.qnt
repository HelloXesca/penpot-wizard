// SRS-21 FR-8: thumbnails in the Diagnosis panel, in both views and always on (D-17).
// The panel asks the plugin's LOOK_AT export step for PNG thumbnails of the rows the user can see,
// lazily, at most MAXBATCH ids per request and one request at a time, and keeps them until Refresh.
//
// The G_* vals are guards. All are true in the product model. Flipping one to false in a scratch
// copy is the non-vacuity mutant: the matching invariant must then be violated.
//
// Abstractions: rows 1..9. Rows 1..7 are eligible (on the current page, not hidden); row 8 is on
// another page; row 9 is hidden. Which rows are visible changes freely (scroll, expand, collapse).
// Image bytes, sizes, the hover preview and timing are not modelled. A reply can fail for some ids.
module srs21_thumbnails {
  val G_ONE   = true // FR-8.3: at most one request in flight
  val G_BATCH = true // FR-8.3: at most MAXBATCH ids per request
  val G_ONCE  = true // FR-8.4: an id is requested at most once per tree read (epoch)
  val G_EPOCH = true // FR-8.4: a reply to a request from before the last Refresh is dropped
  val G_ELIG  = true // FR-8.2, FR-8.5: hidden rows and rows on other pages are never requested

  pure val ROWS = 1.to(9)
  pure val ELIGIBLE = 1.to(7)
  pure val MAXBATCH = 6
  pure val MAXEPOCH = 3

  // ---- state
  var visible: Set[int]                // rows on screen
  var epoch: int                       // tree reads: Refresh adds one (FR-8.4)
  var thumb: int -> str                // "none" | "loading" | "ready" | "failed"
  var thumbEpoch: int -> int           // the epoch a ready/failed thumb came from
  var inflight: Set[(Set[int], int)]   // (ids, epoch of the request)
  var reqCount: int -> int             // ghost: requests per id in the current epoch
  var badRequest: bool                 // ghost: a request was sent for an ineligible row

  pure def allowedRow(r: int): bool = if (G_ELIG) ELIGIBLE.contains(r) else true

  action init = all {
    visible' = Set(),
    epoch' = 0,
    thumb' = ROWS.mapBy(_ => "none"),
    thumbEpoch' = ROWS.mapBy(_ => 0),
    inflight' = Set(),
    reqCount' = ROWS.mapBy(_ => 0),
    badRequest' = false,
  }

  action unchangedThumbs = all {
    thumb' = thumb, thumbEpoch' = thumbEpoch, inflight' = inflight, reqCount' = reqCount, badRequest' = badRequest,
  }

  action scroll = nondet v = ROWS.powerset().oneOf()
    all { visible' = v, epoch' = epoch, unchangedThumbs }



  // FR-8.3: ask for the visible rows that have no thumbnail yet.
  action request = {
    val cands = visible.filter(r => allowedRow(r) and (not(G_ONCE) or thumb.get(r) == "none"))
    val batches = cands.powerset().filter(s => s.size() > 0 and (not(G_BATCH) or s.size() <= MAXBATCH))
    nondet pick = batches.oneOf()
    all {
      not(G_ONE) or inflight.size() == 0,
      batches.size() > 0,
      inflight' = inflight.union(Set((pick, epoch))),
      thumb' = ROWS.mapBy(r => if (pick.contains(r)) "loading" else thumb.get(r)),
      thumbEpoch' = thumbEpoch,
      reqCount' = ROWS.mapBy(r => if (pick.contains(r)) reqCount.get(r) + 1 else reqCount.get(r)),
      badRequest' = (badRequest or pick.exists(r => not(ELIGIBLE.contains(r)))),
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
      thumb' = ROWS.mapBy(r =>
        if (apply and req._1.contains(r)) (if (ok.contains(r)) "ready" else "failed") else thumb.get(r)),
      thumbEpoch' = ROWS.mapBy(r => if (apply and req._1.contains(r)) req._2 else thumbEpoch.get(r)),
      reqCount' = reqCount, badRequest' = badRequest,
      visible' = visible, epoch' = epoch,
    }
  }

  // FR-8.4: Refresh reads the tree again and drops every thumbnail.
  action refresh = all {
    epoch < MAXEPOCH,
    epoch' = epoch + 1,
    thumb' = ROWS.mapBy(_ => "none"),
    thumbEpoch' = thumbEpoch,
    reqCount' = ROWS.mapBy(_ => 0),
    inflight' = inflight, badRequest' = badRequest,
    visible' = visible,
  }

  action step = any { scroll, request, reply, refresh }

  // ---- invariants
  val inv_one = inflight.size() <= 1                                         // FR-8.3
  val inv_batch = inflight.forall(q => q._1.size() <= MAXBATCH)              // FR-8.3
  val inv_once = ROWS.forall(r => reqCount.get(r) <= 1)                      // FR-8.4
  val inv_fresh = ROWS.forall(r =>                                           // FR-8.4
    (thumb.get(r) == "ready" or thumb.get(r) == "failed") implies thumbEpoch.get(r) == epoch)
  val inv_gate = not(badRequest)                                             // FR-8.2, FR-8.5
  val inv_loading = ROWS.forall(r =>                                         // FR-8.3: a "loading" row has a request on its way
    thumb.get(r) == "loading" implies inflight.exists(q => q._1.contains(r) and q._2 == epoch))
  val all_inv = inv_one and inv_batch and inv_once and inv_fresh and inv_gate and inv_loading

  // ---- witnesses (each must be violated, so the state is reachable)
  val w_ready = ROWS.forall(r => thumb.get(r) != "ready")
  val w_staleDropped = not(inflight.exists(q => q._2 < epoch))
  val w_failed = ROWS.forall(r => thumb.get(r) != "failed")
}
