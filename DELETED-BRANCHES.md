# Deleted remote branches

On 2026-12-20 we deleted 13 branches from `origin` (`github.com/HelloXesca/penpot-wizard`). Before each deletion we checked that all of the branch's code was already in `main`. After the cleanup, `main` is the only branch on the remote.

## Branches

| Branch | Last commit (full SHA) | Author | Date | How it reached `main` |
|---|---|---|---|---|
| `feat/srs-12-selection-context` | `c5f01e22193528784b2fb66ab420ccb345938656` | Xesca Alabart | 2026-12-19 | Merged |
| `feat/srs-14-session-cost` | `942ce890ae2b4b029a1e2c60fcbbceec7eb00db2` | Xesca Alabart | 2026-12-20 | Merged |
| `feat/srs-15-beauty-linter` | `635bce1af60801ee18175f39b55adba056467919` | Xesca Alabart | 2026-12-20 | Merged |
| `feat/srs-17-visual-quality` | `0229d500e44e96ac055736f7d60d3a81744e60c3` | Xesca Alabart | 2026-12-20 | Merged |
| `feat/srs-18-mermaid-chat` | `1085b549631664899d86a505733c23e3bc5693a0` | Xesca Alabart | 2026-12-20 | Merged |
| `feat/srs-19-file-hierarchy` | `10e192bd2030375d28439a42547de469065eaf19` | Xesca Alabart | 2026-12-20 | Merged |
| `feature/agent-to-create-agents` | `d5c93a80a90a14e6f030f25fda3c6db42c995621` | Axel | 2026-03-08 | Merged |
| `feature/agents-as-tools` | `d5c93a80a90a14e6f030f25fda3c6db42c995621` | Axel | 2026-03-08 | Merged |
| `feature/define-new-agents-tree` | `1528e9a2345a8644ef4187bfa86bc77b13dba6dd` | Axel | 2026-02-17 | Merged |
| `improve-rag-tools` | `cebbd1b16585268497058e96129a6ddaec6477ed` | Axel | 2026-02-17 | Merged (PR #8) |
| `three-levels-agent` | `0aaba6378508494262a29bc9fe74ef828b6141c7` | Axel | 2025-10-24 | Merged |
| `three-levels-agent-xesca-design` | `f729cd8507de36695f2d6f4af452af257d7c7622` | Axel | 2025-10-27 | Merged |
| `docs/srs-8-skill-system` | `a28a2175a5ded7cb61a814347d93c1b79067e8c4` | Xesca Alabart | 2026-12-19 | Squash-merged as `118d788` |

"Merged" means the branch's last commit is in the history of `main`.

`docs/srs-8-skill-system` is the exception. Its two commits, `c036072` and `a28a217`, are not in the history of `main`. Together they make exactly the same change as squash commit `118d788` ("feat: skill system (SRS-8) with eight built-in skills"), which is in `main`.

## How to recover a branch

Push the last commit back to the remote under the branch's old name:

```sh
git fetch origin
git push origin <full-sha>:refs/heads/<branch-name>
```

For example:

```sh
git push origin c5f01e22193528784b2fb66ab420ccb345938656:refs/heads/feat/srs-12-selection-context
```

Recovering a merged branch always works, because its commit is part of `main`.

Recovering `docs/srs-8-skill-system` is different, because commit `a28a217` is not part of `main`. GitHub may garbage-collect unreachable commits, so only a local clone that still has the commit can push it back. Its code is not lost either way: all of it is in `main` through `118d788`.
