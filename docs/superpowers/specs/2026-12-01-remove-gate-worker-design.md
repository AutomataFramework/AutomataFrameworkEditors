# Remove the old gate Worker

Lane 3 (deletes what git cannot restore: a deployed Worker, its Durable Object ledger and its secrets; removes
credentials). Queue item: "Remove the old gate Worker `automata-editors-gate` and its repo webhook". Its wait, new CI
green on `main`, is met: run 46693884367 (`ci`, success, `ddd3c99`).

## Outcome

Nothing from the old RunPod gate is left running or holding a key: the Cloudflare Worker, the repo webhook that fed
it, the Actions secret and variable only it used, and the CI GitHub App made for it. The repo's notes no longer list them.

## What depends on the old gate today (checked 2026-12-01 17:24 UTC, `main` at `ddd3c99`)

- New CI: `.github/workflows/ci.yml` is the only workflow. It runs on `ubuntu-latest`, reads no secret or variable,
  and its required check is its own `gate` job. No `GATE_*`, `ae-ci-` or Worker URL anywhere in it.
- Rulesets: one, `main` (28494370, active), requiring the status check `gate` only, which `ci.yml` makes. No classic
  branch protection. The old `gate-worker` workflow last ran at `c3a3b13` and is not required.
- Text search of all four repos' `main` for `automata-editors-gate`, `GATE_WEBHOOK_SECRET`, `GATE_WORKER_URL`: only
  this repo's `this-repo` skill (the keys line) and the queue. (Editors is not indexed in Graphify, so this is text search.)
- The Worker (Cloudflare API): cron `*/10 * * * *`; bindings `APP_ID`, `APP_PRIVATE_KEY`, `RUNPOD_API_KEY`,
  `WEBHOOK_SECRET` (secrets), `IMAGE`, `MONTH_CAP_USD`, `REPO` (plain), `LEDGER` (Durable Object, the old spend
  ledger); no custom domain. Its cron also swept Examples' `ax-ci-*` GPU pods older than 50 minutes. Examples has no
  GPU workflow today, so nothing makes those pods, and its queue item that rebuilds the GPU check brings its own sweep.
- `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` stay: the owner set them anew at the kit v8 setup (token
  `automata-ci`) for this repo's Cloudflare work, not for the old gate.

## Acceptance criteria

1. `GET /accounts/<id>/workers/scripts` no longer lists `automata-editors-gate`.
2. `gh api repos/AutomataFramework/AutomataFrameworkEditors/hooks` lists no hook pointing at the old Worker.
3. `gh secret list` has no `GATE_WEBHOOK_SECRET`; `gh variable list` has no `GATE_WORKER_URL`; `CLOUDFLARE_API_TOKEN`
   and `CLOUDFLARE_ACCOUNT_ID` are still there.
4. The old CI GitHub App made by the old `setup.sh` is deleted, if no other repo installs it; its key file under
   `~/.config/automata` on the Mac is removed with it.
5. No `ae-ci-*` RunPod pod is running before the Worker goes (its cron is what cleaned them).
6. `.claude/skills/this-repo/SKILL.md` lists only the keys that remain.
7. CI on `main` stays green after the merge.

## Plan

| # | Unit | Waits on | Where | Check |
|---|---|---|---|---|
| 1 | This spec and the `this-repo` keys line | nothing | this pull request | plan audit, then review |
| 2 | List `ae-ci-*` pods; stop and report if any are running | the owner's typed yes | Mac (RunPod key is there) | criterion 5 |
| 3 | Delete the repo webhook whose URL is the Worker's | 2 | Mac, `gh api -X DELETE repos/.../hooks/<id>` | criterion 2 |
| 4 | `npx wrangler@4.168.0 delete --name automata-editors-gate` | 3 | Mac, or cloud if the connected token can | criterion 1 |
| 5 | `gh secret delete GATE_WEBHOOK_SECRET`, `gh variable delete GATE_WORKER_URL` | 3 | Mac (cloud cannot write Actions keys) | criterion 3 |
| 6 | Delete the old CI GitHub App and its key file | 4 | Mac, owner's browser click if the API refuses | criterion 4 |
| 7 | Review, then merge on green | 1 to 6 | this pull request | criteria 6 and 7 |

The webhook goes before the Worker, so GitHub never posts to a deleted URL. Each Mac step reads back its result.
Nothing here can be undone, so it runs only on the owner's typed yes in the thread.

## Execution log

- (filled in as each step runs)
