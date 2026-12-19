/-!
# SRS-13: links, images and badges (FR-1, FR-4, FR-5, FR-13)

Every relative link and image in `README.md` and `CONTRIBUTING.md` must point at a
file that is in the repo after the change. The model is parameterised by the open
decisions, so the theorems hold whichever way they are decided:

* `docsWritten` (D-1): the eight guides under `docs/` are written, or the links go.
* `gifRecorded` (D-4): the demo GIF exists, or the README shows the fallback image.
* `ciExists` (out of scope, §4.2): a GitHub Actions workflow exists, or no CI badge.

`exists_` is a transcription of the repo by hand (R-3); `scripts/checkReadme.js`
(FR-16) checks the real files.
-/
namespace Srs13

/-- Paths the old or new README / CONTRIBUTING link to. -/
inductive RepoPath where
  -- the eight guides the old README links to; none exists on 2026-12-19
  | docArchitecture | docAgents | docTools | docRags
  | docPluginComm | docShapes | docPaths | docDevelopment
  | srs8              -- `.gluecharm/docs/srs/srs-8.md`: internal, FR-1.6
  | contributingMd    -- new (FR-13.2)
  | readmeMd          -- linked back from CONTRIBUTING.md
  | claudeMd          -- the SRS-plus-model rule, linked from CONTRIBUTING.md "How we work"
  | licenseFile
  -- images copied to `.github/assets/readme/` (FR-17)
  | wordmarkDark | wordmarkLight | ogCard | demoGif
  | penpotLogo | penpotLogoLight  -- the Penpot logo after "AI Wizard for", as on the website header
  | featureArt        -- the nine feature SVGs, one value: `Content.lean` checks them per card
  | galleryArt        -- the four gallery JPEGs
  deriving DecidableEq, Repr

/-- What is in the repo after SRS-13 is implemented, given the decisions. -/
def exists_ (docsWritten gifRecorded : Bool) : RepoPath → Bool
  | .docArchitecture | .docAgents | .docTools | .docRags
  | .docPluginComm | .docShapes | .docPaths | .docDevelopment => docsWritten
  | .srs8 => true              -- it exists, but is not linked (FR-1.6)
  | .demoGif => gifRecorded
  | _ => true

/-- What exists today, before the change. -/
def existsBefore : RepoPath → Bool
  | .docArchitecture | .docAgents | .docTools | .docRags
  | .docPluginComm | .docShapes | .docPaths | .docDevelopment => false
  | .contributingMd => false
  | .wordmarkDark | .wordmarkLight | .ogCard | .demoGif
  | .penpotLogo | .penpotLogoLight
  | .featureArt | .galleryArt => false
  | _ => true

def guides : List RepoPath :=
  [.docArchitecture, .docAgents, .docTools, .docRags,
   .docPluginComm, .docShapes, .docPaths, .docDevelopment]

/-- Relative links in today's README (checked with grep on 2026-12-19). -/
def oldReadmeLinks : List RepoPath := guides

/-- FR-1.1: relative links and images of the new README. -/
def readmeLinks (gifRecorded : Bool) : List RepoPath :=
  [.wordmarkDark, .wordmarkLight, .penpotLogo, .penpotLogoLight] ++
  (if gifRecorded then [.demoGif] else [.ogCard]) ++
  [.featureArt, .galleryArt, .contributingMd, .licenseFile]

/-- FR-13.2: relative links of CONTRIBUTING.md. The guides are linked only if written. -/
def contributingLinks (docsWritten : Bool) : List RepoPath :=
  [.readmeMd] ++ (if docsWritten then guides else []) ++ [.claudeMd, .licenseFile]

/-- §1: the bug. Today's README links files that do not exist. -/
theorem old_readme_had_dead_links : ∃ p ∈ oldReadmeLinks, existsBefore p = false :=
  ⟨.docArchitecture, by decide, rfl⟩

theorem old_readme_all_links_dead : ∀ p ∈ oldReadmeLinks, existsBefore p = false := by
  decide

/-- FR-1.1, AC-1: every relative link and image in the new README resolves,
    whichever way D-1 and D-4 are decided. -/
theorem readme_links_resolve :
    ∀ d g : Bool, ∀ p ∈ readmeLinks g, exists_ d g p = true := by decide

/-- FR-13.2: every relative link in CONTRIBUTING.md resolves. -/
theorem contributing_links_resolve :
    ∀ d g : Bool, ∀ p ∈ contributingLinks d, exists_ d g p = true := by decide

/-- FR-1.6: the README links no internal SRS document. -/
theorem no_internal_links : ∀ g : Bool, RepoPath.srs8 ∉ readmeLinks g := by decide

/-- FR-13.3: the guides are linked from CONTRIBUTING.md only, never from the README. -/
theorem guides_not_in_readme : ∀ g : Bool, ∀ p ∈ guides, p ∉ readmeLinks g := by decide

/-- FR-5.2: there is always a picture under the hero: the GIF or the fallback. -/
theorem demo_slot_filled :
    ∀ g : Bool, RepoPath.demoGif ∈ readmeLinks g ∨ RepoPath.ogCard ∈ readmeLinks g := by
  decide

/-- FR-4.2: the wordmark and the Penpot logo are linked in both versions, for light and dark GitHub themes. -/
theorem both_themes : ∀ g : Bool,
    RepoPath.wordmarkDark ∈ readmeLinks g ∧ RepoPath.wordmarkLight ∈ readmeLinks g ∧
    RepoPath.penpotLogo ∈ readmeLinks g ∧ RepoPath.penpotLogoLight ∈ readmeLinks g := by
  decide

/-! ## Badges (FR-4.3) -/

inductive BadgeSource where
  | static      -- a shields.io badge with fixed text
  | workflow    -- needs `.github/workflows/*.yml`
  | release     -- needs a GitHub release
  deriving DecidableEq, Repr

inductive Badge where
  | license | penpotPlugin | byok | providers | tests | version
  deriving DecidableEq, Repr

def Badge.source : Badge → BadgeSource
  | .tests => .workflow
  | .version => .release
  | _ => .static

def sourceExists (ciExists releaseExists : Bool) : BadgeSource → Bool
  | .static => true
  | .workflow => ciExists
  | .release => releaseExists

/-- FR-4.3: badges shown, given what exists. -/
def badges (ciExists releaseExists : Bool) : List Badge :=
  [.license, .penpotPlugin, .byok, .providers] ++
  (if ciExists then [.tests] else []) ++
  (if releaseExists then [.version] else [])

/-- FR-4.3: no badge points at something that does not exist (no "build: unknown"). -/
theorem badges_honest :
    ∀ c r : Bool, ∀ b ∈ badges c r, sourceExists c r b.source = true := by decide

/-- On 2026-12-19 there is no `.github/` and no release: four static badges. -/
theorem badges_today : badges false false = [.license, .penpotPlugin, .byok, .providers] :=
  rfl

end Srs13
