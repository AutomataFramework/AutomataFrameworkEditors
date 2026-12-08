---
name: verify
description: Use when a change alters what the product does, before calling it done and before each commit that changes behavior: starts this repo's app or game from a clean checkout and drives it the way a person would.
---

# Verify

The paid editors (World, Characters, Feel, Sound, Story, Screens). There is nothing to start yet: no app, no screen and no
`apps/` folder (`this-repo`, Layout). A session knows there is a screen when an `apps/` folder is on `main`; the pull
request that adds it fills this skill, and `.claude/hooks/no-screen.test.ts` goes red until it does.

## Start it

From a clean checkout in a cloud container, in order. First pick the Node version (or other runtime) that `engines` in `package.json` asks for. Then install, build, and start every stand-in for an outside service (a database, payments, mail, sign-in), never the real one.

```bash
# Node 24 as `engines` asks. Nothing to serve yet: install, then the repo's checks.
pnpm install --frozen-lockfile
pnpm lint
bun test ./.claude/hooks/   # plain `bun test` takes over once a tests/ folder exists
```

It is ready when `pnpm install` prints "Done" (there is no app to answer yet). Last clean start, timed with `date` before and after: 19 seconds from a clean clone to installed, 99 seconds through lint and the tests (16:57:51 to 16:59:30 UTC, 2026-12-08), on commit 6f0f884.

## Drive it

Open it in a real browser: the Chromium and Playwright the container already has (`require('playwright')`, then `chromium.launch()`), at the sizes the change affects (see "Shoot what the change touches" in `visual-check`). Tap, click, type and press keys the way a person would, and find things by their label or role. Take a screenshot at deviceScaleFactor 1 for your own check, and save it in the scratchpad, never in the repo. The main screen, what it shows and how to use it:

None yet: Editors has no screen, so there is nothing to open or shoot. Until an `apps/` folder exists, a change here is
checked by its tests alone.

## The journeys

One line each, from a person's side: where it starts, the steps, and what they see at the end.

- None yet. The first editor app adds its journeys here, in the pull request that adds `apps/`.

## Stop it

Stop every server it started and clear what it wrote, so the next run starts clean.

Nothing is started, so nothing is stopped. Delete the clean checkout when done.

## When it breaks

A step that breaks or flakes is fixed in this skill first. Each known way a start or a step fails, what it looks like, and the fix:

- None known yet.
