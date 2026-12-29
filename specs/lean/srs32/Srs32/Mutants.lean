import Srs32.Catalog

/-! SRS-32: broken catalogs that the predicates of `Catalog.lean` must reject. -/

set_option maxRecDepth 100000

namespace Srs32

/-- #595959 on white is just above 7:1, #5A5A5A just below. -/
theorem contrast_boundary :
    contrastAtLeast7 0xFFFFFF 0x595959 = true ∧ contrastAtLeast7 0xFFFFFF 0x5A5A5A = false := by decide

theorem duplicate_id_rejected : ¬ ((skill ++ skill.take 1).map (·.id)).Nodup := by decide

theorem missing_id_rejected : sameIds ((skill.drop 1).map (·.id)) (originalIds ++ newIds) = false := by decide

theorem extra_id_rejected :
    sameIds ("one-more" :: skill.map (·.id)) (originalIds ++ newIds) = false := by decide

/-- One changed color in the first palette of the first style. -/
def oneColorChanged : List Style :=
  match skill with
  | s :: rest =>
    match s.palettes with
    | p :: ps => { s with palettes := { p with colors := 0 :: p.colors.drop 1 } :: ps } :: rest
    | [] => rest
  | [] => []

theorem changed_color_rejected : oneColorChanged ≠ rag := by decide

theorem changed_index_rejected :
    ragIndex.drop 1 ≠ skill.map (fun s => ⟨s.id, s.title, s.texts.take 3⟩) := by decide

def badStyle : Style :=
  { id := "bad", title := "Bad", fonts := ["Inter"], icons := ["no-such-library"], texts := [],
    palettes := [⟨"Four", [0xFFFFFF, 0x777777, 0, 0]⟩] }

theorem bad_style_rejected :
    twoPalettesOfFive badStyle = false ∧ readable badStyle = false ∧ complete badStyle = false ∧
      badStyle.icons.all iconCatalog.contains = false := by decide

end Srs32
