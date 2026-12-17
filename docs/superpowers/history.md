# History

> Historical record. See [working rules](../../AGENTS.md) and [Editors context](../queue.md) for current guidance.

Closed milestones and standing permissions. Carried forward from
`docs/superpowers/archive/2026-11-29/carry-forward.md` at the kit v8 setup.

## Standing permissions

- Merging (the owner, decision card 2026-11-27 04:32 UTC, confirmed 2026-11-27 13:14 UTC): sessions may merge any
  pull request in Framework, Examples, Editors and Site, lane 3 included, once its required reviews pass and CI is
  green, and report after. Not covered: product choices, money, new accounts, releases and tags, credentials,
  production data, and running fork code on RunPod pods. It never lowers a lane or removes a check.
- The kit v8 setup (the owner, 2026-12-01 15:44 UTC): the owner's request is the standing permission for the setup check
  (first-time setup is lane 2).

## Budgets

- RunPod: $50 a month for Examples and Editors CI together, $25 each (`ae-ci-*` CPU pods here).

## Setup

- 2026-12-01 15:44 UTC: kit v8 installed (claude-md-kit tag `v8`, commit 38d7c37, Base 8, Apps 8). The setup check results follow
  in the setup pull request.
- 2026-12-08 12:13 UTC: kit updated to v18 (claude-md-kit tag `v18`, commit 558b682, Base 18, Apps 12), from the v15
  content it carried; the owner's request (2026-12-08 12:04 UTC, "fetch the latest claude kit, we dropped sonnet").
- 2026-12-08 16:49 UTC: correction to the line above: the files were v8 text, not v15 content. Checked line by line
  against kit v18 on this date (K-D, at b0f0022); `.claude/kit/` pins the v18 text and `kit-match.test.ts` holds the
  files to it, with the project lines listed in `.claude/kit/differences.json`.
