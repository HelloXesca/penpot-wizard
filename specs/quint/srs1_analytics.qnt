// SRS-1: Vercel Web Analytics. Covers FR-3.1, FR-3.2, FR-3.3, NFR-2.1 (AC-3, AC-7).
// Abstraction: <Analytics /> is always mounted (src/App.jsx). Whether an event is
// delivered depends only on the runtime environment, as the library behaves.
module srs1_analytics {
  var env: str          // "dev" | "prod"
  var host: str         // "vercel" | "other"
  var eventsDelivered: int
  var cookiesSet: int
  var appWorks: bool    // UI, navigation, Penpot connection

  action init = all {
    nondet e = Set("dev", "prod").oneOf()
    nondet h = Set("vercel", "other").oneOf()
    all { env' = e, host' = h },
    eventsDelivered' = 0,
    cookiesSet' = 0,
    appWorks' = true,
  }

  action navigate = all {
    eventsDelivered' = if (env == "prod" and host == "vercel") eventsDelivered + 1 else eventsDelivered,
    cookiesSet' = cookiesSet,
    appWorks' = true,   // analytics failure must never break the app
    env' = env,
    host' = host,
  }
  action step = navigate

  // FR-3.1
  val noEventsInDev = env == "dev" implies eventsDelivered == 0
  // FR-3.3 / AC-7
  val noEventsOffVercel = host == "other" implies eventsDelivered == 0
  // FR-3.3: app fully functional everywhere
  val appAlwaysWorks = appWorks
  // NFR-2.1
  val cookieFree = cookiesSet == 0
  val all_inv = noEventsInDev and noEventsOffVercel and appAlwaysWorks and cookieFree

  // FR-3.2 witness: this is EXPECTED to be violated (analytics can be active in prod on Vercel).
  // Run with --invariant=witnessNeverActive and expect a counterexample.
  val witnessNeverActive = eventsDelivered == 0
}
