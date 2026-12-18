// SRS-3: run-script lifecycle. Covers FR-1.4, FR-4.2, FR-4.3, FR-4.5, FR-5.1, FR-5.2,
// FR-7.3, C-5 (AC-4, AC-5, AC-6, AC-8, AC-9).
module srs3_code_mode {
  val MAX_CALLS = 5          // bounded stand-in for the 500-call default
  val MAX_SCRIPTS = 3

  var phase: str             // idle | running | done | failed | aborted | timeout | classic_fallback
  var hostCalls: int
  var createdLedger: int     // shape IDs the host tracked for this script
  var createdShapes: int     // shapes actually created in the design
  var undoOpen: bool
  var undoSteps: int         // undo entries produced across all scripts
  var scripts: int
  var reportedOps: int       // ops reported to the model in the final result

  action init = all {
    phase' = "idle", hostCalls' = 0, createdLedger' = 0, createdShapes' = 0,
    undoOpen' = false, undoSteps' = 0, scripts' = 0, reportedOps' = 0,
  }

  // FR-5.1: start opens exactly one undo block. FR-7.3: init may fail -> classic mode.
  action start = all {
    scripts < MAX_SCRIPTS,
    phase == "idle" or phase == "done" or phase == "failed" or phase == "aborted" or phase == "timeout",
    any {
      all { phase' = "running", undoOpen' = true, scripts' = scripts + 1,
            hostCalls' = 0, createdLedger' = 0, createdShapes' = 0, reportedOps' = 0, undoSteps' = undoSteps },
      all { phase' = "classic_fallback", undoOpen' = false, scripts' = scripts,
            hostCalls' = 0, createdLedger' = 0, createdShapes' = 0, reportedOps' = 0, undoSteps' = undoSteps },
    }
  }

  // FR-4.2: host calls are capped; a creating call also records its ID in the ledger
  action hostCall = all {
    phase == "running",
    hostCalls < MAX_CALLS,
    nondet creates = Set(true, false).oneOf()
    all {
      hostCalls' = hostCalls + 1,
      createdShapes' = if (creates) createdShapes + 1 else createdShapes,
      createdLedger' = if (creates) createdLedger + 1 else createdLedger,
    },
    phase' = phase, undoOpen' = undoOpen, undoSteps' = undoSteps, scripts' = scripts, reportedOps' = reportedOps,
  }

  // every way out of "running" closes the undo block exactly once (FR-5.2) and reports ops (FR-1.4)
  action finishAs(target: str): bool = all {
    phase == "running",
    phase' = target,
    undoOpen' = false,
    undoSteps' = undoSteps + 1,
    reportedOps' = hostCalls,
    hostCalls' = hostCalls, createdLedger' = createdLedger, createdShapes' = createdShapes, scripts' = scripts,
  }
  action done_ = finishAs("done")
  action failScript = finishAs("failed")
  action abort = finishAs("aborted")        // FR-4.5 user cancel
  action timeout = finishAs("timeout")      // FR-4.3 interrupt
  // FR-4.2: exceeding the call cap terminates the script
  action capExceeded = all { hostCalls == MAX_CALLS, finishAs("failed") }

  action step = any { start, hostCall, done_, failScript, abort, timeout, capExceeded }

  val capRespected      = hostCalls <= MAX_CALLS                                   // FR-4.2
  val runningHasUndo    = (phase == "running") == undoOpen                         // FR-5.1/5.2
  val oneUndoPerScript  = undoSteps <= scripts and (undoSteps == scripts or phase == "running" or phase == "classic_fallback")
  val ledgerComplete    = createdLedger == createdShapes                           // C-5
  val failureReportsOps = (phase == "failed" or phase == "aborted" or phase == "timeout")
                          implies reportedOps == hostCalls                         // FR-1.4 / AC-6 / AC-8
  val fallbackIsClean   = phase == "classic_fallback" implies (not(undoOpen) and hostCalls == 0)  // FR-7.3
  val all_inv = capRespected and runningHasUndo and oneUndoPerScript and ledgerComplete
                and failureReportsOps and fallbackIsClean
}
