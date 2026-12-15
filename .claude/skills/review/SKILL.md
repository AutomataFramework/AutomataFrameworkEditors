---
name: review
description: Use when a plan or a finished change needs its review, when a review's findings need fixing, or at a slice's end-to-end walk.
---

# Review

Reviews find problems and change nothing but their own audit file. The implementer fixes them; a program or the reviewer checks each fix.

## Checks and reviews

- A check is a test that fails by itself, written from the brief's acceptance criteria before the work starts. A review (a model or a person reading the work) finds what no check encodes: missing requirements, confusing screens, wrong assumptions. Use both.
- **One reviewer.** A lane 2 or 3 pull request gets one fresh reviewer (Settings names its model). It reads `REVIEW.md` and the feature map, read from `main`, never from the pull request being judged, then the acceptance criteria, `## Reaches` and the diff at a named commit. It checks with Graphify that every changed exported symbol's callers are in `## Reaches` and that the tests listed ran; a caller left out is Important. The feature map (`docs/superpowers/features.md`, one line per journey with its test) is the review and walk rubric, and a test fails when a journey on it has no test.
- **The verdict line.** Line 1 of the reviewer's audit file is the commit it examined, then PASS or FAIL in capitals: `abc1234 PASS` or `abc1234 FAIL: 2 important`. Markup may wrap it (`**abc1234 PASS**`), but nothing else comes first. The reviewer commits that file alone; the builder cherry-picks it and the hooks read line 1. Nobody posts it.
- **Tags.** Each finding is **Important** (it breaks a criterion, a standing rule or a test), **Nit** (noted in the pull request and fixed when that file is next touched) or **Pre-existing** (a bug that was there before, queued and built without asking). Only Important blocks.
- A changed or deleted test, golden or `verify` step is named in the body with why; read those first.
- **The same reviewer rechecks.** After the fixes, the builder messages the same reviewer, which reads only the fix diff, rewrites line 1 of its audit file and adds a `## Recheck at <sha>` section holding the old line. A clean merge of `main` keeps the PASS. After three failing rounds on one finding the coordinator reassesses.
- **Edge cases and CI** are checked as `REVIEW.md` says, before any PASS.
- Files: `docs/superpowers/audits/<date>-<topic>-<cycle>-plan-audit.md` and `...-implementation-audit.md`; `<cycle>` counts rounds, so two audits never share a name. Plan audits and the lane 3 review start with this prompt:

Audit all of your work for completeness, consistency, cohesion, and harmony, both within itself and relative to the spec and relative to the codebase. Assume nothing. Verify everything. Investigate any incomplete implementations or incomplete integrations. Do your best work.

## Side by side

- Reviews that do not need each other's output (the slice-end walk and the design round) run at the same time, each in its own session with one lens.

## End-to-end walk

It is the first step of every slice's end (see "Slice end" in `staged-path`).

- A fresh session runs it, never one that built the slice: builders skip the steps a stranger trips on.
- It walks every journey the slice added or changed, start to finish, the way a real person would: real taps, clicks, keys and typing in the running app, on the preview or in a cloud container, at the sizes the slice affects.
- Passing tests are not a walk. The walk uses the feature map as its list of journeys, and it runs a keyboard-only walk and a gamepad-only walk on every change to input, where the product takes that input. It looks twice (`visual-check`).
- It writes `docs/superpowers/audits/<date>-<slice>-e2e-walk.md`, naming the commit it walked, one line per step: journey, step, PASS or FAIL, evidence. Each FAIL is Important, and the walk reruns on failed and touched journeys until every step passes.
- It uses test accounts, payments and phone numbers. A step that would spend real money, send a real message or write real data waits for its standing permission. The owner's walk starts only when every step passes.

## One finding is one unit

UNIT: the file or piece. TAG: Important, Nit or Pre-existing. REQUIREMENT: the brief, the plan, a standing rule or a check it breaks. REASON: what is wrong, in one line. EVIDENCE: the failing check or the line. EXPECTED: what should happen instead. FIX: the bounded change, and the only files it may touch.

## The fix round

- The implementer fixes every Important finding; one that needs the owner's choice goes to them as a card. A fix never grows past its scope, and is done when its check passes.

## Lessons

A confirmed failure gets a regression test first. When no test can catch it, a lesson goes under "Lessons" in `REVIEW.md` (a diff can show it) or in `docs/superpowers/history.md`:

ACCEPTED: a pull request sat green and unmerged for hours because the wake that says CI is done never came. DERIVED: watch CI in the foreground. TRIGGER: a session that waits on CI. LOOK FOR: it never ends its turn only to wait. LANDS IN: the plan's brief when its trigger matches.

A miss seen in two pull requests that a diff can show becomes a hook, through the slice's rule-change pull request.
