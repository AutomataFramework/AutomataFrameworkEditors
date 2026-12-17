# Working in Editors

This repository holds the checks for the future 3D authoring studio. It uses TypeScript and Bun. There is no runnable editor yet.

## Local verification

Use Node 24 and pnpm 10. Run from the repository root.

- [ ] Install with `pnpm install --frozen-lockfile`.
- [ ] Run `pnpm lint`, `pnpm exec bun check` and `pnpm exec bun test`.
- [ ] For workflow edits run `actionlint` and verify gate outcomes for PRs, metadata edits and main.
- [ ] Run `git diff --check`, inspect staged changes and report what passed or could not run.

## Routing

Use global pstack (poteto-mode) for multi-file changes, shared signatures, design or architecture decisions, unknown-cause bugs and performance work. Handle trivial edits directly and verify the result.

Global # Model preferences override pstack defaults.

- Neon orchestrates and reviews code independently.
- Astra implements code.
- Opus designs visuals and reviews all designs.
- Fable creates specs (asking design questions first) and designs new multi-screen flows.

## Never Block on the Human

Follow the Framework queue for order and [Editors context](docs/queue.md) for scope. Consult [owner rules](docs/owner-rules.md) for decisions. Finish reversible work without waiting for routine confirmation.

- Ask design questions before writing specs, get approval for new product direction and show mockups at real device sizes before building new screens.
- Get owner approval for UI mockups before implementation. Show screenshots inline for each real device and supported orientation.
- Ask before changing dependencies, workflows or protections, spending money, changing accounts or writing real data.
- Get explicit owner approval for releases, tags and production deployments.
- At a dead end, report the evidence and the smallest decision needed. Continue independent work.

## Implementation

- Keep changes focused. Agree on observable results, test changed behavior and review the diff. Never weaken or skip tests to get a green build.
- Use full words in names. Group components, services and utilities by feature. Inject clocks and random seeds to replay failures.
- Show one concept per example. Use separate examples for different concepts.

## App behavior

- Start with landscape tablets and support computers. Landscape phones are optional.
- Make every action keyboard accessible with visible focus. Stage database migrations safely and rehearse rollback before schema changes.
- Verify each studio operation in the game scene that prompted it. Support the same result through code and a Framework JSON round trip.
- Use synthetic preview data and a mail sink. Keep live data and mail out of previews.

## Delivery

- Work on a branch. Run fast checks locally before pushing. Never push directly to main, force-push, use `--admin` or weaken protection.
- Follow [REVIEW.md](REVIEW.md). Resolve findings and wait for review, a green `gate` and a separate, fail-closed `commit-authors` check for identity and privacy. Merge with a merge commit (`--merge`).
- Keep previews behind Cloudflare Access. Before the first screen ships, document preview checks and link the current PR head.
- Run heavy browser, game and integration suites once on main after merge. Investigate failures immediately.

## Identity and privacy

- Use `McThayDT <107786093+mcthaydt@users.noreply.github.com>` for both author and committer on owner work. Preserve other contributors’ identities.
- Include a truthful `Checked:` trailer and omit tool credits.
- Treat tracked files, logs, commits and PRs as public. Keep private names, projects, credentials and session links out.
- End owner PR descriptions with `Requested by **McThayDT**` and verify after every edit.

## Learning

- Apply principle-encode-lessons-in-structure to repeated mistakes with a regression test, lint or check script, or a short REVIEW.md rule.
- Run a short reflect pass at each milestone and update the playbook or docs with durable lessons.
