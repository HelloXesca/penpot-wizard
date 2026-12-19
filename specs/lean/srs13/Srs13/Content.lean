import Srs13.Layout
/-!
# SRS-13: feature list, troubleshooting split and naming (FR-2, FR-7, FR-14)

`websiteCards` is the order of the "What you get" cards in `penpot-ai-wizard/app/page.jsx`
(SRS-11 FR-2), transcribed by hand on 2026-12-19 (R-3).
-/
namespace Srs13

/-- The nine website feature cards, each with its illustration file. -/
inductive Card where
  | designSystem | review | levels | skills | agents
  | codeMode | safeUndo | export | privacy
  deriving DecidableEq, Repr

def Card.art : Card → String
  | .designSystem => "feature-tokens-components.svg"
  | .review       => "feature-review.svg"
  | .levels       => "feature-levels.svg"
  | .skills       => "feature-skills.svg"
  | .agents       => "feature-agents.svg"
  | .codeMode     => "feature-code-mode.svg"
  | .safeUndo     => "feature-safe-undo.svg"
  | .export       => "feature-export.svg"
  | .privacy      => "feature-privacy-byok.svg"

def websiteCards : List Card :=
  [.designSystem, .review, .levels, .skills, .agents, .codeMode, .safeUndo, .export, .privacy]

/-- FR-7.1: the README feature grid, row by row (2 columns, so 5 rows; the last has one card). -/
def readmeGrid : List (List Card) :=
  [[.designSystem, .review], [.levels, .skills], [.agents, .codeMode],
   [.safeUndo, .export], [.privacy]]

/-- Files copied to `.github/assets/readme/` (FR-17.1). -/
def copiedArt : List String :=
  ["feature-tokens-components.svg", "feature-review.svg", "feature-levels.svg",
   "feature-skills.svg", "feature-agents.svg", "feature-code-mode.svg",
   "feature-safe-undo.svg", "feature-export.svg", "feature-privacy-byok.svg"]

/-- FR-7.1, keeps SRS-11 FR-8.1: same cards as the website, same order. -/
theorem features_match_website : readmeGrid.flatten = websiteCards := rfl

/-- FR-7.2: at most two cards per row. -/
theorem grid_two_columns : ∀ row ∈ readmeGrid, row.length ≤ 2 := by decide

/-- FR-7.3, FR-17.1: every card's picture is one of the copied files. -/
theorem every_card_has_art : ∀ c ∈ websiteCards, c.art ∈ copiedArt := by decide

/-- Every card is in the grid; `Card` cannot grow without the grid growing. -/
theorem grid_complete (c : Card) : c ∈ readmeGrid.flatten := by cases c <;> decide

/-! ## Troubleshooting (FR-14) -/

inductive Row where
  | requestFails         -- wrong key, no credit, model not available
  | noFileAfterDownload  -- reopen and allow the new permissions
  | streamingStops
  | updatePrompt         -- new row: Penpot asks again for permissions (SRS-10 FR-15.2)
  | toolNotAvailable     -- `toolIds`
  | ragEmpty             -- `.zip` in `public/`
  | pathError            -- path commands
  | pluginNotLoading     -- rebuild `dist/`
  deriving DecidableEq, Repr

/-- Who can act on the fix. -/
def Row.audience : Row → Audience
  | .requestFails | .noFileAfterDownload | .streamingStops | .updatePrompt => .user
  | _ => .contributor

def allRows : List Row :=
  [.requestFails, .noFileAfterDownload, .streamingStops, .updatePrompt,
   .toolNotAvailable, .ragEmpty, .pathError, .pluginNotLoading]

def readmeRows : List Row :=
  [.requestFails, .noFileAfterDownload, .streamingStops, .updatePrompt]

def contributingRows : List Row :=
  [.pluginNotLoading, .toolNotAvailable, .ragEmpty, .pathError]

theorem allRows_complete (r : Row) : r ∈ allRows := by cases r <;> decide

/-- FR-14.1: the README has only rows a user can act on. -/
theorem readme_rows_for_users : ∀ r ∈ readmeRows, r.audience = .user := by decide

/-- FR-14.2: CONTRIBUTING.md has only developer rows. -/
theorem contributing_rows_for_devs : ∀ r ∈ contributingRows, r.audience = .contributor := by
  decide

/-- FR-14.3: no row is lost and none is in both places. -/
theorem rows_partitioned :
    ∀ r ∈ allRows, (r ∈ readmeRows) ≠ (r ∈ contributingRows) := by decide

/-! ## Name (FR-2) -/

inductive Place where
  | readmeTitle | manifestName | websiteTitle | repoDescription | contributingTitle
  deriving DecidableEq, Repr

/-- FR-2.1: the product name used in each place after the change.
    (Before: README "Penpot Wizard", manifest and website "AI Wizard for Penpot".) -/
def nameAt : Place → String
  | _ => "AI Wizard for Penpot"

def nameBefore : Place → String
  | .readmeTitle | .contributingTitle => "Penpot Wizard"
  | .repoDescription => "(none: 'AI-powered browser agent for Penpot design automation')"
  | _ => "AI Wizard for Penpot"

theorem name_consistent (p q : Place) : nameAt p = nameAt q := rfl

theorem name_was_inconsistent : nameBefore .readmeTitle ≠ nameBefore .manifestName := by decide

end Srs13
