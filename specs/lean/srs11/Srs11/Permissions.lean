/-!
# SRS-11: install page permissions (FR-4.2, FR-4.3)

`manifest` is `public/manifest.json` of the plugin as of commit e504910 (transcribed).
`installList` is the list the install page must show (FR-4.2). `updateNotice` is the
list the "Update this plugin" notice must name (FR-4.3): what SRS-10 FR-15.1 added.
A change to the real manifest must be made here too; FR-7.2 catches drift in the
built site.
-/
namespace Srs11

inductive Permission where
  | contentRead | contentWrite | libraryRead | libraryWrite | userRead
  | allowLocalstorage | commentRead | commentWrite | allowDownloads
  deriving DecidableEq, Repr

def Permission.all : List Permission :=
  [.contentRead, .contentWrite, .libraryRead, .libraryWrite, .userRead,
   .allowLocalstorage, .commentRead, .commentWrite, .allowDownloads]

theorem Permission.all_complete (p : Permission) : p ∈ Permission.all := by
  cases p <;> decide

/-- Before SRS-10: what the install page shows today. -/
def manifestBefore : List Permission :=
  [.contentRead, .contentWrite, .libraryRead, .libraryWrite, .userRead, .allowLocalstorage]

/-- After SRS-10 (public/manifest.json at e504910). -/
def manifest : List Permission := Permission.all

/-- FR-4.2: the plain-language list on the install page, one entry per permission. -/
def installList : List Permission :=
  [.contentRead, .contentWrite, .libraryRead, .libraryWrite, .userRead,
   .allowLocalstorage, .commentRead, .commentWrite, .allowDownloads]

/-- FR-4.3: the permissions the update notice names. -/
def updateNotice : List Permission := [.commentRead, .commentWrite, .allowDownloads]

/-- FR-4.2: the install page lists exactly the manifest's permissions. -/
theorem install_matches_manifest (p : Permission) :
    p ∈ installList ↔ p ∈ manifest := by
  cases p <;> decide

/-- FR-4.2: no permission is listed twice. -/
theorem install_no_duplicates : installList.Nodup := by decide

/-- FR-4.3: the notice names exactly the permissions SRS-10 added. -/
theorem notice_is_the_diff (p : Permission) :
    p ∈ updateNotice ↔ (p ∈ manifest ∧ p ∉ manifestBefore) := by
  cases p <;> decide

/-- The bug SRS-11 fixes: today's install page (manifestBefore) misses permissions. -/
theorem old_page_was_incomplete : ∃ p, p ∈ manifest ∧ p ∉ manifestBefore :=
  ⟨.commentRead, by decide, by decide⟩

end Srs11
