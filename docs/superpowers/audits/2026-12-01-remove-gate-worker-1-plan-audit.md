- Task: plan audit of `docs/superpowers/specs/2026-12-01-remove-gate-worker-design.md` (lane 3)
- Last commit examined: 4cf5797 (branch `claude/project-thread-x4nnot`), 2026-12-01 17:30 UTC
- Next: none; the review of the pull request is a separate job
- Open decisions: none for the auditor

# Plan audit: remove the old gate Worker, cycle 1

**1505055 FAIL: 2 important**

Audit all of your work for completeness, consistency, cohesion, and harmony, both within itself and relative to the spec
and relative to the codebase. Assume nothing. Verify everything. Investigate any incomplete implementations or incomplete
integrations. Do your best work.

Read: the spec at `1505055`, its diff (`this-repo` keys line, live-state file), `REVIEW.md` and `queue.md` from `main`
(`ddd3c99`), the old gate at `c3a3b13` (`tools/ci/gate-worker/setup.sh`, `app.mjs`), all four repos' `main`, Examples'
queue and its archived sweep audit, and the live Cloudflare account. Graphify: `list_repositories` shows Framework,
Examples and RukenApp indexed and Editors not, so the spec's text search is the right tool here.

## Verified (no finding)

- CI green on `main`: run 46693884367 is `ci`, success, `ddd3c99`, branch `main`; `main` is at `ddd3c99`.
- Ruleset `main` (28494370, active) requires only the check `gate`. `ci.yml` at `ddd3c99` reads no `secrets.` or `vars.`.
- Text search of the four repos' `main` for `automata-editors-gate`, `GATE_WEBHOOK_SECRET`, `GATE_WORKER_URL`: only the
  Editors `this-repo` keys line and queue line, plus archive notes. No live code, workflow or doc depends on them.
- Worker (Cloudflare API, read now): cron `*/10 * * * *`; bindings exactly as the spec lists; its own Durable Object
  namespace `automata-editors-gate_GateLedger`. No other Worker in the account (`automata-mailer`, `ruken*`,
  `floorfifty-*`) has a service or Durable Object binding to it, so deleting it breaks no other script.
- The webhook: `setup.sh` (step 8 of 8) made one repo hook with events `workflow_job`, `workflow_run` and the Worker's URL.
  Only the Worker consumed it. The App's own hook is `active: false` (`app.mjs:18`), so nothing else posts to the Worker.
- The `ax-ci-*` sweep: the Worker's cron is the only sweeper of Examples pods today (Examples archive
  `carry-forward.md:33` and the 2026-11-27 sweep audit). Examples has no GPU workflow on `main` (`ci`, `deploy`,
  `fork-guard`, `private-names`) and no open pull request, so nothing makes `ax-ci-*` pods now. Its queue item "GPU pod
  check rebuilt ... with a sweep for stray `ax-ci-*` pods" brings its own sweep. Nothing else relies on the old sweep,
  except pods already running (finding 1).
- The RunPod key stays: `setup.sh:52` asked for the shared `automata-ci` key, which Examples also uses. The plan deletes
  only the Worker's copy, which is right.
- Order: webhook before Worker, Worker before App (the Worker signs with the App key), every Mac step reads back. Good.
- The `this-repo` edit removes exactly the two old names and keeps the other five.

## Findings

### 1. The pre-delete pod check misses `ax-ci-*` pods

- UNIT: spec, criterion 5 and plan step 2. TAG: Important.
- REQUIREMENT: the spec's own outcome ("nothing from the old RunPod gate is left running"); lane 3 money.
- REASON: the Worker's cron sweeps both `ae-ci-*` and Examples' `ax-ci-*` pods, but the check lists only `ae-ci-*`.
  A stray `ax-ci-*` pod alive at deletion would bill with no sweeper until the Examples GPU item lands.
- EVIDENCE: spec "Its cron also swept Examples' `ax-ci-*` GPU pods"; criterion 5 and step 2 name `ae-ci-*` only.
- EXPECTED: before the Worker goes, no `ae-ci-*` or `ax-ci-*` pod is running.
- FIX: in criterion 5 and step 2 write "`ae-ci-*` and `ax-ci-*`" (one `GET /v1/pods` with the same key). Spec only.

### 2. The App to delete is not named, and its files are not all listed

- UNIT: spec, criterion 4 and plan step 6. TAG: Important.
- REQUIREMENT: lane 3, "deleting what git cannot restore"; Examples' CI App (`EXAMPLES_CI_APP_ID`) must stay for the
  GPU rebuild item.
- REASON: "the old CI GitHub App made by the old `setup.sh`" leaves the session to guess which org App to delete, and an
  App deletion cannot be undone. The old setup also left three files, not one key file.
- EVIDENCE: `setup.sh:34-40` keeps the App's id and slug in `~/.config/automata/ci-app.json`, its key in `ci-app.pem`,
  and the hook secret in `gate-webhook-secret` (`:66`); `app.mjs:16` names it "`<org>` Editors CI".
- EXPECTED: the step names the App by the id and slug read from `ci-app.json` (name "AutomataFramework Editors CI"),
  confirms it is installed on Editors only, deletes that App only, then removes those three files and no other.
- FIX: reword criterion 4 and step 6 to say so. Spec only.

### Nits

- Criterion 1 could also check `GET .../workers/durable_objects/namespaces` no longer lists
  `automata-editors-gate_GateLedger`; `wrangler delete` removes it with the script. Read the ledger's month total first
  if the owner wants the old spend kept in `history.md`.
- Step 4 runs `wrangler delete` from the Mac; wrangler asks to confirm, so the Remote Control session must answer it
  (or pass `--force` only after step 3's read-back).

## Recheck of the fix

**4cf5797 PASS**

Read only the diff `1505055..4cf5797` (spec and live-state file).

- Finding 1 fixed: criterion 5 and step 2 now cover `ae-ci-*` and `ax-ci-*` with one `GET /v1/pods`, and say why.
- Finding 2 fixed: criterion 4 and step 6 name the App by the id and slug in `ci-app.json` ("AutomataFramework Editors
  CI"), confirm Editors is its only installation, exclude Examples' App, and remove exactly the three files.
- Both nits taken: criterion 1 checks the Durable Object namespace; step 4 answers wrangler's prompt, `--force` only
  after step 3's read-back. The spec now says the ledger total is not kept.
- New nit: the reflowed line after the table runs past 120 columns. Fix it when the spec is next touched.
