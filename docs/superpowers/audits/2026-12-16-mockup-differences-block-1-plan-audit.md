8d868c6 PASS
Task: plan audit of the "mockup differences block a merge" rule (Framework #245 body "## Plan", same change in Examples #99, Editors #31, Site #183).
Last commit: heads judged Framework 3d34f0e, Examples a4c9225, Editors 8d868c6, Site b11cd3f (branch claude/project-thread-jo6820 in each).
Next step: none for the auditor; the PRs go on to their one review.
Open decisions: none; N1 and N2 are notes for the coordinator's briefs, not blockers.

# Plan audit 1: mockup differences block a merge

Auditor: Opus 5.5, medium. Heads examined: Framework `3d34f0e`, Examples `a4c9225`, Editors `8d868c6`, Site `b11cd3f`,
each against its `origin/main`. Read: the brief (`/mnt/project-files/step-10c-slice-end/mockup-rule-brief.md`), the
four diffs, `REVIEW.md` at the head, the `visual-check`, `review`, `gauntlet` and `staged-path` skills, and
`.claude/hooks/rules.mjs` + `rules.json` (the `pictures` check). Graphify not used: rules and docs only, no code.

Question asked: the brief offered a new Standing rules line, folded into the picture line only if the file would pass
its 60-row limit. The builder folded it in all four repos. Does the folded line still enforce the owner's card
("Yes, always block": a screen that differs from the approved mockup fails until fixed or the owner OKs it; REVIEW.md
in all four repos and every design round)?

## Verdict: PASS, the fold still enforces the rule

1. **It blocks.** `REVIEW.md` Tags: "Important: breaks a criterion, a standing rule or a test. Blocks the merge." The
   new line is a Standing rule, so a changed picture that differs from its mockup where the owner did not OK it is
   Important and blocks. That is the card's "fails until fixed or you OK the change".
2. **"Picture" covers every changed screen.** `visual-check` "Approved pictures": there is an approved picture of
   every screen at the 3 matrix sizes, and CI compares every screen the change reaches with it; a pixel change fails CI.
   So a screen that changes is a changed picture; the fold loses nothing against the brief's "A changed screen" wording.
3. **Nothing the dropped line held is lost.** The old line asked for the owner's approval of every changed picture.
   That duty still stands in `visual-check` (line 15: every changed picture waits for the owner; approval is a line under
   "Approved screens" in `history.md`) and is enforced by the `pictures` hook (`rules.mjs` 438-442, mode `enforce`,
   `tests/golden/**`, same in all four `rules.json`), which refuses the merge without that line. The new line adds the
   mockup comparison on top; it does not replace the approval.
4. **Board by board, at review time.** "shot beside its approved mockup board by board" names the exact check the
   step 10c miss lacked (no shot held beside board 2). Reviewers read `REVIEW.md` from `main` (`review` skill).
5. **Design rounds and critics.** The card says "every design round" too. The owner-rules line, which every session
   loads (CLAUDE.md), says every review, critic's check and design round shoots the screen beside the mockup and that a
   difference is Important. A design round's fresh reviewer also reads `REVIEW.md` (`review`). Covered.
6. **Same text in all four repos**, one `differences.json` entry each (add + drop, card named as the reason, marked as a
   kit issue for upstream), one owner-rules line each, nothing else changed. Within the brief's scope.
7. **Checks ran.** `bun test ./.claude/hooks/kit-match.test.ts ./.claude/hooks/rules-length.test.ts` at each head:
   41 pass, 0 fail in Framework, Examples, Editors and Site (run by this auditor, 2026-12-16).

## Notes (none block)

- **N1. Where the OK lives.** The line says "where the owner OK'd"; the owner-rules line says "approved in writing". A
  reviewer should cite the written OK (card, message or `Approved screens` line) in the audit; an OK it cannot point to
  counts as none. Bounded fix if wanted: the coordinator says so in review briefs; no file change needed now.
- **N2. Briefs.** `visual-check`'s design round paragraph and `gauntlet`'s critic text do not name the mockup. Today the
  owner-rules line carries it. The coordinator should quote the Standing rule in every design round and critic brief
  that touches a screen with an approved mockup. A skill line would be a separate rules change needing the owner's yes.
- **N3. No mockup.** A changed screen with no approved mockup is untouched by the new line; the owner's approval of the
  picture (point 3) still governs it. Consistent with the card, which speaks only of approved mockups.
- **Owed, not here:** the kit PR to mcthaydt/claude-md-kit (owner rule "kit issues go upstream", 2026-12-08), listed in
  `differences.json` and the PR body.
