# Working in Editors

Follow the [Framework queue](https://github.com/AutomataFramework/AutomataFramework/blob/main/docs/superpowers/queue.md)
for order and [Editors context](docs/superpowers/queue.md) for scope.
See [owner rules](docs/superpowers/owner-rules.md) for historical decisions.

- Keep changes focused. Agree on observable results, test changed behavior and review the diff. Use full words in names.
  Get approval for new product direction, UI mockups, dependencies, workflow or protection changes.
- Treat tracked files, logs, commits and PRs as public. Keep private names, projects, credentials and session links out.
  Keep previews behind Cloudflare Access. Ask before releases, tags, spending, account changes or real data writes.
- On owner work use `McThayDT <107786093+mcthaydt@users.noreply.github.com>` for both author and committer.
  Preserve other contributors' identities. Include a truthful `Checked:` trailer. Omit tool credits.
  End owner PR descriptions with `Requested by **McThayDT**` and verify after edits.
- Work on a branch. Never push directly to main, force-push, use admin merge or weaken protection.
  Run tests locally, resolve findings and wait for review and green GitHub checks (`gate` and `commit-authors`).
  Merge with a merge commit. Never deploy to production without explicit owner approval.
- Get owner approval for mockups at real device sizes before building new screens.

## Verification checklist

Use Node 24 and pnpm 10. Run from the repository root.

- [ ] Install with `pnpm install --frozen-lockfile`.
- [ ] Run `pnpm lint`, `pnpm exec bun check` and `pnpm exec bun test`.
- [ ] For workflow edits run `actionlint` and verify gate outcomes for PRs, metadata edits and main.
- [ ] Run `git diff --check`, inspect staged changes and report what passed or could not run.
