import Srs32.Data
import Srs32.Srgb

/-! SRS-32: the theorems about the two copies of the catalog. All by `decide`, over the finite data. -/

set_option maxRecDepth 100000

namespace Srs32

/-- The ids of SRS-8 (22), pinned by hand. -/
def originalIds : List String := [
  "ai-driven-design", "alt-history", "anti-ai-crafting", "apothecary-aesthetic", "art-deco", "bauhaus",
  "classic-minimalism", "glassmorphism", "heritage-etch", "imperfect-by-design-human-touch", "imprinted",
  "kinetic-typography", "minimalist-maximalism", "multi-device-ux", "narrative-pop", "neobrutalism",
  "new-maximalism", "organic-minimalism", "pure-steel", "swiss-style", "tactile-maximalism",
  "ultra-clean-industrial"]

/-- The ids of SRS-32 §3.1 (25), pinned by hand. -/
def newIds : List String := [
  "art-nouveau", "constructivism", "de-stijl", "mid-century-modern", "memphis", "pop-art", "psychedelic",
  "grunge", "y2k-chrome", "frutiger-aero", "vaporwave", "synthwave", "pixel-art", "terminal", "bento-grid",
  "dark-precision", "aurora-gradient", "neumorphism", "material-expressive", "risograph", "isometric",
  "duotone", "japandi", "dark-academia", "cottagecore"]

/-- The catalog has exactly the listed ids: nothing missing, nothing else. -/
def sameIds (ids expected : List String) : Bool :=
  ids.length == expected.length && expected.all ids.contains && ids.all expected.contains

def complete (s : Style) : Bool :=
  s.texts.length == 8 && s.texts.all (fun t => t.1 > 0) && !s.fonts.isEmpty && !s.palettes.isEmpty

def twoPalettesOfFive (s : Style) : Bool :=
  s.palettes.length ≥ 2 &&
    s.palettes.all (fun p => p.colors.length == 5 && p.colors.all (· < 0x1000000))

def readable (s : Style) : Bool :=
  s.palettes.all (fun p => contrastAtLeast7 (p.colors.getD 0 0) (p.colors.getD 1 0))

def newStyles : List Style := skill.filter (fun s => newIds.contains s.id)

/-- FR-1.1 -/
theorem count47 : skill.length = 47 := by decide
/-- FR-1.1 -/
theorem ids_nodup : (skill.map (·.id)).Nodup := by decide
/-- FR-1.1: the 22 of SRS-8 and the 25 of §3.1. -/
theorem ids_exact : sameIds (skill.map (·.id)) (originalIds ++ newIds) = true := by decide
/-- FR-2.1: the database holds the same styles, with the same palettes, fonts, icons and text digests. -/
theorem skill_eq_rag : skill = rag := by decide
/-- FR-2.4: the catalog record lists every style with its definition, intent and keywords. -/
theorem index_matches : ragIndex = skill.map (fun s => ⟨s.id, s.title, s.texts.take 3⟩) := by decide
/-- FR-1.2, FR-2.1: every style has every part. -/
theorem sections_complete : skill.all complete = true := by decide
/-- FR-1.4 -/
theorem new_palettes : newStyles.length = 25 ∧ newStyles.all twoPalettesOfFive = true := by decide
/-- FR-1.4: text on background at least 7:1, for the 25 new styles. -/
theorem new_contrast : newStyles.all readable = true := by decide
/-- FR-1.5 (icons only) -/
theorem icons_known : skill.all (fun s => s.icons.all iconCatalog.contains) = true := by decide

end Srs32
