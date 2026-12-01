# Remove the old gate Worker

Lane 3 (deletes what git cannot restore: a deployed Worker, its Durable Object ledger and its secrets; removes
credentials). Queue item: "Remove the old gate Worker `automata-editors-gate` and its repo webhook". Its wait, new CI
green on `main`, is met: run 46693884367 (`ci`, success, `ddd3c99`).

## Outcome

Nothing from the old RunPod gate is left running or holding a key: the Cloudflare Worker, the repo webhook that fed
it, the Actions secret and variable only it used, and the CI GitHub App made for it.
The repo's notes no longer list them.

## What depends on the old gate today (checked 2026-12-01 17:24 UTC, `main` at `ddd3c99`)

- New CI: `.github/workflows/ci.yml` is the only workflow. It runs on `ubuntu-latest`, reads no secret or variable,
  and its required check is its own `gate` job. No `GATE_*`, `ae-ci-` or Worker URL anywhere in it.
- Rulesets: one, `main` (28494370, active), requiring the status check `gate` only, which `ci.yml` makes. No classic
  branch protection. The old `gate-worker` workflow last ran at `c3a3b13` and is not required.
- Text search of all four repos' `main` for `automata-editors-gate`, `GATE_WEBHOOK_SECRET`, `GATE_WORKER_URL`: only
  this repo's `this-repo` skill (the keys line) and the queue.
  (Editors is not indexed in Graphify, so this is text search.)
- The Worker (Cloudflare API): cron `*/10 * * * *`; bindings `APP_ID`, `APP_PRIVATE_KEY`, `RUNPOD_API_KEY`,
  `WEBHOOK_SECRET` (secrets), `IMAGE`, `MONTH_CAP_USD`, `REPO` (plain), `LEDGER` (Durable Object, the old spend
  ledger); no custom domain. Its cron also swept Examples' `ax-ci-*` GPU pods older than 50 minutes. Examples has no
  GPU workflow today, so nothing makes those pods, and its queue item that rebuilds the GPU check brings its own sweep.
- `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` stay: the owner set them anew at the kit v8 setup (token
  `automata-ci`) for this repo's Cloudflare work, not for the old gate.

## Acceptance criteria

1. `GET /accounts/<id>/workers/scripts` no longer lists `automata-editors-gate`, and
   `GET /accounts/<id>/workers/durable_objects/namespaces` no longer lists `automata-editors-gate_GateLedger`.
2. `gh api repos/AutomataFramework/AutomataFrameworkEditors/hooks` lists no hook pointing at the old Worker.
3. `gh secret list` has no `GATE_WEBHOOK_SECRET`; `gh variable list` has no `GATE_WORKER_URL`; `CLOUDFLARE_API_TOKEN`
   and `CLOUDFLARE_ACCOUNT_ID` are still there.
4. The GitHub App whose id and slug are in `~/.config/automata/ci-app.json` (name "AutomataFramework Editors CI") is
   deleted, after confirming it is installed on Editors only; it is that App only, never Examples' CI App
   (`EXAMPLES_CI_APP_ID`). Then exactly `ci-app.json`, `ci-app.pem` and `gate-webhook-secret` are removed from
   `~/.config/automata`, and no other file there.
5. No `ae-ci-*` or `ax-ci-*` RunPod pod is running before the Worker goes (its cron cleaned both; Examples has no
   other sweeper until its GPU rebuild item lands).
6. `.claude/skills/this-repo/SKILL.md` lists only the keys that remain.
7. CI on `main` stays green after the merge.

## Plan

| # | Unit | Waits on | Where | Check |
|---|---|---|---|---|
| 1 | This spec and the `this-repo` keys line | nothing | this pull request | plan audit, then review |
| 2 | One `GET /v1/pods`: list `ae-ci-*` and `ax-ci-*` pods; stop and report if any are running | the owner's typed yes | Mac (RunPod key is there) | criterion 5 |
| 3 | Delete the repo webhook whose URL is the Worker's | 2 | Mac, `gh api -X DELETE repos/.../hooks/<id>` | criterion 2 |
| 4 | `npx wrangler@4.168.0 delete --name automata-editors-gate`, answering its confirm prompt (`--force` only after step 3's read-back) | 3 | Mac, or cloud if the connected token can | criterion 1 |
| 5 | `gh secret delete GATE_WEBHOOK_SECRET`, `gh variable delete GATE_WORKER_URL` | 3 | Mac (cloud cannot write Actions keys) | criterion 3 |
| 6 | Read id and slug from `ci-app.json`, confirm its only installation is Editors, delete that App, then remove `ci-app.json`, `ci-app.pem`, `gate-webhook-secret` | 4 | Mac, owner's browser click if the API refuses | criterion 4 |
| 7 | Review, then merge on green | 1 to 6 | this pull request | criteria 6 and 7 |

The webhook goes before the Worker, so GitHub never posts to a deleted URL. Each Mac step reads back its result.
The old ledger's month total is not kept: no `ae-ci-*` pod has run since the old workflows were cleared on 2026-11-29.
Nothing here can be undone, so it runs only on the owner's typed yes in the thread.

## Execution log

- 17:29 UTC: owner typed "yes, delete the old gate". 17:33 UTC: owner typed "skip the pod check" (no RunPod key on
  the Mac; Cloudflare analytics showed the Worker's cron succeeding every 10 minutes, 0 errors, 15:00-17:00 UTC).
- Step 2: skipped by the owner, as above.
- Step 3: hook 717431584 (the Worker's workers.dev URL, `workflow_job`, `workflow_run`) deleted;
  Editors has 0 repo hooks.
- Step 4: `wrangler delete` succeeded; Cloudflare API read from the cloud: no `automata-editors-gate` script and no
  `automata-editors-gate_GateLedger` namespace.
- Step 5: `GATE_WEBHOOK_SECRET` and `GATE_WORKER_URL` deleted;
  `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` remain.
- Step 6: App 5947327 `automataframework-editors-ci` has one installation (186368497), on Editors only; Examples' App
  (5948143) untouched. 17:35 UTC the owner deleted it; `api.github.com/apps/automataframework-editors-ci` returns 404.
  Then exactly `ci-app.json`, `ci-app.pem` and `gate-webhook-secret` were removed from `~/.config/automata`.
- Not in the plan, reported to the owner: Editors secret `RUNPOD_API_KEY` (unused by `ci.yml`) and an older org App
  `automata-editors-ci` (5912105). 17:36 UTC the owner typed "remove those too":
  - `RUNPOD_API_KEY`: no file under `.github` names it; deleted on the owner's typed
    "delete the RunPod key" (17:38 UTC).
    Editors secrets now `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET`, `CLOUDFLARE_API_TOKEN`, `GRAPHIFY_TOKEN`;
    Examples' own `RUNPOD_API_KEY` untouched.
  - `automata-editors-ci`: one org installation (185625423, selected repos), made by the 2026-11-24 runner setup whose
    Worker `automata-editors-runners` no longer exists. The owner checked the installation and deleted the App (17:38
    UTC); `api.github.com/apps/automata-editors-ci` returns 404. Its two files, `editors-runners-webhook-secret` and
    `editors-setup.log`, were removed; `~/.config/automata` is now empty.
