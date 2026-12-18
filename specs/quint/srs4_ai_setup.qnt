// SRS-4: AI setup flow (provider first, then key, then models).
// Decision D-1 (2026-12-18): embeddings are not part of the setup, so the capabilities are text and images.
// Models what the redesigned Settings > AI Settings page SHALL guarantee about provider,
// key and model-selection state. It does not model layout, copy or the HTTP calls themselves.
//
// State
//   primary   provider chosen in step 1 ("none" until chosen); it also serves text models.
//   imgP      provider that serves images (equal to primary unless overridden).
//   key       per-provider key state: empty | checking | valid | invalid.
//   fetched   per-provider flag: the model list was fetched.
//   selT/selI provider of the currently selected text / image model ("none" = no model).
//
// Guards named G_* are switched off in scratch copies to prove the invariants are not vacuous.
module srs4_ai_setup {
  pure val PROVS = Set("openai", "openrouter")

  var primary: str
  var imgP: str
  var key: str -> str
  var fetched: str -> bool
  var selT: str
  var selI: str

  val G_CLEARSEL = true     // choosing another primary clears the old selections
  val G_FETCHCLEAR = true   // lists of providers no longer in use are dropped
  val G_FETCHUSED = true    // models are fetched only for a provider that is in use
  val G_FILTER = true       // a model can be picked only from the provider assigned to that capability
  val G_INVALIDATE = true   // a key that stops working clears the selections that relied on it
  val G_KEYCLEAR = true     // editing a key clears the selections that relied on it

  def used(pr: str, i: str, p: str): bool = pr == p or i == p
  def clr(s: str, p: str): str = if (s == p) "none" else s

  action init = all {
    primary' = "none", imgP' = "none",
    key' = PROVS.mapBy(p => "empty"),
    fetched' = PROVS.mapBy(p => false),
    selT' = "none", selI' = "none",
  }

  // FR-1: step 1. Changing the primary provider resets overrides and the selections.
  action choosePrimary(p: str): bool = all {
    p != primary,
    primary' = p, imgP' = p,
    selT' = if (G_CLEARSEL) "none" else selT,
    selI' = if (G_CLEARSEL) "none" else selI,
    key' = key,
    fetched' = if (G_FETCHCLEAR) PROVS.mapBy(q => fetched.get(q) and q == p) else fetched,
  }

  // FR-2: the key is checked as soon as it is entered. Only for a provider that is in use (FR-1).
  action enterKey(p: str): bool = all {
    primary != "none",
    used(primary, imgP, p),
    key' = key.set(p, "checking"),
    fetched' = fetched.set(p, false),
    selT' = if (G_KEYCLEAR) clr(selT, p) else selT,
    selI' = if (G_KEYCLEAR) clr(selI, p) else selI,
    primary' = primary, imgP' = imgP,
  }

  action keyResult(p: str, ok: bool): bool = all {
    key.get(p) == "checking",
    key' = key.set(p, if (ok) "valid" else "invalid"),
    primary' = primary, imgP' = imgP,
    fetched' = fetched, selT' = selT, selI' = selI,
  }

  // FR-7: a key that stops working (revoked, quota) takes its selections with it.
  action invalidateKey(p: str): bool = all {
    key.get(p) == "valid",
    key' = key.set(p, "invalid"),
    fetched' = fetched.set(p, false),
    selT' = if (G_INVALIDATE) clr(selT, p) else selT,
    selI' = if (G_INVALIDATE) clr(selI, p) else selI,
    primary' = primary, imgP' = imgP,
  }

  // FR-5: images may come from the other provider (p == primary undoes it).
  action overrideImg(p: str): bool = all {
    primary != "none",
    p != imgP,
    imgP' = p,
    selI' = "none",
    fetched' = if (G_FETCHCLEAR) PROVS.mapBy(q => fetched.get(q) and used(primary, p, q)) else fetched,
    primary' = primary, key' = key, selT' = selT,
  }

  // FR-3: only providers in use with a valid key are fetched.
  action fetchModels(p: str): bool = all {
    key.get(p) == "valid",
    if (G_FETCHUSED) used(primary, imgP, p) else true,
    not(fetched.get(p)),
    fetched' = fetched.set(p, true),
    primary' = primary, imgP' = imgP, key' = key,
    selT' = selT, selI' = selI,
  }

  // FR-4: a model is picked (or defaulted) from the provider assigned to that capability.
  action pickT(p: str): bool = all {
    primary != "none", fetched.get(p),
    if (G_FILTER) p == primary else true,
    selT' = p,
    primary' = primary, imgP' = imgP, key' = key, fetched' = fetched, selI' = selI,
  }

  action pickI(p: str): bool = all {
    primary != "none", fetched.get(p),
    if (G_FILTER) p == imgP else true,
    selI' = p,
    primary' = primary, imgP' = imgP, key' = key, fetched' = fetched, selT' = selT,
  }

  action step = {
    nondet p = PROVS.oneOf()
    nondet ok = Set(true, false).oneOf()
    any {
      choosePrimary(p), enterKey(p), keyResult(p, ok), invalidateKey(p),
      overrideImg(p), fetchModels(p), pickT(p), pickI(p),
    }
  }

  // FR-6: setup is complete (other tabs unlock) when the text model is ready. Images are optional (D-3).
  val complete: bool =
    primary != "none" and key.get(primary) == "valid" and selT == primary

  // Invariants
  val inv_noPrimaryNoState = primary == "none" implies
    (selT == "none" and selI == "none" and PROVS.forall(p => not(fetched.get(p))))
  val inv_overridesFollowPrimary =
    (primary == "none") == (imgP == "none")
  val inv_selectionMatchesProvider =
    (selT == "none" or selT == primary) and (selI == "none" or selI == imgP)
  val inv_selectionNeedsValidKey =
    (selT == "none" or key.get(selT) == "valid") and
    (selI == "none" or key.get(selI) == "valid")
  val inv_fetchedOnlyUsed = PROVS.forall(p => fetched.get(p) implies used(primary, imgP, p))
  val inv_fetchedNeedsValidKey = PROVS.forall(p => fetched.get(p) implies key.get(p) == "valid")
  val inv_completeSound =
    complete implies (key.get(primary) == "valid" and selT == primary)

  val all_inv = inv_noPrimaryNoState and inv_overridesFollowPrimary and inv_selectionMatchesProvider and inv_selectionNeedsValidKey
    and inv_fetchedOnlyUsed and inv_fetchedNeedsValidKey and inv_completeSound

  // Witnesses (each is VIOLATED when the state is reachable).
  val w_complete = not(complete)
  val w_mixedComplete = not(complete and primary != imgP and selI == imgP)
  val w_withImages = not(complete and selI == imgP and selI != "none")
  val w_noImages = not(complete and selI == "none")
}
