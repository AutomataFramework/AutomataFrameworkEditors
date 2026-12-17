# Working in Editors

Follow the [Framework queue](https://github.com/AutomataFramework/AutomataFramework/blob/main/docs/superpowers/queue.md)
for order and [Editors context](docs/superpowers/queue.md) for scope.
Follow [owner rules](docs/superpowers/owner-rules.md) unless a later decision supersedes them.

- Keep changes focused. Agree on observable results, test changed behavior and review the diff. Use full words in names.
  Get approval for new product direction, UI mockups, dependencies, workflow or protection changes.
- Treat tracked files, logs, commits and PRs as public. Keep private names, projects, credentials and session links out.
  Keep previews behind Cloudflare Access. Ask before releases, tags, spending, account changes or real data writes.
- On owner work use `McThayDT <107786093+mcthaydt@users.noreply.github.com>` for both author and committer.
  Preserve other contributors' identities. Include a truthful `Checked:` trailer. Omit tool credits.
  End owner PR descriptions with `Requested by **McThayDT**` and verify after edits.
- Work on a branch. Never push to main, force-push, bypass a hook, use admin merge or weaken checks.
  Resolve findings and require review and green CI before merging through the queue with a merge commit.
  Report a mistaken refusal instead of working around it.

## Verification checklist

Use Node 24 and pnpm 10. Run from the repository root.

- [ ] Install with `pnpm install --frozen-lockfile`.
- [ ] Run `pnpm lint`, `pnpm exec bun check` and `pnpm exec bun test`.
- [ ] For workflow edits run `actionlint` and verify gate outcomes for PRs, queue entries and main.
- [ ] Run `git diff --check`, inspect staged changes and report what passed or could not run.
