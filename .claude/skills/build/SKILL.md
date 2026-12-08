---
name: build
description: Use when writing a brief's acceptance criteria, or writing or changing code or tests, or when a test fails, flakes or is pruned.
---

# Build

## Quality bar

The least every brief's acceptance criteria cover, where they apply:

- Every core journey works end to end, with its loading, empty, error and recovery states.
- Everything works with the keyboard alone, and focus is always visible.
- Where there are users, users cannot access data outside their permissions.
- The supported browsers named in the brief pass.
- The performance budgets in the brief (load time, delay after a tap or a key) hold, measured.
- **Edge cases**, each as a result a test or a person can observe, or one line on why it cannot happen: the person leaves mid-request (goes back, closes or hides the page while something loads or saves); a slow or failed network (slow, offline, an error, no answer); the smallest phone in the device matrix; and Safari's engine (WebKit).
- Browser device profiles emulate a screen size, a user agent and touch: that is emulation evidence, not proof of how a physical phone performs. A budget for a device is measured on that device.

## How code is written

- Comments say why. They do not say which plan asked for the code.
- Use injected clocks and fixed seeds. Browser tests wait on readiness, never on a sleep.
- Look at the real expected, actual and diff images before accepting a visual change, and explain each change.
- Code is grouped by feature, not by kind: no top-level `components/`, `services/` or `utils/`. A feature owns its code and data and imports only from features below it. Tests never sit beside the source; `tests/` mirrors `src/`. The layer order is written in `tests/architecture.test.ts`, one list with the lowest feature first, and the test fails on an upward import or a cycle.

  ```
  src/
    index.ts                 the public surface; anything it does not export is internal
    lib/                     shared helpers with no feature logic (maths, IO, random)
    features/<feature>/      one folder per feature: <feature>.ts is its entry, one job per file, library/ its data
  scripts/                   thin command-line wrappers over src/
  tests/                     mirrors src/; architecture.test.ts holds the layer rule (imports go down, no cycles)
    golden/                  pixel or snapshot goldens
  docs/superpowers/          specs/, audits/, live/, flaky/, queue.md, owner-rules.md, features.md, progress.md and history.md
  ```

## Verification

Checks are what let work be handed off: the owner says what done looks like and looks at the evidence; the checks do the rest.

- **Test first, from the outside in.** Write the failing test first, for every behavior or screen change; docs and config are the exceptions. Confirm it fails for the right reason. The first one is the hardest-to-fool test the change reaches; it stays failing while small unit tests build the pieces under it: a failing test, the least code that passes it, then a tidy-up with every test still passing.
- **The test that is hardest to fool comes first.** In this order: 1. **Journeys**: a person's path through the running product, from the first screen to done; a failure names the step, with a screenshot; a changed journey gets a journey test. 2. **Pictures**: a changed screen is compared with its approved picture (`visual-check`). 3. **Property tests**, for a rule that must always hold, with many generated inputs from a fixed seed: round trips, invariants, repeats and twins. A property-test library is a new dependency and needs the owner's yes first. 4. **Old-versus-new tests**, for a rewrite or a move that should not change behavior: run the old and the new on the same inputs, and treat every difference as a bug unless it is on the change's written list of intended differences. Unit tests cover the small pieces underneath.
- **Run it like a person.** Before a change that alters what the product does is called done, its builder starts it and goes through the changed journey with real taps, clicks, keys and typing. Passing tests are not this. How to start and drive this repo is in its `verify` skill, which the builder loads before every commit that changes behavior; a step in it that breaks or flakes is fixed first.
- **Old code and today's behavior.** A test that pins what the code does today, before a refactor or a rewrite, passes at once on purpose: show that it can fail by breaking the code on purpose, then put the code back.
- **Tests.** Quick targeted tests run locally whenever they help; CI is the merge gate. A failing test blocks only the change that touches it: report an unrelated failure, and a failure on `main` is reverted or fixed by the next pull request (`release`). Never loosen, skip or re-record a test to hide a defect. No `--pass-with-no-tests` or similar flag that lets an empty suite pass in CI. Updating a golden for an approved behavior change is fine, with its before and after shown. A docs change or a purely visual change is verified by what fits, a configuration change by lint, typecheck, the build and the CI run, and generated code through its source and the tool that makes it.
- **Quick and steady, or it gets skipped.** Cheap checks first (lint, typecheck, the tests the change reaches); before a push, the journeys the change reaches; the rest in CI, where `release` sizes each run. Run each through `check.mjs` so the hooks see it (`release`), and name them in the commit's `Checked:` line.
- **Flaky tests.** A test that fails once and passes on retry is a defect, and it is fixed or deleted, never retried. Record it in a file of its own, `docs/superpowers/flaky/<date>-<test>.md`: the test, the commit, the run, both results and a `Cause:` line. When resolving it, check these first, in this order: race conditions, leaked state, network dependency, randomness; the `Cause:` line names which of the four it was, or why none, and a `Closed:` line ends the record once it is fixed. Never rerun it until it passes, slow it with a sleep, or skip it. After the tries in Settings, delete the test (never one for authorization, privacy, migrations, money or concurrency: that one stays until its cause is found), put a steady check of the same thing in its place where one can be written, and write why, and the gap it leaves, in the record, which then gets a `Closed:` line. More open flakes than the flaky cap pauses new feature work.
- **A change does not quietly edit its own check.** CI workflow files, `CLAUDE.md`, `REVIEW.md` and the shared skills change only in a pull request that changes no product code and no tests. A code change that needs a CI workflow change lands the workflow change first. A pull request that changes or deletes an existing test, golden or `verify` step names each one and why in its body.
- **Lessons become tests first, and carry a trigger.** A confirmed failure gets a regression test. It becomes a lesson only when no test can catch it (`review`). Before it pushes, a session reads the lessons in `REVIEW.md` and `history.md` and acts on those whose trigger its diff matches.
- **Prune.** Tests, `verify` steps, lessons and rules only grow unless someone trims them. Each retrospective removes the ones that no longer catch anything or that another check already covers, naming each one and why.
