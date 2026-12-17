**6eaa5f4 PASS**

- Task: one review of the owner-approved speed-up rules, the same text in Framework #252 (c21a5ff), Examples #104 (7d6318c), Editors #32 (d6dba68), Site #185 (634031a).
- Last commit: this audit file (recheck).
- Next step: none; the builder cherry-picks this file, then ready and auto-merge.
- Open decisions: none (8 px is the coordinator's call for "a few pixels").

Reviewer: Opus 5.5, medium. Written 2026-12-17 01:26 UTC. No plan audit (owner's KEEP CI FIXES LIGHT rule).

## What was approved

Coordinator, 01:15 UTC 12-17: "raise the PR limit to 6, give small fixes one review with no critic, allow **a few pixels** of tolerance on mockup checks, and have me decide small calls and tell you afterward". Owner, 01:15:48 UTC: "all, but 10a; we do that later".

## What I checked

- The four diffs, line by line: the changed lines of `CLAUDE.md`, `REVIEW.md`, `visual-check` and `owner-rules.md` are byte-identical in all four repos (one md5 over the +/- lines: 934d9505).
- `CLAUDE.md` Settings "Pull requests open: 6", branches 7 (main plus six: the arithmetic of the approved 6, not a new ask). The `openPrs` hook reads the number with `/Pull requests open: (\d+)/` (`.claude/hooks/rules.mjs` `ownerRules`), so the hook keeps working and now refuses at 6.
- Loop step 7 "A small fix gets no critic." Critics exist only in the Gauntlet loop; the lane's review stays. The owner-rules line defines a small fix. Matches the approval; nothing else loosened.
- "The coordinator makes small, undoable calls itself and tells the owner after." Sits after "Rules and hooks changes need the owner's yes each time", so it does not reach rules or hooks changes; the owner-rules line keeps direction, tools, dependencies and spend with the owner. Matches the approval.
- Tests, run at each head: Framework `bun test ./.claude/hooks/rules-length.test.ts ./.claude/hooks/kit-match.test.ts ./.claude/hooks/rules.test.ts` 124 pass, 0 fail; Examples, Editors, Site `rules-length` + `kit-match` 41 pass, 0 fail each.
- CI at each head (read 01:26 UTC): Examples, Editors, Site all green; Framework green except browser pieces 1-10 still running.
- PR bodies: attribution lines first, preview link, lane 3, criteria, Reaches, last line "Requested by **McThayDT**" in Framework #252.

## Findings

### I1, Important: 20 px is more than the "few pixels" the owner approved

- UNIT: `REVIEW.md` picture line, `visual-check` "Reviews in batches", `owner-rules.md` 2026-12-17 line, `differences.json` entries; all four repos.
- REQUIREMENT: `CLAUDE.md` "Rules and hooks changes need the owner's yes each time"; "never weaken a criterion" (Limits).
- REASON: the owner said yes to "a few pixels of tolerance". The PRs write 20 px, a number nobody put to the owner (builder thread, 01:21 UTC: chosen while writing). Today's mockup pins compare within 4 px (Framework #250), so 20 px is five times looser, and on a 360 px phone it is about one touch button's quarter. It also eases the owner's 12-16 18:22 UTC "Yes, always block" further than they agreed.
- EVIDENCE: coordinator message cmsg_01UBCuETUjmCL43V6ULyY9sNX73JHFSbgcUconsx5YwKfn (01:15:09 UTC) "allow a few pixels of tolerance"; diff `differs past 20 px only where the owner OK'd`, `A thing 20 px or less off its mockup`.
- EXPECTED: the number in the rules is one the owner said yes to. The rewrap clause alone already unblocks #250 (a title that wraps differently).
- FIX: either put the number to the owner as one decision card (for example 8 px recommended, or 20 px), or set it to a small number the coordinator's "few pixels" covers and say so to the owner. Then change only the number in the four files named above, in all four repos, the same text. Recheck reads only that diff.

### N1, Nit: the rewrap allowance is only in `visual-check` and owner-rules

`REVIEW.md` says "differs past 20 px only where the owner OK'd" with no rewrap; a title that wraps onto one more line can push what sits below it past the tolerance, so `REVIEW.md` would block what `visual-check` calls a nit. The owner-rules line settles it ("words that wrap onto one line more or fewer and stay whole is a nit"). Fold "or a rewrap" into the `REVIEW.md` line if a row has room when the file is next touched.

### N2, Nit: "rewrapped" in `visual-check` is broader than the owner-rules line

`visual-check` says any rewrap is a nit; owner-rules narrows it to one line more or fewer, words staying whole. Owner-rules is loaded by every session, so no harm today; match the words when the file is next touched.

## Recheck at 6eaa5f4

Old line 1: `**d6dba68 FAIL: 1 important**`.

- I1 fixed. The fix commit changes only the number, 20 px -> 8 px, in `REVIEW.md`, `visual-check`, `differences.json` and the 2026-12-17 owner-rules line, which now also records 8 px as the coordinator's call (01:27 UTC) for the owner's "a few pixels". 8 px sits within "a few pixels", one of the two fixes the finding named. Nothing else in the diff.
- The fix diff is byte-identical in all four repos (one md5 over its +/- lines: 43afefb2).
- `bun test ./.claude/hooks/rules-length.test.ts ./.claude/hooks/kit-match.test.ts` at 6eaa5f4: 41 pass, 0 fail.
- N1 and N2 stay nits for the next touch.
