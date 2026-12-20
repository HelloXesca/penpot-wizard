// SRS-18: Mermaid diagrams in chat bubbles.
// Sources modelled: src/components/Chat/ChatMessages/SafeMarkdown.jsx (which code blocks become
// diagrams), src/components/Chat/ChatMessages/MermaidDiagram.jsx (per-block render state) and the
// lazy loader of the mermaid package.
//
// State: one assistant message with three fenced code blocks, each either `mermaid` or another
// language; whether the message is still streaming; per block its render phase, what the bubble
// shows, and the render id it used. Shared: whether the mermaid package has been loaded, the next
// render id, and the temporary nodes mermaid has left in document.body. Ghosts: render ids used.
//
// The G_* vals are guards. All are true in the product model. Flipping one to false in a scratch
// copy is the non-vacuity mutant: the matching invariant must then be violated.
//
// Abstractions: 3 blocks; diagram source is either valid or not (fixed per block); the mermaid
// load either works or fails; SVG content, layout, theme and timing are not modelled.
module srs18_mermaid_render {
  val G_KIND     = true  // FR-18.1: only a block whose language is `mermaid` becomes a diagram
  val G_GATE     = true  // FR-18.5: no render while the message is still streaming
  val G_FRESH    = true  // FR-18.7: every render uses a new, unique id
  val G_CLEAN    = true  // FR-18.7: temporary nodes are removed when a render ends or the block unmounts
  val G_FALLBACK = true  // FR-18.6: a failed load or parse shows the source and an error line
  val G_SVG_ONLY = true  // FR-18.4: an SVG is shown only from a successful mermaid.render
  val G_LAZY     = true  // FR-18.3: the mermaid package is loaded only when a diagram is needed

  pure val BLOCKS = 0.to(2)

  // phase: 0 source shown (idle), 1 loading/rendering, 2 rendered, 3 failed
  // view:  0 code block, 2 diagram, 3 code block + error line, 9 nothing (bubble broken)
  var isMermaid: int -> bool
  var valid: int -> bool         // the diagram source parses
  var streaming: bool
  var phase: int -> int
  var view: int -> int
  var idOf: int -> int           // render id of the block's current render (-1: none)
  var nextId: int
  var loaded: bool               // the mermaid package has been imported
  var loadFails: bool            // the import fails (network, CSP)
  var tempNodes: int             // stray nodes mermaid left in document.body
  var renders: int               // ghost: number of mermaid.render calls
  var usedIds: Set[int]          // ghost: ids passed to mermaid.render

  action init = all {
    nondet m = BLOCKS.setOfMaps(Set(true, false)).oneOf()
    nondet v = BLOCKS.setOfMaps(Set(true, false)).oneOf()
    nondet s = Set(true, false).oneOf()
    nondet lf = Set(true, false).oneOf()
    all {
      isMermaid' = m,
      valid' = v,
      streaming' = s,
      phase' = BLOCKS.mapBy(_ => 0),
      view' = BLOCKS.mapBy(_ => 0),
      idOf' = BLOCKS.mapBy(_ => -1),
      nextId' = 0,
      loaded' = not(G_LAZY),
      loadFails' = lf,
      tempNodes' = 0,
      renders' = 0,
      usedIds' = Set(),
    }
  }

  // The stream ends: the message is complete (moves from StreamingMessageView to MessageHistory).
  action finishStream = all {
    streaming,
    streaming' = false,
    isMermaid' = isMermaid, valid' = valid, phase' = phase, view' = view, idOf' = idOf,
    nextId' = nextId, loaded' = loaded, loadFails' = loadFails, tempNodes' = tempNodes,
    renders' = renders, usedIds' = usedIds,
  }

  // A block starts rendering: import mermaid if needed, then call mermaid.render(id, source).
  action startRender(b: int): bool = all {
    phase.get(b) == 0,
    or { isMermaid.get(b), not(G_KIND) },
    or { not(streaming), not(G_GATE) },
    val id = if (G_FRESH) nextId else 0
    all {
      phase' = phase.set(b, 1),
      view' = view,  // the code block stays visible while loading
      idOf' = idOf.set(b, id),
      nextId' = nextId + 1,
      loaded' = true,
      renders' = renders + 1,
      usedIds' = usedIds.union(Set(id)),
      tempNodes' = if (loadFails) tempNodes else tempNodes + 1,  // mermaid adds a temp container
      isMermaid' = isMermaid, valid' = valid, streaming' = streaming, loadFails' = loadFails,
    }
  }

  // The render ends: SVG on success, fallback on a failed load or parse error.
  action endRender(b: int): bool = all {
    phase.get(b) == 1,
    val ok = valid.get(b) and isMermaid.get(b) and not(loadFails)
    val cleaned = if (G_CLEAN or loadFails) tempNodes - (if (loadFails) 0 else 1) else tempNodes
    all {
      phase' = phase.set(b, if (ok) 2 else 3),
      view' = view.set(b,
        if (ok) 2
        else if (not(G_SVG_ONLY)) 2      // mutant: mermaid's error SVG is shown
        else if (G_FALLBACK) 3 else 9),
      tempNodes' = cleaned,
      idOf' = idOf, nextId' = nextId, loaded' = loaded, renders' = renders, usedIds' = usedIds,
      isMermaid' = isMermaid, valid' = valid, streaming' = streaming, loadFails' = loadFails,
    }
  }

  // The bubble unmounts and mounts again (conversation switch, list re-render). A render still
  // running is abandoned: its temporary node is removed and its result ignored.
  action remount(b: int): bool = all {
    phase.get(b) != 0,
    val leftover = if (phase.get(b) == 1 and not(loadFails)) 1 else 0
    all {
      phase' = phase.set(b, 0),
      view' = view.set(b, 0),
      idOf' = idOf.set(b, -1),
      tempNodes' = if (G_CLEAN) tempNodes - leftover else tempNodes,
      nextId' = nextId, loaded' = loaded, renders' = renders, usedIds' = usedIds,
      isMermaid' = isMermaid, valid' = valid, streaming' = streaming, loadFails' = loadFails,
    }
  }

  action step = any {
    finishStream,
    nondet b = BLOCKS.oneOf()
    any { startRender(b), endRender(b), remount(b) },
  }

  // ---------- invariants ----------
  // FR-18.1: other code blocks are never touched.
  val inv_otherUntouched = BLOCKS.forall(b => not(isMermaid.get(b)) implies (phase.get(b) == 0 and view.get(b) == 0))
  // FR-18.5: while streaming, every block shows its source.
  val inv_noRenderWhileStreaming = streaming implies BLOCKS.forall(b => phase.get(b) == 0 and view.get(b) == 0)
  // FR-18.7: one render per id (ids never reused) and blocks in flight have distinct ids.
  val inv_uniqueIds = usedIds.size() == renders and
    BLOCKS.forall(a => BLOCKS.forall(b => (a != b and idOf.get(a) >= 0 and idOf.get(b) >= 0) implies idOf.get(a) != idOf.get(b)))
  // FR-18.7: no stray nodes once no render is in flight.
  val inv_noLeak = BLOCKS.forall(b => phase.get(b) != 1) implies tempNodes == 0
  // FR-18.4: a diagram is shown only for a successful render.
  val inv_svgOnlyFromRender = BLOCKS.forall(b => view.get(b) == 2 implies (phase.get(b) == 2 and valid.get(b) and not(loadFails)))
  // FR-18.6: a failure shows the source and an error line; the bubble never shows nothing.
  val inv_fallback = BLOCKS.forall(b => view.get(b) != 9 and (phase.get(b) == 3 implies view.get(b) == 3))
  // FR-18.3: mermaid is imported only after a diagram was needed.
  val inv_lazy = loaded implies renders > 0

  val all_inv = inv_otherUntouched and inv_noRenderWhileStreaming and inv_uniqueIds and inv_noLeak
    and inv_svgOnlyFromRender and inv_fallback and inv_lazy

  // ---------- witnesses (each should be violated, showing the state is reachable) ----------
  val w_rendered = BLOCKS.forall(b => view.get(b) != 2)
  val w_failed = BLOCKS.forall(b => view.get(b) != 3)
  val w_rerendered = renders < 2 or BLOCKS.forall(b => phase.get(b) != 2)
  val w_renderAfterStream = not(BLOCKS.exists(b => phase.get(b) == 2 and isMermaid.get(b))) or renders == 0
}
