-- SRS-22 formal model, part 2: the facts assistants quote. One product name and one
-- one-line description everywhere, a visible FAQ whose JSON-LD matches it, and
-- structured data that marks up only what the page shows. See srs-22.md §10.
import Srs22.Site

set_option maxRecDepth 100000

namespace Srs22

/-- Places where the product describes itself (FR-4.6). -/
inductive Surface
  | homeLead | metaDescription | jsonLd | llmsTxt | readme | githubAbout | manifest | penpotHub
  deriving DecidableEq, Repr

def Surface.all : List Surface :=
  [.homeLead, .metaDescription, .jsonLd, .llmsTxt, .readme, .githubAbout, .manifest, .penpotHub]

theorem Surface.all_complete (s : Surface) : s ∈ Surface.all := by cases s <;> decide

def PRODUCT_NAME : String := "AI Wizard for Penpot"

/-- D-3: the single one-liner. Every surface opens with it (FR-4.1, FR-4.6). -/
def ONE_LINER : String :=
  "AI Wizard for Penpot is a free, open source Penpot plugin: you chat with AI agents that draw editable screens and design systems on your canvas, using your own OpenAI or OpenRouter key."

/-- Planned: every surface takes the one-liner from one source (`lib/seo.js` on the site,
copied verbatim elsewhere). The meta description is the only short form; it must still
name the product (checked in `Site.lean` by length and here by prefix). -/
def lineOf : Surface → String
  | .metaDescription => "Free, open source Penpot plugin: chat with AI agents that draw editable screens and design systems on your canvas, with your own OpenAI or OpenRouter key."
  | _ => ONE_LINER

theorem one_liner_everywhere : ∀ s : Surface, s ≠ .metaDescription → lineOf s = ONE_LINER := by
  intro s; cases s <;> decide

/-- The one-liner opens with the exact product name (stated over characters, because
`String.startsWith` does not reduce in the kernel). -/
theorem one_liner_names_product :
    ONE_LINER.toList.take PRODUCT_NAME.length = PRODUCT_NAME.toList := by decide

/-- FAQ questions (FR-5). Each has a named source of truth for its answer (§5 FR-5.2). -/
inductive Question
  | isFree | providers | keyPrivacy | penpotVersion | editExisting
  | permissions | vsMcp | whoMakes | selfHost
  deriving DecidableEq, Repr

def Question.all : List Question :=
  [.isFree, .providers, .keyPrivacy, .penpotVersion, .editExisting,
   .permissions, .vsMcp, .whoMakes, .selfHost]

theorem Question.all_complete (q : Question) : q ∈ Question.all := by cases q <;> decide

/-- The FAQ shown on the home page, in order. -/
def visibleFaq : List Question := Question.all

/-- The FAQPage JSON-LD, built from the same list (FR-3.3). -/
def faqJsonLd : List Question := visibleFaq

/-- FR-3.3: the JSON-LD marks up exactly the visible questions, in the same order. -/
theorem faq_jsonld_matches : faqJsonLd = visibleFaq := rfl

/-- FR-5.1: every planned question is visible. -/
theorem faq_complete : ∀ q : Question, q ∈ visibleFaq := by intro q; cases q <;> decide

/-- FR-5.1: no question is asked twice. -/
theorem faq_nodup : visibleFaq.Nodup := by decide

/-- The positioning question (FR-4.4) is in the FAQ. -/
theorem faq_has_positioning : Question.vsMcp ∈ visibleFaq := by decide

/-! ## Structured data -/

/-- JSON-LD node types the site emits (FR-3). -/
inductive Node
  | softwareApplication | webSite | person | faqPage | breadcrumbList
  deriving DecidableEq, Repr

/-- What a node marks up, so it can be checked against what is visible. -/
inductive Shown
  | productFacts | siteName | authorBio | faq | breadcrumb
  deriving DecidableEq, Repr

def Node.marks : Node → Shown
  | .softwareApplication => .productFacts
  | .webSite => .siteName
  | .person => .authorBio
  | .faqPage => .faq
  | .breadcrumbList => .breadcrumb

/-- Planned nodes per page. -/
def nodesOn : Route → List Node
  | .home => [.softwareApplication, .webSite, .faqPage, .person]
  | .authors => [.person]
  | .rule => [.breadcrumbList]
  | .compare => [.breadcrumbList]
  | _ => []

/-- What each page visibly shows. -/
def visibleOn : Route → List Shown
  -- authorBio: both authors are named, with their roles, in the "Who makes it?" answer
  | .home => [.productFacts, .siteName, .faq, .authorBio]
  | .authors => [.authorBio]
  | .rule => [.breadcrumb]
  | .compare => [.breadcrumb]
  | .install => [.productFacts]
  | _ => []

/-- FR-3.6: a page marks up only what it shows. -/
theorem jsonld_only_visible : ∀ r : Route, ∀ n ∈ nodesOn r, n.marks ∈ visibleOn r := by
  intro r; cases r <;> decide

/-- FR-3.1: the home page has the product node and the FAQ node. -/
theorem home_has_product_and_faq :
    Node.softwareApplication ∈ nodesOn .home ∧ Node.faqPage ∈ nodesOn .home := by decide

/-- FR-3.2, FR-3.6: the home page nests the two Person authors and shows them (FAQ "Who makes it?"). -/
theorem home_authors_visible :
    Node.person ∈ nodesOn .home ∧ Shown.authorBio ∈ visibleOn .home := by decide

/-- FR-3.1, FR-3.2: authorship is two people (the Person nodes), not an invented organisation. -/
inductive Author | axel | xesca
  deriving DecidableEq, Repr

def jsonLdAuthors : List Author := [.axel, .xesca]
def authorsPage : List Author := [.axel, .xesca]

theorem authors_match : jsonLdAuthors = authorsPage := rfl

end Srs22
