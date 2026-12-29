/-! SRS-32: the shape of the design styles catalog, as the skill files and the RAG database hold it. -/

namespace Srs32

structure Palette where
  name : String
  /-- Colors as `0xRRGGBB`: background, text, then accents. -/
  colors : List Nat
  deriving DecidableEq, Repr

structure Style where
  id : String
  title : String
  fonts : List String
  icons : List String
  palettes : List Palette
  /-- (length, first 64 bits of sha256) of definition, intentAndUse, keywords, rules, families,
  layout, imagery and accessibility. -/
  texts : List (Nat × Nat)
  deriving DecidableEq, Repr

/-- One entry of the `styles-index:catalog` record. -/
structure Entry where
  id : String
  title : String
  texts : List (Nat × Nat)
  deriving DecidableEq, Repr

end Srs32
