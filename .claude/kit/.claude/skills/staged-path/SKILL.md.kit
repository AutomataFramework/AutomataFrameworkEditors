---
name: staged-path
description: Use when work is uncertain, waits on a decision or other work, or is lane 3; when starting, tracking or handing off a session; or at a slice's end.
---

# The staged path

- **When.** Stage the work when the outcome or the approach is uncertain, when it waits on an open decision or on other work, or when it is lane 3; never for size alone.
- **Can this runtime start sessions?** Before the first stage, the coordinator checks starting, messaging, choosing a model for and archiving sessions. A missing one changes only what needs it: without messaging, sessions report through committed files; with no way to start an isolated reviewer, it asks the owner to start one.
- **Superpowers.** Its skills run the steps below (brainstorming, writing-plans, executing-plans); where they differ from these rules, these rules win. Verification in `build` replaces its testing skills, and a final review it asks for is the one review (`review`).
- **Splitting.** Split by what a mistake costs, not by folder: one unit, one input, one output, one lane. Each unit is a row in the plan: its name, the units it waits on, the files it owns, its output and its check. A unit waits on another when it reads its output or they touch the same file, interface or schema; the rest run side by side up to the writer limit. A step with one right answer (merge, rank, dedupe, compare) is plain code, not a model.
- **One working brief, one implementation pull request.** On the staged path the brief is the spec: the outcome, the acceptance criteria, the boundaries the owner approves and the plan, in one document. The spec merges on green once its plan audit passes, and the build starts from `main`. Execution, the review and the fixes share one branch and one pull request. A merged spec records a decision; it does not make one: the build waits only for the open product decisions it lists.
- **Edge cases.** Every spec, plan audit and implementation audit has an `## Edge cases` section on the four in `build`'s quality bar. Reading the code against the spec settles none of them: a test or a run does.

| # | Stage | Who | Writes |
|---|---|---|---|
| 1 | Spec | A spec session the coordinator starts, with the owner (superpowers brainstorming); a plan session adds the plan when the approach is not obvious (superpowers writing-plans) | `docs/superpowers/specs/<date>-<topic>-design.md` |
| 2 | Plan audit | A fresh audit session, `review` skill, for every plan; the same auditor rechecks what changed | `docs/superpowers/audits/<date>-<topic>-<cycle>-plan-audit.md` |
| 3 | Execution | The implementer: one work session (superpowers executing-plans) | the code |
| 4 | Review | One fresh reviewer, `review` skill (lane 2 and 3) | its verdict line, and for lane 3 `docs/superpowers/audits/<date>-<topic>-<cycle>-implementation-audit.md` |
| 5 | Fixes | The implementer, in the same session; the same reviewer rechecks | the code |
| 6 | Owner's review | The owner approves the finished result | notes for the next spec |

- **Writing.** One writer per branch at a time; the reviewer reads a named commit and commits only its audit file. The coordinator is the only writer of `progress.md`, `history.md`, `queue.md` and `owner-rules.md` (if the coordinator cannot write to the repo, the implementer writes them for it and says so in the commit); a live-state file is written only by its session, and a flaky-test record by the session that saw it. The tracking document in the implementation prompt is the plan's own checklist.
- **The coordinator** is one long-lived, always-on session that needs no prompting. Every wake is an event (an owner message, a card's answer, a thread's report, a pull request event, the pulse); it acts on each and ends its turn, and never polls inside a turn. It reads `docs/superpowers/queue.md` on every wake and, whenever a writer place is free, starts the next item whose wait is met; when an item waits on the owner, the next independent item starts; when a slice's items are done, the slice end starts by itself. It names each unit's lane and archives each session when its job is done (an implementer after its merge). It never counts toward the session limit.
- **The advisor** gives a short second opinion on a big call: the risks, what is missing, a recommendation. It never changes files, starts only for specs, plans and roadmap changes, and does not reopen the owner's decisions.
- **Pilot first.** A run that fans out many sessions tries a small slice of the work first and reports its usage before it fans out.
- **Flakes.** One standing flake-fixer thread owns the flaky list, oldest first. When it starts on a list, it runs each open flake 20 times: one that always passes closes with its runs named, and the rest are fixed or deleted (`build`).
- **Slices.** Every new slice is built with the Gauntlet loop (`gauntlet`). All builder work ships as one pull request.
- **Slice end.** Every slice, the first one included, closes in this order: a fresh end-to-end walk, one design round, the screens page once, the owner's own walk, and last the retrospective. The walk is in `review`; the design round and the screens page are in `visual-check`.
- **Retrospective.** The last stage of every slice, the first one included. A fresh thread reviews every loop the slice ran (build and fix rounds, reviews, the walk, the design round, CI waits, flakes), turns each lesson into a test where it can, and proposes the rest as one rule-change pull request for the owner. It tests the reviewer on the bugs that got past it (each miss found after a merge, replayed against the reviewer's prompt), tidies project memory (merges duplicates, drops what the repo already records), and prunes rules, lessons and tests at each retrospective, as Prune under Verification in `build` says. The next slice starts once that pull request is open, or nothing was learned.
- **Handoff.** Every stage reads the files its prompt names, normally the spec, the audits so far, `owner-rules.md` and `progress.md`; the plan also reads the lessons in `REVIEW.md` and `history.md` and carries those whose trigger its work matches. Its last step is to commit and push. The execution session starts with this prompt, and uses it again for the fixes:

```
Use superpowers:executing-plans to carry out the plan, and develop by these instructions.

Now implement precisely as planned, in full.

Implementation Requirements:

- Write elegant, minimal, modular code.
- Adhere strictly to existing code patterns, conventions, and best practices.
- Keep comments brief, and only where the code doesn't explain itself: say why, not what.
- As you implement each step:
  - Update the markdown tracking document and overall progress percentage dynamically.
```

- **Reporting.** Workers report to the coordinator through messages, or committed files when messaging is unavailable: the task as understood at the start; meaningful milestones and their evidence; material decisions; deviations and their reasons; blockers; and completion. An access refusal is never worked around. The session that merges reports each merge and each stop listed in `release`.
