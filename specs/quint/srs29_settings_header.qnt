// SRS-29: the chat header while Settings is open.
// Sources modelled: src/components/Chat/Header/Header.jsx (buttons, hover title), src/stores/settingsPanelStore.js
// (open, closing, closed), src/stores/headerPanels.js (one panel at a time, SRS-19 FR-2.3).
//
// State: the Settings panel's phase, which other panel is open, and the button the pointer is on.
// The user can only click or hover a button that is shown. Settings can also open by itself (Chat.jsx when
// there is no connection, the Skills request in SettingsPanel.jsx), whatever the pointer is on.
//
// The G_* vals are guards, all true in the product. Setting one to false in a scratch copy must violate the
// invariant named beside it. A w_* value must be violated in the unchanged model: the state it denies is reached.
//
// Abstractions: pixels, focus, tooltips and the session cost are not modelled. A hidden button sends no "leave"
// event, as when React removes an element under the pointer.
module srs29_settings_header {
  val G_HIDE    = true  // FR-1.1: the other buttons are hidden while Settings is open -> inv_hidden
  val G_CLOSING = true  // FR-1.2: they stay hidden until the closing animation ends -> inv_hidden
  val G_EXIT    = true  // FR-1.3: the Settings button itself is always shown -> inv_exit
  val G_BACK    = true  // FR-1.4: they come back when Settings has closed -> inv_back
  val G_HOVER   = true  // FR-2.1: a hover on a button that is hidden is forgotten -> inv_hover

  pure val OTHERS = Set("diagnosis", "history", "new")
  pure val ALL = OTHERS.union(Set("settings"))

  var phase: str            // "closed", "open", "closing"
  var other: str            // "none", "diagnosis", "history"
  var hovered: str          // "none" or a button
  var wasOpened: bool       // ghost: Settings was opened at least once
  var strayClick: bool      // ghost: Diagnosis, history or New conversation was clicked while Settings was up

  pure def shown(p: str, opened: bool): Set[str] = {
    val hide = if (p == "open") G_HIDE else if (p == "closing") G_HIDE and G_CLOSING else opened and not(G_BACK)
    val rest = if (hide) Set() else OTHERS
    if (G_EXIT or p == "closed") rest.union(Set("settings")) else rest
  }
  val visible = shown(phase, wasOpened)

  action init = all {
    phase' = "closed", other' = "none", hovered' = "none", wasOpened' = false, strayClick' = false,
  }

  action openEffect = all {
    phase' = "open",
    other' = "none",
    hovered' = if (G_HOVER and not(shown("open", true).contains(hovered))) "none" else hovered,
    wasOpened' = true,
    strayClick' = strayClick,
  }

  // The gear, when Settings is closed; Settings opening by itself, in any phase.
  action clickSettings = all { phase == "closed", visible.contains("settings"), openEffect }
  action opensByItself = openEffect

  action clickClose = all {
    phase != "closed", visible.contains("settings"),
    phase' = "closing", other' = other, hovered' = hovered, wasOpened' = wasOpened, strayClick' = strayClick,
  }
  action animationEnd = all {
    phase == "closing",
    phase' = "closed", other' = other, hovered' = hovered, wasOpened' = wasOpened, strayClick' = strayClick,
  }

  action clickOther = {
    nondet b = OTHERS.oneOf()
    all {
      visible.contains(b),
      strayClick' = (strayClick or phase != "closed"),
      phase' = if (b == "new") phase else "closed",
      other' = if (b == "new") other else if (other == b) "none" else b,
      hovered' = hovered, wasOpened' = wasOpened,
    }
  }

  action enter = {
    nondet b = ALL.oneOf()
    all {
      visible.contains(b),
      hovered' = b, phase' = phase, other' = other, wasOpened' = wasOpened, strayClick' = strayClick,
    }
  }
  // Only a button that is still shown reports that the pointer left it.
  action leave = all {
    visible.contains(hovered),
    hovered' = "none", phase' = phase, other' = other, wasOpened' = wasOpened, strayClick' = strayClick,
  }

  action step = any { clickSettings, opensByItself, clickClose, animationEnd, clickOther, enter, leave }

  val inv_hidden = phase != "closed" implies visible.intersect(OTHERS) == Set()
  val inv_exit   = visible.contains("settings")
  val inv_back   = phase == "closed" implies visible == ALL
  val inv_hover  = hovered == "none" or visible.contains(hovered)
  val inv_no_stray_click = not(strayClick)

  val all_inv = and { inv_hidden, inv_exit, inv_back, inv_hover, inv_no_stray_click }

  val w_closing = phase != "closing"
  val w_reclosed = not(wasOpened and phase == "closed")
  val w_other_after = not(wasOpened and other != "none")
}
