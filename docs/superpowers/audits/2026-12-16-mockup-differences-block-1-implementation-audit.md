**ab06c0f PASS**

- Task: the one review of the lane 3 rule "a difference from an approved mockup blocks a merge" (Framework #245, Examples #99, Editors #31, Site #183).
- Last commit: this audit file only, on `claude/project-thread-9t2hg0` from `main`.
- Next step: none for the reviewer; the builder cherry-picks this file and the merge follows the lane.
- Open decisions: none. N1 to N4 are notes; O1 and O2 are owed elsewhere.

# Review: mockup differences block a merge, round 1

Reviewer: Opus 5.5, medium. Lane 3 (rules: `REVIEW.md`, `.claude/kit/differences.json`). Heads judged, branch
`claude/project-thread-jo6820` in each repo, each against its `origin/main`:

- Framework #245: `040231e3316718db48650b73cd38cf095f9b47bb` (builder commit `3d34f0e` plus the plan audit file).
- Examples #99: `12f61cd` (builder commits `acb70a3`, `a4c9225` plus the plan audit file).
- Editors #31: `ab06c0f` (builder commits `5fbd30e`, `8d868c6` plus the plan audit file).
- Site #183: `e3da3c7` (builder commits `4ae9ce0`, `b11cd3f` plus the plan audit file).

Written 2026-12-16 18:45 UTC. The owner's word for this exact change: card 2026-12-16 18:22 UTC, "Should any
difference from an approved mockup block a merge?": "Yes, always block". The plan audit
(`2026-12-16-mockup-differences-block-1-plan-audit.md`, `3d34f0e PASS`) is on each head.

## How it was checked

- Read the brief (`/mnt/project-files/step-10c-slice-end/mockup-rule-brief.md`), `CLAUDE.md` and `REVIEW.md` of each
  repo from `main`, the `review`, `visual-check`, `staged-path` and `gauntlet` skills, and `.claude/hooks/rules.mjs`
  (the `pictures` and `prFlow` checks) and `kit-match.test.ts`.
- `git diff origin/main...origin/claude/project-thread-jo6820` in each repo: three files each, `REVIEW.md` (one line
  replaced), `.claude/kit/differences.json` (one entry added), `docs/superpowers/owner-rules.md` (one line added), plus
  the plan audit file. The `REVIEW.md` line, the `differences.json` entry and the owner-rules line are byte-for-byte the
  same in all four repos.
- Ran `bun test ./.claude/hooks/kit-match.test.ts ./.claude/hooks/rules-length.test.ts` at the builder heads
  (`3d34f0e`, `a4c9225`, `8d868c6`, `b11cd3f`): 41 pass, 0 fail in each. The heads since add only the plan audit file,
  which neither test reads. `kit-match` reports a `drops` line no kit line uses as stale (test lines 41-42), so the
  dropped kit line is checked, not ignored.
- Commits: every commit on each branch is authored and committed by McThayDT; no Claude attribution lines in any
  message; each builder commit has a `Checked:` line naming the two hook tests.
- Graphify: not used; the change is rules and docs only, which Graphify does not index. No code, test or export moved.

## Acceptance criteria (each PR body)

1. **The mockup line replaces the old picture line, nothing else in `REVIEW.md` changes: PASS** in all four. The diff
   is one `-`/`+` pair on line 27.
2. **`differences.json` lists the add and the drop, the card as reason; kit-match passes: PASS.** The reason names the
   card and says "Kit issue: goes upstream to mcthaydt/claude-md-kit", as the brief asked.
3. **`REVIEW.md` within 60 rows; rules-length passes: PASS.** The new line is exactly 120 characters, one row. Rows by
   `grep -c ""`: Framework 50 lines, Examples 41, Editors 39, Site 39 (rows at 120 columns are what the test counts;
   it passes).
4. **`owner-rules.md` gains one dated line for the 18:22 UTC card and no other: PASS** in all four.
5. **The same `REVIEW.md` line is in all four repos: PASS.**

## Does the folded line carry the owner's card?

Yes. `REVIEW.md` Tags make breaking a Standing rule Important, and Important blocks the merge, so a changed picture that
differs from its approved mockup where the owner did not OK it blocks until fixed or OK'd: the card's words. "Board by
board" names the exact check the step 10c miss lacked. The card's "every design round" is carried by the owner-rules
line, which every session loads, and by `REVIEW.md` itself, which design-round reviewers read (`review`).

Nothing the dropped line held is lost: the owner's approval of every changed picture stays in `visual-check` (line 15,
"Every changed picture waits for the owner on the screens page before merge") and is enforced by the `pictures` check
in `rules.mjs` (lines 438-442 in Framework), which refuses a merge whose pictures have no `Approved screens` line for
the PR and head. Same hook in all four repos.

## Edge cases

Rules and docs only: no screen, request or network path changes, so none of `build`'s cases can happen in this diff.

- Leaving mid-request: cannot happen, no code changed. PASS (not applicable).
- Slow or failed network: cannot happen, no code changed. PASS (not applicable).
- Smallest phone: no screen changed. PASS (not applicable).
- WebKit: no screen changed. PASS (not applicable); Framework's browser pieces 1-10 ran green at `040231e`.

## CI at the judged heads (every job ended; none failed)

- Framework `040231e`: commit-authors, plan, rules, private-names, typecheck, lint, budgets, test, build, browser 1-10
  of 10, browser-all, gate, preview: all success. (The earlier run at `3d34f0e` was cancelled by the newer push, not
  failed.)
- Examples `12f61cd`: commit-authors, plan, rules, checks, static, games, ruken, preview, gate: all success.
- Editors `ab06c0f`: commit-authors, rules, checks (lint), checks (check), checks (test), gate: all success.
- Site `e3da3c7`: commit-authors, plan, rules, quick check, quick build, quick journeys, quick gate, preview: success;
  the docs-only matrix job skipped by design.

## Findings

No Important findings.

**N1. Nit.** UNIT: `REVIEW.md` Standing rules, all four repos. REASON: read alone, the folded line no longer says that a
changed picture with no approved mockup needs the owner's OK; that duty now lives only in `visual-check` and the
`pictures` hook. EVIDENCE: old line "A changed picture has the owner's approval"; new line speaks only of differences
from a mockup. EXPECTED: a reviewer reading only `REVIEW.md` still sees both duties. FIX: none needed now (the hook
enforces it); worth one word in the kit's upstream text, e.g. "...differs only where the owner OK'd, and the owner
approved it (`visual-check`)", if the kit has the room.

**N2. Nit.** UNIT: `visual-check` line 30 (all four repos). REASON: "No pixel designs and no approval of the look before
the build. A built screen that differs from it is a defect unless the pull request names the reason" sits beside the
owner's MOCKUP FIRST rule (2026-12-08) and this card; a pull request naming a reason no longer excuses a difference
from an approved mockup. Pre-existing for the first sentence. FIX: a skill edit needs its own owner yes; send it with
the upstream kit PR (O1).

**N3. Nit.** UNIT: the plan audit file on the Examples, Editors and Site heads. REASON: its line 1 names `3d34f0e`, a
Framework commit, so it never covers those heads; harmless, since this file's verdict names each head.

**N4. Nit.** UNIT: Framework `docs/superpowers/owner-rules.md`. REASON: this PR and branch
`claude/project-thread-s4blun` both append after the 10:52 UTC line, so whichever merges second has a one-line textual
conflict at the end of the file. FIX: keep both lines in time order when merging `main` in.

## Owed, not in these PRs

- **O1.** The kit PR to mcthaydt/claude-md-kit carrying the line (owner rule "kit issues go upstream", 2026-12-08),
  plus N2 if the owner says yes.
- **O2.** The coordinator quotes this Standing rule in every critic and design-round brief that touches a screen with
  an approved mockup (the plan audit's N2).
