// SRS-7: intelligence levels (a per-message picker, a model per level in Settings).
// Sources modelled: src/stores/aiSetupLogic.js (defaultModelForLevel,
// resolveLevelModel), src/stores/settingsStore.js (level model overrides, catalog refetch),
// src/components/Chat/Footer (the picker), src/stores/conversationActionsStore.js (a user
// message captures the level's model for the whole turn), src/utils/agentUtils.js (sub-agents
// and handoffs use the turn's model).
//
// State: the primary provider's text model list (catalog), the user's per-level overrides,
// the level shown in the picker, and the running turn (its captured model and the models used by
// the calls running in it).
//
// The G_* vals are guards. All are true in the product model. Flipping one to false in a scratch
// copy is the non-vacuity mutant: the matching invariant must then be violated.
//
// Abstractions: models 0..3 are the four tiers (0 Luna, 1 Terra, 2 Sol, 3 Astra), model 4 is any
// other text model (e.g. an older generation). Levels 0..3 are Low, Medium, High, Ultra; level l's
// own tier is model l. Provider, API keys, the image model, message text and abort are not modelled.
module srs7_intelligence_levels {
  val G_CAPTURE  = true  // FR-4.1, FR-4.2: every call in a turn uses the model captured at send
  val G_LOCK     = true  // FR-1.5: the picker cannot change while a turn runs
  val G_FALLBACK = true  // FR-3.3: an override that is no longer in the list is ignored
  val G_VALID    = true  // FR-2.3: an override can only be set to a model in the list (overlaps G_FALLBACK)
  val G_RESET    = true  // FR-1.3: the picker returns to Low when a turn ends
  val G_NEAREST  = true  // FR-3.1, FR-3.2: the nearest (highest) lower tier, so a present tier is picked exactly

  pure val LEVELS = 0.to(3)
  pure val TIERS = 0.to(3)
  pure val MODELS = 0.to(4)
  pure val NONE = -1
  pure val LOW = 0

  var catalog: Set[int]
  var overrides: int -> int   // level -> model, NONE = use the default
  var level: int
  var busy: bool
  var turnModel: int
  var callModels: Set[int]    // models used by the calls running in this turn
  var levelAtSend: int        // ghost: the picker's level when the turn started
  var choseSinceTurn: bool    // ghost: the user picked a level since the last turn ended

  pure def maxOf(s: Set[int]): int = s.fold(-100, (a, b) => if (b > a) b else a)
  pure def minOf(s: Set[int]): int = s.fold(100, (a, b) => if (b < a) b else a)

  // defaultModelForLevel: the level's tier; else the nearest lower tier; else the nearest higher
  // tier; else the first model of the list (modelled as the smallest id).
  pure def defaultFor(cat: Set[int], l: int): int =
    val t = cat.intersect(TIERS)
    val lower = t.filter(x => x <= l)
    val higher = t.filter(x => x > l)
    if (lower.size() > 0) (if (G_NEAREST) maxOf(lower) else minOf(lower))
    else if (higher.size() > 0) minOf(higher)
    else minOf(cat)

  // resolveLevelModel: the override if set (and still in the list), else the default.
  pure def resolve(cat: Set[int], ov: int -> int, l: int): int =
    val o = ov.get(l)
    if (o != NONE and (not(G_FALLBACK) or cat.contains(o))) o else defaultFor(cat, l)

  pure def rank(m: int): int = if (TIERS.contains(m)) m else -1

  action init = all {
    nondet c = MODELS.powerset().exclude(Set(Set())).oneOf()
    catalog' = c,
    overrides' = LEVELS.mapBy(_ => NONE),
    level' = LOW,
    busy' = false,
    turnModel' = NONE,
    callModels' = Set(),
    levelAtSend' = NONE,
    choseSinceTurn' = false,
  }

  // The list is fetched again (key re-check, provider page). Can happen during a turn.
  action refetch = all {
    nondet c = MODELS.powerset().exclude(Set(Set())).oneOf()
    catalog' = c,
    overrides' = overrides, level' = level, busy' = busy,
    turnModel' = turnModel, callModels' = callModels, levelAtSend' = levelAtSend,
    choseSinceTurn' = choseSinceTurn,
  }

  // Settings: pick a model for a level (Settings can be open during a turn).
  action setOverride = all {
    nondet l = LEVELS.oneOf()
    nondet m = MODELS.oneOf()
    all {
      not(G_VALID) or catalog.contains(m),
      overrides' = overrides.set(l, m),
    },
    catalog' = catalog, level' = level, busy' = busy,
    turnModel' = turnModel, callModels' = callModels, levelAtSend' = levelAtSend,
    choseSinceTurn' = choseSinceTurn,
  }

  // Settings: "Use default" for a level.
  action clearOverride = all {
    nondet l = LEVELS.oneOf()
    overrides' = overrides.set(l, NONE),
    catalog' = catalog, level' = level, busy' = busy,
    turnModel' = turnModel, callModels' = callModels, levelAtSend' = levelAtSend,
    choseSinceTurn' = choseSinceTurn,
  }

  // The picker in the message box.
  action selectLevel = all {
    not(G_LOCK) or not(busy),
    nondet l = LEVELS.oneOf()
    level' = l,
    choseSinceTurn' = true,
    catalog' = catalog, overrides' = overrides, busy' = busy,
    turnModel' = turnModel, callModels' = callModels, levelAtSend' = levelAtSend,
  }

  // A user message: capture the level's model for the turn.
  action send = all {
    not(busy),
    val m = resolve(catalog, overrides, level)
    all {
      turnModel' = m,
      callModels' = Set(m),
    },
    busy' = true,
    levelAtSend' = level,
    catalog' = catalog, overrides' = overrides, level' = level,
    choseSinceTurn' = choseSinceTurn,
  }

  // send-query-to-agent or pass-conversation-to-agent inside the turn.
  action subCall = all {
    busy,
    val m = if (G_CAPTURE) turnModel else resolve(catalog, overrides, level)
    callModels' = callModels.union(Set(m)),
    catalog' = catalog, overrides' = overrides, level' = level, busy' = busy,
    turnModel' = turnModel, levelAtSend' = levelAtSend,
    choseSinceTurn' = choseSinceTurn,
  }

  action finish = all {
    busy,
    busy' = false,
    callModels' = Set(),
    level' = if (G_RESET) LOW else level,
    choseSinceTurn' = false,
    catalog' = catalog, overrides' = overrides,
    turnModel' = turnModel, levelAtSend' = levelAtSend,
  }

  action step = any { refetch, setOverride, clearOverride, selectLevel, send, subCall, finish }

  // ---- Invariants ----------------------------------------------------------------------------

  // FR-3.1, FR-3.3, FR-5.1: every level always resolves to a model in the list.
  val inv_resolvedInCatalog = LEVELS.forall(l => catalog.contains(resolve(catalog, overrides, l)))

  // FR-3.1: with no override, a level whose tier is in the list gets exactly that tier.
  val inv_defaultExact = LEVELS.forall(l => catalog.contains(l) implies defaultFor(catalog, l) == l)

  // FR-3.2: defaults never get less capable as the level goes up.
  val inv_defaultMonotone = LEVELS.forall(a => LEVELS.forall(b =>
    a <= b implies rank(defaultFor(catalog, a)) <= rank(defaultFor(catalog, b))))

  // FR-4.1, FR-4.2: every call in a turn uses the model captured when the user sent the message.
  val inv_turnUsesOneModel = busy implies callModels == Set(turnModel)

  // FR-1.5: the picker shows the level the running turn uses.
  val inv_pickerMatchesTurn = busy implies level == levelAtSend

  // FR-1.3: between turns, the picker is at Low unless the user picked a level since the last one.
  val inv_lowUnlessChosen = (not(busy) and not(choseSinceTurn)) implies level == LOW

  val all_inv = and {
    inv_resolvedInCatalog,
    inv_defaultExact,
    inv_defaultMonotone,
    inv_turnUsesOneModel,
    inv_pickerMatchesTurn,
    inv_lowUnlessChosen,
  }

  // ---- Witnesses (expected to be violated: each shows a state is reachable) --------------------
  val w_fallbackUsed = not(LEVELS.exists(l => not(catalog.contains(l)) and catalog.intersect(TIERS).size() > 0))
  val w_staleOverride = not(LEVELS.exists(l => overrides.get(l) != NONE and not(catalog.contains(overrides.get(l)))))
  val w_settingsChangedMidTurn = not(busy and resolve(catalog, overrides, level) != turnModel)
  val w_ultraTurn = not(busy and levelAtSend == 3 and turnModel == 3 and callModels == Set(3))
}
