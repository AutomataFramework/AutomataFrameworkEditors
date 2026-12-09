# Editors "Tests: none yet": implementation audit 1 (Editors #27)

- Current task: the one review of Editors #27 (lane 3, `CLAUDE.md`), reviewer Fable 5.2, medium, fresh.
- Last commit: judged head 2fd1693 (base `main` 5524c47); this file written 2026-12-09 02:24 UTC (`date`).
- Next step: the owner's yes on the rule change; nothing to fix.
- Open decisions: the owner's yes (a card is open); it rides with Framework #174, which has its own audit.

**2fd1693 PASS**

Read from `main` (5524c47): `REVIEW.md`, `CLAUDE.md`, the `review` skill. Then the body, its criteria, `## Reaches`
and the diff `origin/main...2fd1693`: one line of `CLAUDE.md`, "Tests: `bun test`" to "Tests: `none yet`".
Graphify: Editors is not indexed; the diff holds no code.

## What was checked, and how

| Check | Result |
|---|---|
| The diff | one line, nothing else in the file moves (criterion 1) |
| Plain `bun test` in the checkout (Bun 1.4.4) | exit 1, "0 test files matching": the old line named a command that fails |
| Kit match and rules length (criterion 2) | CI `checks (test)` and `rules` at 2fd1693, success; `ci.yml` line 46 still runs `bun test ./.claude/hooks/` with no `tests/` folder |
| Other readers of the line | `verify` line 20 already says plain `bun test` takes over once `tests/` exists; `rules.mjs` does not read this line (body's Reaches, confirmed by search) |
| The owner's word | card 2026-12-08 20:54 UTC, "Fold into step 5's retro" (Framework `owner-rules.md`) |
| Commit | 1, by McThayDT, with a `Checked:` line, no co-author or session line |
| Body | attribution lines first, criteria, `## Reaches`, last line "Requested by **McThayDT**"; no preview link, as owner card D1 (2026-12-08 15:35 UTC) allows until Editors has a screen |

## CI at 2fd1693 (every job ended)

gate, checks (test), checks (check), checks (lint), rules, commit-authors: all success.

## Edge cases

- Leaving mid-request, slow or failed network, the smallest phone, WebKit: Editors has no screen and no request, and
  this change is one line of a rules file; nothing can run for them. CI's six jobs above ran at 2fd1693, success. PASS.

## Findings

### N1

- UNIT: `.claude/skills/this-repo/SKILL.md` line 31 (untouched). TAG: Nit.
- REASON: it still says "`pnpm lint`, `bun check` and `bun test` have nothing to check yet and say so"; plain
  `bun test` does not say so, it exits 1.
- EXPECTED: the line names `bun test ./.claude/hooks/`, or drops `bun test`. FIX: that line, when the file is next touched.
