8da3ebe PASS

- Current task: the one review of Editors #30 (lane 3, the rule hooks and three skills), reviewer Fable 5.2, medium, fresh.
- Last commit: judged head 8da3ebe (base `main` dd57f49); this file written 2026-12-15 20:15 UTC (`date`).
- Next step: the builder cherry-picks this file with the McThayDT committer; nothing to fix.
- Open decisions: none.

# Verdicts from audit files, unit D: implementation audit 1 (Editors #30)

Read from `main` (dd57f49): `REVIEW.md`, `CLAUDE.md`, the `review` skill. Then the body, its criteria, `## Reaches` and
the diff `origin/main...8da3ebe` (two commits, 4239ec2 and 8da3ebe, ten files). Editors has no feature map and no
screen yet. Graphify: Editors is not indexed, so callers were read from the code with grep.

0 Important, 1 Nit, 0 Pre-existing.

## The port against Framework 5bdd393

Blob hashes from `git rev-parse <commit>:<file>` in both clones:

| File | Editors `main` = Framework c5a9657 | Editors 8da3ebe = Framework 5bdd393 |
| --- | --- | --- |
| `.claude/hooks/rules.mjs` | 2cdc094 both | 3a849eb both |
| `.claude/hooks/rules.test.ts` | dd934cb both | c69a59e both |
| `.claude/hooks/kit-match.mjs` | 596b306 both | aa489f4 both |
| `.claude/hooks/kit-match.test.ts` | 8ea78a4 both | 0053512 both |

The five files that differ between the repos (`rules.json`, `differences.json`, and the `review`, `release` and
`staged-path` skills) were checked by diffing the two diffs (`git diff c5a9657 5bdd393` against
`git diff origin/main 8da3ebe`): every added and removed line is the same; only the blob ids, the hunk positions and
the context lines around the `differences.json` hunks differ. So the port is Framework's line for line, and nothing of
Editors' own was touched:

- `rules.json`: only `prFlow.verdictPaths` is added. `flakyCap.featurePaths` keeps `apps/**`; `previewLink` is unchanged.
- `differences.json`: Framework's six new entries, the P1 `rules.mjs` entry without the old `newestVerdict` lines and the
  P1 `release` entry with the long hooks line as it now reads. Editors' own entries and its `watching` entry are not in
  the diff. `kit-match` passes, so nothing is unlisted and no listed line matches nothing.
- Skills: The verdict line and The same reviewer rechecks (`review`), the hooks line and the lane 2/3 gate line
  (`release`), stage 4's last cell (`staged-path`). No skill, `CLAUDE.md` or `REVIEW.md` line tells anyone to post a PASS
  line (grep for "post" beside PASS and "verdict comment": no hit).
- Second commit: `docs/superpowers/owner-rules.md` only, the 11:28 and 11:46 UTC lines in time order.
  `history.md` has no "Posting a reviewer's pass line" entry (grep), so leaving it alone is right.

## Criteria

| # | Result | Evidence |
| --- | --- | --- |
| 1 to 10, two I1 | PASS | `bun test ./.claude/hooks/rules.test.ts -t "verdicts from audit files"`: 13 pass, 0 fail at 8da3ebe |
| 11 | PASS | `rules.test.ts` is Framework's byte for byte, whose diff only adds lines (162 added, 0 removed); full run 133 pass |
| 12 | PASS | the three skill diffs equal Framework's; rules-length runs inside the 133 |
| 13 | open | true only at the merge: no comment on #30 (`comments: 0`), this file is the verdict |
| P7 | PASS | `kit-match.test.ts` P7 test in the 133 |
| Port | PASS | the table above |

## Each guard, taken out

Run here at 8da3ebe: `rules.mjs` edited in the working tree one guard at a time, the describe block run, the file
restored (`git status` clean after).

| Guard removed | Result |
| --- | --- |
| Fork (`p.isCrossRepository !== false`) | test 7 red, 12 pass 1 fail |
| Author (name and email) | test 8 red, 12 pass 1 fail |
| Audit-only commit (`changed.every`) | both I1 tests red, 11 pass 2 fail |
| Range (`<main>..<head>`) | test 6 red, 12 pass 1 fail |
| `verdictPaths` filter on the file list | nothing red, 13 pass (the Nit below) |

The builder's red-before list (nine red on `main`'s hook code) was not rerun; the guard runs above show the same tests
fail by themselves.

## Reaches

Every caller is listed. `gateChecks`: lines 558, 563 (bash), 708 (api), 722, 726 (GitHub tools). `readPr`: `gateChecks`
and line 360 (`previewLinkEdit`, off here). `fileVerdicts`: `newestVerdict` only, read by `prFlow` and `planAudit`.
`rulesProblems`: `checkRepo` (line 143) and its test. The tests listed ran: 133 pass, 0 fail across 5 files (83.9 s here).

## Checks run here at 8da3ebe

- `pnpm install --frozen-lockfile`, then `bun test ./.claude/hooks/`: 133 pass, 0 fail, 752 expects.
- `pnpm lint`: clean. `bun check`: no type errors.
- Commits: both authored and committed by McThayDT, each with a `Checked:` line, no Claude lines. Body ends
  `Requested by **McThayDT**`. No live-state file on the branch.

## CI at 8da3ebe (run 49636165568, read 2026-12-15 20:15 UTC)

`rules` success, `checks (test)` success, `checks (check)` success, `checks (lint)` success, `commit-authors` success,
`gate` success (it sat queued about 3 minutes for a runner). Six jobs, none red.

## Edge cases

- Leaving mid-request: no screen or request exists; for the hook, an audit file missing or deleted gives no verdict
  (test 9, ran). PASS.
- Slow or failed network: `readPr` falling back to REST and a head repository that is gone are test 7's cases (ran).
  PASS.
- The smallest phone: Editors has no screen and the diff holds none. Nothing to run.
- WebKit: the same; CI has no browser job in this repo.

## Findings

UNIT: `.claude/hooks/rules.mjs`, `fileVerdicts`. TAG: Nit. REQUIREMENT: "A check is a test that fails by itself."
REASON: the `verdictPaths` filter on the file list has no test of its own. EVIDENCE: with the filter removed the block
still runs 13 pass, because the audit-only guard refuses the same files. EXPECTED: one test that goes red without it.
FIX: upstream in the kit (it is kit code word for word, the same in Framework), then taken with the next kit update;
nothing to change in this pull request. The body already says this.
