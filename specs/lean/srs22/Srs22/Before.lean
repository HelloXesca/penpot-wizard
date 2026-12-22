-- SRS-22 formal model, part 3: the live site as measured on 2026-12-21 (§2 of srs-22.md).
-- Each theorem shows that today's site breaks a property that `Site.lean` / `Facts.lean`
-- prove for the plan, so those properties are not vacuous.
import Srs22.Site
import Srs22.Facts

namespace Srs22.Before

open Srs22

/-- Measured sitemap.xml: home with a trailing slash, no /feedback, no compare page. -/
def sitemap : List Url :=
  [⟨.home, .trailing⟩, url .install, url .authors, url .guardrails, url .rule]

/-- Measured canonical of the home page: `https://aipenpotwizard.app` (no slash). -/
def homeCanonical : Url := url .home

/-- Measured: install, authors and feedback override `openGraph` partially, so they lose
og:image, og:type and og:site_name, and keep the home page's twitter:title. -/
def ogComplete : Route → Bool
  | .install | .authors | .feedback => false
  | _ => true

def llmsLinks : List Route := []   -- /llms.txt returns 404

/-- Measured: the one-liner differs per surface (meta description, JSON-LD description,
GitHub "About", plugin manifest). Represented by distinct tags. -/
inductive Line | metaD | jsonLdD | github | manifest
  deriving DecidableEq, Repr

def lineOf : Surface → Line
  | .githubAbout => .github
  | .manifest => .manifest
  | .jsonLd => .jsonLdD
  | _ => .metaD

theorem feedback_missing : url .feedback ∉ sitemap := by decide

theorem home_url_forms_disagree : homeCanonical ∉ sitemap := by decide

theorem social_incomplete : ∃ r : Route, r.indexable = true ∧ ogComplete r = false :=
  ⟨.install, rfl, rfl⟩

theorem no_llms : Route.home ∉ llmsLinks := by decide

theorem lines_disagree : lineOf .githubAbout ≠ lineOf .homeLead := by decide

/-- Today's sitemap fails the plan's `sitemap_complete`. -/
theorem fails_sitemap_complete : ¬ (∀ r : Route, r.indexable = true → url r ∈ sitemap) := by
  intro h; exact feedback_missing (h .feedback rfl)

end Srs22.Before
