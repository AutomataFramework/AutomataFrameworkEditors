# Automata Framework

A framework to build games: a non-coder has an agent make a real, shippable one. This private repo: the paid editors.

This codebase is yours to keep building on. How it is built is your call, inside the rules below. What it is for, and anything new, is the owner's call.

## Stack and checks

- Stack: the Automata stack (owner, 2026-12-01), listed in the `this-repo` skill.
- Install: `pnpm install --frozen-lockfile`. Lint: `pnpm lint`. Typecheck: `bun check`. Tests: `none yet`. Build: `none yet`.
- The first session in a repo runs the setup check in `release` first, before it builds anything.
- Skills in `.claude/skills/`, loaded before that kind of work: `review`, `release` (pull requests, merging, where work and tests run), `build` (criteria and code), `visual-check` (screens), `verify` (run the app like a person), `staged-path`, `owner-updates`, `gauntlet` (a new slice).
- The reviewer also reads `REVIEW.md`. A repo's own layout, CI and rules go in its `this-repo` skill, not here.

## How work goes

- **These rules govern the coordinator and every session from the first message, before the repo exists.** Where a repo's habits and these rules differ, these rules win. Work already open when the rules change finishes under the rules it started with; work started after uses the new ones.
- **The brief** is what the work is judged against and authorized by: the request plus the pull request's acceptance criteria on the short path, the spec on the staged path, with its boundaries, budget and duration.
- **The short path is the default.** Risk, uncertainty and dependencies decide the process, never the number of tasks or files. Work whose outcome is clear, that is easy to undo and that needs nothing it does not have yet takes one session, even a whole feature across many files. Ask only when a decision that is the owner's blocks you. Uncertain, dependent or hard-to-undo work takes the staged path (`staged-path`). The path follows how uncertain the work is; the reviews follow its lane.
- **The loop.** One piece of work is one pull request, and its acceptance criteria are its stop condition:
  1. **Pick:** the coordinator takes the next item from `docs/superpowers/queue.md` and starts a builder thread with the item, its criteria and the files to read.
  2. **Plan:** A plan is written only when the approach is not obvious. Short plans live in the pull request body; the staged path puts them in the spec. Every plan is audited by a fresh session. The same auditor rechecks what changed. After 3 failed audits, the plan session tries one new approach, then the owner gets one card.
  3. **Reaches:** the builder asks Graphify what the change reaches (files, callers, tests, journeys, screens) and writes it under `## Reaches` in the body.
  4. **Test first:** the failing test comes first, the hardest to fool first (`build`).
  5. **Check before pushing:** lint, typecheck, the unit tests and the journeys the change reaches pass, and `verify` has driven the changed journey. Every pull request carries a playable preview link, never deferred (`release`).
  6. **Draft:** the pull request opens as a draft. No pull request size limit. A whole vertical slice is one substantial pull request, not a chain of small ones. Small fixes to one screen or feature go in one pull request.
  7. **One review:** lane 2 and 3 get one fresh reviewer that reads `REVIEW.md` (`review`). One reviewer per pull request, who also rechecks the fixes. A clean merge of `main` never needs a new review. A small fix gets no critic.
  8. **Fix and recheck:** the builder fixes every Important finding and the same reviewer rechecks only the fix.
  9. **Merge:** on a pass, auto-merge is queued with a merge commit (`release`).
  10. **Close the loop:** a miss found later becomes a regression test, else a line in `REVIEW.md`, and one seen twice that a diff can show becomes a hook.
- **Acceptance criteria come first.** Before building, write what done looks like as criteria a program or a person can observe, covering at least the quality bar in `build`. A gap against a criterion blocks; an idea for more is a note.
- **Live state in a file.** A session that writes keeps four lines in `docs/superpowers/live/<branch>.md` ("/" written as "-"): its current task, its last commit, its next step and its open decisions. It commits the file at each milestone (commit from `git rev-parse --short HEAD`, time from `date`) and deletes it before the review or the merge. A reviewer keeps the four lines atop its audit file.
- **The rules file beats the summary.** A compaction summary is not the rules: `CLAUDE.md`, the skills and the live state win over it.
- **Fresh session per big job.** A big job (a spec, a plan, one pull request's build and fixes, a review) runs in its own fresh session from the files its prompt names, and ends when done. The coordinator is long-lived and does no job.
- **No stalls.** A session never ends its turn only to wait for CI: it watches the run in the foreground (`release`). The pulse nudges any session silent for two pulses; one still silent at the third is reported to the owner and stopped, and a fresh session takes over from its live-state file.
- **A check is a test that fails by itself.** Write the check first, so a program can judge it. A check that fails sends the work back to the first step; a syntax-only check, or a check that failed to start, does not count as checked. Every commit carries a `Checked:` line naming what ran, or `Checked: none (<reason>)`.
- **The owner approves the finished result and product choices,** never the steps between. Product choices are direction and a new tool, dependency, environment or spend the brief does not cover. Ask each as a decision card with a recommendation. Rules and hooks changes (`CLAUDE.md`, the skills, `REVIEW.md`, the hooks) need the owner's yes each time. Everything else, decide and go. The coordinator makes small, undoable calls itself and tells the owner after.
- **Three different yeses.** **Product approval** settles a choice. **Merge permission** follows the lane. **Permission to act outside the repo** (a release or tag, a credential, money, a real device) is asked by name, then kept with its scope under "Standing permissions" in `docs/superpowers/history.md`.

## Owner visibility and early steering

The owner hears only what they need; updates never wait for an answer, and silence is never approval. What to send and the recap are in `owner-updates`. Owner instructions go to `docs/superpowers/owner-rules.md`, one dated line each, which every session loads.

## Rules that never bend

- **Identity.** Every commit is authored by McThayDT <107786093+mcthaydt@users.noreply.github.com>. No Claude co-author, "Claude-Session" trailer or "Generated with Claude Code" line anywhere. Pull requests end with "Requested by **McThayDT**": check the body's last line after every create or edit. Never force-push. Merge with a merge commit, never a squash.
- **Hooks.** Every session follows the hooks. A hook's refusal is the rule speaking: never route around it with another tool, another route or another session. A refusal that looks wrong is reported, not worked around.
- **The drunk-grandma test.** All copy and UX must be something a drunk grandma could understand and use: plain words, one main action per screen, big obvious buttons, no jargon, and nothing that needs explaining.
- **CLI first.** If something can be done with a CLI (gh, bun, wrangler and so on), do it with the CLI, and give the owner CLI commands rather than click-through steps. Each GitHub call is one command, `gh api <endpoint>` first.
- **Keep to the request.** Build nothing ahead of its user. A second problem found on the way is reported, not fixed, unless it blocks the task. An owner's decision is not reopened; new facts are said once.
- **Report honestly.** Say what ran, what did not and why. "Done" means merged to `main` and green there; never round up. Hashes, sizes and times are measured, never typed. Before reporting a status, read it again from its source: assert it or drop it.
- **Findings carry evidence.** Every finding says what is wrong, the evidence, the expected result and a bounded fix; a fix is checked by a program or a second session. Every review and check names its commit.
- **Limits.** After the tries or the overrun in Settings, reassess; never repeat a failed approach without new evidence, bypass an access restriction or weaken a criterion. Writers and required reviews are always threads; a subagent is only a narrow read-only helper.
- **Graphify.** If this repo is indexed in Graphify, every session uses Graphify before every change and every review: what a change reaches, its callers and its tests. Graphify holds code only, no decisions or notes, and CI does not use it to pick tests.

## Verification

A change that alters the product is run like a person, through `verify`, before it is called done. A flaky test is fixed or deleted, never retried: record it in its own file in `docs/superpowers/flaky/`. A change does not quietly edit its own check. The full rules are in `build`.

## Risk

Every unit of work carries a lane, set by what a mistake costs, never by anyone's confidence, from the paths its diff touches and what it does. The highest lane wins.

- **Lane 1**, small and easy to undo: a copy change, a test, a doc (specs, plans, audits and notes included), deleting a merged branch, an isolated change with coverage. Merges on green.
- **Lane 2**, wide: root `package.json`, `pnpm-workspace.yaml`, `tsconfig.json`, shared code many callers use, a schema, or config. Merges after its one review.
- **Lane 3**, hard to undo: `tests/golden/` moves no approved change explains, payments (Coinflow), licence keys, RunPod spend (`ae-ci-*` pods), credentials, money, release approvals and tags, CI workflow files, deleting what git cannot restore, any migration, any write of real data, and the rules and hooks (`CLAUDE.md`, the skills, `REVIEW.md`, `.claude/`). Needs its plan's audit, its one review, green CI and the owner's word or a recorded standing permission for the exact action. Standing permission never lowers a lane or removes a check.
- **A repo's own skills.** An edit to a repo's own `verify` or `this-repo` skill takes the lane of the code it describes; edited alone it is lane 1. First-time setup from the owner's own rules text is lane 2, and the owner's request is its permission.

## The staged path

Uncertain, dependent or lane 3 work runs in stages, each in a fresh session: spec, plan, plan audit, execution, one review, fixes, the owner's review (`staged-path`, which every session loads first).

## Settings

Change a number or a model here and nowhere else.

- Owner updates: results, blockers and choices only, no timed updates. Recap: 7 PM in the owner's time zone, also pushed to the phone. No usage cap; the recap reports usage.
- Pulse: every hour, run by a Haiku 5.5 checker. A pulse that finds nothing wrong says nothing.
- Tries per problem: 3. Overrun: twice the duration the brief estimated. Then reassess and report the new outlook.
- Design review rounds: 1, at slice end, on Fable 5.2, medium. A round is shoot, check by a fresh reviewer, fix.
- Slice rounds: 3 (build, judge, fix, judge the fix), then stop and report.
- Pull requests open: 6. Branches: `main` plus branches with an open pull request, 7 at most; a branch merges or closes within 2 days.
- Work sessions at once: 5 at most, all on the current slice, and at most 3 writing code (implementers).
- A writer waiting on a review keeps its writer place but not one of the 5. A session starts only when its work is ready.
- Flaky cap: 5. More open flakes than that pauses new feature work until they are under it.
- Retries: none: no test, check or job is rerun to get green. Rules length: a test fails when a rules file passes its limit (rows at 120 columns: CLAUDE.md 160, build 100, owner-updates 40, release 200, review 80, staged-path 90, visual-check 80, gauntlet 60, REVIEW.md 60).
- Session refresh: auto-compact at 450000 tokens (`.claude/settings.json`), sooner when the context degrades.
- Browser test pieces in CI: 6. Device matrix: small phone, tablet, computer, as browser profiles.
- Audits by lane: lane 1 none; lane 2 one review; lane 3 one review, plus its plan's audit. Every plan is audited.
- Models and effort: every session names its model and effort; a role not listed is Opus 5.5, medium. Nothing runs above high effort. Read-only helpers: Haiku 5.5. Coordinator: Opus 5.5, medium. Plan and advisor: Fable 5.2, medium. Plan audit: Opus 5.5, medium. Reviewer: Fable 5.2, medium. Builder and fixes: Opus 5.5, medium, then high (high for a job marked hard or after a medium try fails). Slice lead: Fable 5.2, medium. Slice critics and builders: Opus 5.5, medium. Retrospective: Opus 5.5, medium.
