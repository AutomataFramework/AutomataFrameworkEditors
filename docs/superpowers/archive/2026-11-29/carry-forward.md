# Carry forward (AutomataFrameworkEditors)

What the new setup needs from the old one, written when the old workflow was cleared on 2026-11-29 (Stage 0 of
the roadmap). Everything else from the old workflow is in this folder, or in git: the old rules, skills, hooks,
workflows and the RunPod gate Worker are at `c3a3b13` (`git show c3a3b13:tools/ci/gate-worker/gate.ts`,
`git show c3a3b13:.github/workflows/gate.yml`, and so on).

## Standing permissions

- Merging (the owner, decision card 2026-11-27 04:32 UTC, for all four repos): sessions may merge any pull request,
  lane 3 included, once its required reviews pass and CI is green, and report after. Not covered: product choices,
  money, new accounts, releases and tags, credentials, and running fork code on RunPod pods.
- The narrower Editors card of 2026-11-27 04:06 UTC (lanes 1 and 2, and lane 3 CI and gate changes) is covered by the
  one above.

## Budgets

- RunPod: $50 a month for Examples and Editors CI together, split $25 for Editors (`ae-ci-*` CPU pods) and $25 for
  Examples. The gate booked $0.12 an hour for a pod RunPod gave no price for.

## Keys and settings (names only, no values)

- Actions secrets: `CLOUDFLARE_API_TOKEN` (deploying the gate Worker), `GATE_WEBHOOK_SECRET` (GitHub's webhook to
  the Worker).
- Actions variables: `CLOUDFLARE_ACCOUNT_ID`, `GATE_WORKER_URL`.
- Worker secrets (set by the old `setup.sh`): the RunPod key and the CI GitHub App's key, for just-in-time runners.
- The org's CI GitHub App and the repo webhook (`workflow_job`, `workflow_run`) pointing at the Worker.

## Still running outside the repo

- The Cloudflare Worker `automata-editors-gate` is still deployed. Its cron runs every ten minutes and deletes
  `ae-ci-*` pods whose run has ended, which is harmless with no workflows left; with no workflows, the webhook starts
  nothing. When the new CI replaces it, the owner removes it with
  `npx wrangler@4.168.0 delete --name automata-editors-gate`, and deletes the repo webhook.

## Checks

- The repo now holds no code, so `pnpm lint`, `bun check` and `bun test` have nothing to check and say so (oxlint
  "No files found", tsc "No inputs were found", bun "0 test files"). The editors' code starts in Stage 2.

## Known flaky tests

- None recorded.
