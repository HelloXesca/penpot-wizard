-- SRS-11 formal model: the website content plan covers every shipped plugin change,
-- advertises nothing that is not shipped, and lists the same permissions as the manifest.
-- Build: `lake build` in specs/lean/srs11. See .gluecharm/docs/srs/srs-11.md §10.
import Srs11.Coverage
import Srs11.Permissions
