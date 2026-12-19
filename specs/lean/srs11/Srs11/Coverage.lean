/-!
# SRS-11: content coverage (FR-1, FR-2, FR-3, FR-6, FR-8)

Decision D-1 (2026-12-19): no new page and no new section. Every change is explained
in a section the site already has, so `Section` lists only existing sections.

A finite model of the content plan in SRS-11 §5. `Capability` is every user-facing
plugin change since the website's last update (2026-12-18), plus the two things the
site must NOT advertise yet. `sections` is the traceability table of SRS-11 §5.8:
where on the site each capability is explained.

The model is a transcription of the plan, not of the built site. The built site is
checked against the same table by the website's `check:content` script (FR-7).
-/
namespace Srs11

inductive Page where
  | home | install | readme   -- readme: the plugin repo's README.md (FR-8)
  deriving DecidableEq, Repr

/-- Sections the website already has (D-1: none is added). The update notice is a
    callout inside the existing permissions step of the install guide. -/
inductive Section where
  | homeHero              -- FR-1.1
  | homeHow               -- FR-1.2
  | homeFeatures          -- FR-2
  | homeTechArchitecture  -- FR-3.1
  | homeTechAgents        -- FR-3.2
  | homeTechCodeMode      -- FR-3.3
  | homeTechChecks        -- FR-3.4
  | installSetup          -- FR-4.1
  | installPermissions    -- FR-4.2
  | installUpdateNotice   -- FR-4.3 (callout in step 5)
  | readmeAbout           -- FR-8.1 README "What is Penpot Wizard?"
  | readmeSetup           -- FR-8.2 README "Configure API Keys"
  | readmeExtending       -- FR-8.3 README "Extending the Plugin"
  deriving DecidableEq, Repr

def Section.page : Section → Page
  | .installSetup | .installPermissions | .installUpdateNotice => .install
  | .readmeAbout | .readmeSetup | .readmeExtending => .readme
  | _ => .home

inductive Status where
  | shipped   -- on main, in the plugin users get
  | blocked   -- blocked by a bug in Penpot or the plugin (export-file, SRS-10 S-7); FR-6.4: never on the site
  | planned   -- not written (skill downloads, SRS-9)
  deriving DecidableEq, Repr

inductive Capability where
  | guidedSetup          -- SRS-4
  | drawerImages         -- SRS-5 FR-1, FR-2
  | designReview         -- SRS-5 FR-3 to FR-5 (check-layout, render-preview)
  | previewInChat        -- SRS-5 FR-6
  | scriptIntent         -- SRS-5 FR-7
  | delegationGuards     -- SRS-6
  | hybridCodeMode       -- SRS-3 §16.9
  | intelligenceLevels   -- SRS-7
  | clearErrors          -- commit 92321a7
  | skills               -- SRS-8 (and the Skills tab, c7cae1b)
  | fileSkills           -- SRS-8 FR-5 (skills saved in the Penpot file)
  | pages                -- SRS-10 FR-2
  | libraryComponents    -- SRS-10 FR-3
  | designSystem         -- SRS-10 FR-4
  | tokenThemes          -- SRS-10 FR-5
  | prototyping          -- SRS-10 FR-7
  | exportImages         -- SRS-10 FR-8.1
  | generateCode         -- SRS-10 FR-8.3
  | versionsCheckpoint   -- SRS-10 FR-9
  | comments             -- SRS-10 FR-10
  | newPermissions       -- SRS-10 FR-15
  | providerData         -- what is sent to the model provider (SRS-5 FR-4, SRS-10 FR-10.7, SRS-5 FR-1); FR-2.5
  | levelCost            -- higher levels and images cost more on the user's key (SRS-7, SRS-5); FR-2.6
  | exportWholeFile      -- SRS-10 FR-8.2: blocked
  | downloadSkills       -- SRS-9: planned
  deriving DecidableEq, Repr

def Capability.status : Capability → Status
  | .exportWholeFile => .blocked
  | .downloadSkills  => .planned
  | _ => .shipped

/-- SRS-11 §5.8: where each capability is explained. -/
def Capability.sections : Capability → List Section
  | .guidedSetup        => [.installSetup, .readmeSetup]
  | .drawerImages       => [.homeFeatures, .readmeAbout]
  | .designReview       => [.homeHow, .homeFeatures, .homeTechAgents, .readmeAbout]
  | .previewInChat      => [.homeFeatures, .readmeAbout]
  | .scriptIntent       => [.homeTechCodeMode]
  | .delegationGuards   => [.homeTechAgents, .readmeExtending]
  | .hybridCodeMode     => [.homeTechCodeMode, .readmeExtending]
  | .intelligenceLevels => [.homeFeatures, .readmeAbout]
  | .clearErrors        => [.installSetup]
  | .skills             => [.homeFeatures, .homeTechArchitecture, .readmeAbout, .readmeExtending]
  | .fileSkills         => [.homeFeatures, .homeTechArchitecture, .readmeAbout]
  | .pages              => [.homeFeatures, .readmeAbout]
  | .libraryComponents  => [.homeHero, .homeFeatures, .readmeAbout]
  | .designSystem       => [.homeHero, .homeFeatures, .readmeAbout]
  | .tokenThemes        => [.homeFeatures, .readmeAbout]
  | .prototyping        => [.homeFeatures, .readmeAbout]
  | .exportImages       => [.homeFeatures, .homeTechArchitecture, .readmeAbout]
  | .generateCode       => [.homeFeatures, .readmeAbout]
  | .versionsCheckpoint => [.homeFeatures, .homeTechCodeMode, .readmeAbout]
  | .comments           => [.homeFeatures, .readmeAbout]
  | .newPermissions     => [.installPermissions, .installUpdateNotice]
  | .providerData       => [.homeFeatures, .homeTechArchitecture, .readmeAbout]
  | .levelCost          => [.homeFeatures, .installSetup, .readmeAbout, .readmeSetup]
  | .exportWholeFile    => []
  | .downloadSkills     => []

/-- FR-5 to FR-6 coverage: every shipped capability is explained somewhere. -/
theorem shipped_covered (c : Capability) :
    c.status = .shipped → c.sections ≠ [] := by
  cases c <;> decide

/-- FR-6.1 honesty: nothing that is blocked or planned is advertised. -/
theorem unshipped_not_advertised (c : Capability) :
    c.status ≠ .shipped → c.sections = [] := by
  cases c <;> decide

/-- FR-1.2: the design review step is in "How it works", where users read the flow. -/
theorem review_in_how_it_works :
    Section.homeHow ∈ Capability.designReview.sections := by decide

/-- FR-1.1: the hero names the two biggest additions (library and design systems). -/
theorem hero_names_design_systems :
    Section.homeHero ∈ Capability.libraryComponents.sections ∧
    Section.homeHero ∈ Capability.designSystem.sections := by decide

/-- FR-4.3: the permission change is explained on the install page, where users
    who see Penpot's "Update this plugin" prompt will look. -/
theorem permissions_on_install_page :
    ∃ s, s ∈ Capability.newPermissions.sections ∧ s.page = .install ∧
      s = Section.installUpdateNotice := by
  exact ⟨.installUpdateNotice, by decide, rfl, rfl⟩

/-- FR-8.1: the README feature list and the website feature cards describe the same
    capabilities: a capability is in one exactly when it is in the other. -/
theorem readme_matches_features (c : Capability) :
    (Section.readmeAbout ∈ c.sections) ↔ (Section.homeFeatures ∈ c.sections) := by
  cases c <;> decide

/-- FR-8.2: the README setup steps cover what the install page's setup step covers,
    apart from error messages (a site-only line). -/
theorem readme_setup_matches_install (c : Capability) :
    c ≠ .clearErrors →
      ((Section.readmeSetup ∈ c.sections) ↔ (Section.installSetup ∈ c.sections)) := by
  cases c <;> decide

/-- FR-2.5: the privacy facts are on the feature card and in the architecture block. -/
theorem privacy_explained :
    Section.homeFeatures ∈ Capability.providerData.sections ∧
    Section.homeTechArchitecture ∈ Capability.providerData.sections := by decide

/-- FR-2.6, FR-4.1: cost is said where levels are chosen and where setup is explained. -/
theorem cost_explained :
    Section.homeFeatures ∈ Capability.levelCost.sections ∧
    Section.installSetup ∈ Capability.levelCost.sections := by decide

end Srs11
