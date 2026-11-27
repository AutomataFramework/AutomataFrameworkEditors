---
name: this-repo
description: Use before changing anything in AutomataFrameworkEditors: its layout, how its CI runs on RunPod, and the rules only this repo has.
---

# This repo

## Layout

- `tools/ci/gate-worker/`: the gate's Cloudflare Worker. `gate.ts` holds all its logic (start a run's pod, delete it when the run ends, the ten-minute sweep, the monthly cap and the deploy's key check); `apis.ts` the RunPod and GitHub calls; `worker.ts` the Worker's entry and its one Durable Object, the ledger; `setup.sh` and `app.mjs` the owner's one-time setup; `wrangler.toml` its settings.
- `tools/ci/pod-start.sh`: PID 1 of every CI pod. It arrives in the pod's env from the Worker, so it is always main's copy.
- `tools/ci/authors.ts`: the commit-authors check.
- `tests/ci/`: bun tests for all of the above, with stand-in GitHub and RunPod APIs (`fakes.ts`).
- `.github/workflows/gate.yml` (the merge gate) and `gate-worker.yml` (redeploys the Worker from main).

## How CI runs

- This repo is private, so no job runs on GitHub's own runners: a test fails on any GitHub-hosted label.
- GitHub's webhook (`workflow_job`, `workflow_run`) calls the Worker. When a run's starter job is queued (the job whose `runs-on` carries `ae-ci-n<count>`), the Worker reads the run, refuses a fork's run, refuses past the monthly cap in `wrangler.toml`, makes `<count>` just-in-time runners with the CI's GitHub App and starts one RunPod CPU pod (`node:24-bookworm`, pinned by digest) holding them. Every job of the run asks for `ae-ci-<run>-<attempt>` and nothing else (never `self-hosted`, which a test forbids), and the runners carry only that label and the count, so only that pod takes it. The pod's price is RunPod's `cost`; without one the cap books $0.12 an hour and says so in a `ci-pods` status. When the run completes the Worker deletes the pod; every ten minutes it also deletes pods of ended runs and any pod older than an hour, and replaces once a pod with no runner online after eight minutes (a second miss cancels the run). `gate-worker.yml` deploys from `main` only.
- A refusal is never silent: the Worker posts a failing `ci-pods` status on the commit with the reason and force-cancels the run (a plain cancel can leave a queued job holding the concurrency group). The cap is $25 a month, half of the $50 shared with Examples.
- `<count>` must equal the number of jobs in the workflow; a test checks it. Adding a job means raising it.
- No job of `gate.yml` uses a secret; a test checks it. Pods get only their run's runner configs, never a key.
- The required check is `gate`. A private repo on GitHub's free plan has no branch protection, no auto-merge and no merge queue (`gh api repos/AutomataFramework/AutomataFrameworkEditors/branches/main/protection` answers 403), so the session that merges reads `gate` on the head commit itself and runs the queue by hand.
- Pod names start `ae-ci-`. The Examples repo's pods start `ax-ci-`; the account also has pods that are neither, and the sweep deletes `ae-ci-` pods by their run, and `ax-ci-` pods older than 50 minutes, because GitHub's timer never starts Examples' own sweep (owner, 2026-11-27); it touches nothing else.

## Rules only this repo has

- `wrangler.toml`, `setup.sh` and the workflows are lane 3, as are the RunPod key, the App and its key, the Cloudflare token and the cap (CLAUDE.md, Risk).
- A change to what the Worker calls updates `PREFLIGHT` in `gate.ts`; a test fails when a call in the code is missing from it.
- Cloud sessions cannot read or write Actions secrets, variables, runners or webhooks: those go in the owner's batch of commands.
