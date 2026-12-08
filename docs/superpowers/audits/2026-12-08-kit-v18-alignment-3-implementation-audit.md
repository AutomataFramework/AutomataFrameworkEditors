# Kit v18 alignment, K-D (Editors): implementation audit 3

- Task: review Editors #26 (unit K-D of Framework `docs/superpowers/specs/2026-12-08-kit-v18-alignment-design.md`).
- Last commit: judged 6f0f884629b546bc974d056709f4d33bb2aa94a9 (base `main` d65912d).
- Next step: the builder fixes finding 1; this reviewer rechecks only that fix.
- Open decisions: none.

Reviewer: Fable 5.2, medium, fresh session. 2026-12-08 16:56 UTC (`date -u`). Lane 3. `REVIEW.md` was read from
`main` (d65912d). Editors has no feature map and is not in Graphify, so callers were found by search.

**Verdict: 6f0f884 FAIL: 1 important**

## What ran, at 6f0f884

| Check | Result |
| --- | --- |
| `.claude/kit/**` (but `differences.json`) against Framework 0022990, `diff -r -q` | same, every file |
| 19 `.kit` files against `mcthaydt/claude-md-kit` tag `v18` (rev-parse: 558b6826e62b1893c9358493c04b3118226fa722), `cmp` | same, all 19 |
| `kit-match.mjs`, `kit-match.test.ts`, `rules.mjs`, `rules.test.ts`, `permissions.test.ts`, `launch.mjs`, `check.mjs` against Framework 0022990, `cmp` | same, all 7 |
| `bun test ./.claude/hooks/` (Bun 1.4.5) | 119 pass, 0 fail, 714 expects, 5 files |
| `node .claude/hooks/rules.mjs --check` | "No blank left.", exit 0 |
| `pnpm lint`, `bun check` | both exit 0 |
| `grep` for a `<...>` blank in `verify` | none |
| `bun test` (plain, as `verify` says) | **exit 1: "0 test files matching"** (finding 1) |

## Acceptance criteria

1. Kit match test, fails by itself: PASS. Shown red in a scratch copy of 6f0f884, one change at a time, each put
   back after: one kit word changed in `CLAUDE.md` ("never deferred" to "never put off": names `CLAUDE.md:25`);
   a kit sentence cut from `staged-path` (names line 29); an unlisted line added to `release`; a code line of
   `rules.mjs` changed; a `verify` blank put back ("blank left: <known failures>"); a pinned `.kit` file edited
   (2 fail). No network: the test reads only repo files.
2. G1 to G12 and G15 gone: PASS (test green, "No blank left.").
3. Every check on enforce but `previewLink`: PASS. Read from `rules.json`: 17 checks `enforce`, `previewLink`
   `off` and named under `watching` with D1's answer. Red when moved: `bypassFlags` to `observe` ("is on observe,
   not enforce"); `checked` to `off`; `previewLink` to `observe` (the marker test in `rules.test.ts` fails, since
   `watching` says `off`); an unlisted key.
4. P1 (`planAudit`, `previewLink`) with Framework's tests: PASS (`rules.test.ts` is Framework's, byte for byte).
5. `owner-rules.md`: PASS. 23 lines added; 22 are word for word in Framework's file at 0022990, and D2's adds
   only "This replaces the 2026-12-01 16:04 UTC line", which is true here.
6. Rules-length test: PASS (in the 119; no limit changed).
7. Differences and gaps listed in the body: PASS. Every `reason` in `differences.json` names an owner rule with
   its date or P1/P2; none is without one.
8. `verify` has no `<...>` blank: PASS. But see finding 1.
- D1 test: PASS. In the scratch copy an empty `apps/` folder turns `no-screen.test.ts` red with both problems;
  with `previewLink` then set to `enforce`, `no-screen` still fails on `verify` and `kit-match` fails on
  `watching`, so all three must move together.
- D2, driven through the real hook with this repo's `rules.json` (the hook judged; nothing was sent to GitHub):
  not refused: `POST .../pulls/26/ccr/convert_to_draft` (also with `{owner}/{repo}`),
  `.../ccr/comments/123/resolve`, `.../requested_reviewers` (with `-X POST` and with fields alone),
  `.../comments/123/replies`. Refused (exit 2): `DELETE .../requested_reviewers`, `PATCH .../pulls/26 -f
  state=closed`, `-f base=other`, `POST .../reviews`, `PUT .../update-branch`, `POST .../merges`, `DELETE
  .../git/refs/heads/x`, a longer route, a method in a variable, `git commit --no-verify`, `git push --force`.

## Not as the plan wrote it

- `previewLink` keeps its marker instead of `""`: accepted. `refuse` in `rules.mjs` (lines 765 to 767) drops a
  check whose mode is `off`, so the check is off; and `no-screen.test.ts` asks for a marker once `apps/` exists.
- Graphify: Editors is not indexed (the `this-repo` skill says so); Reaches by search is right.

## Reaches

`kit-match.mjs` is imported only by `kit-match.test.ts`; `rules.mjs` only by `rules.test.ts`, and run by path from
`.claude/settings.json`, `launch.mjs` and CI's `rules` job. The body lists these. `.github/workflows/`,
`.claude/settings.json`, the `this-repo` skill and `queue.md` are untouched (empty diff). No caller left out.

## Findings

1. UNIT: `.claude/skills/verify/SKILL.md`, "Start it". TAG: Important. REQUIREMENT: Verification in `CLAUDE.md`
   and `verify` itself ("A step that breaks ... is fixed in this skill first"); Report honestly (measured, never
   typed). REASON: the third start command, `bun test`, fails on this commit. EVIDENCE: in a clean copy of
   6f0f884, `bun test` prints "error: 0 test files matching **{.test,.spec,_test_,_spec_}.{js,ts,jsx,tsx}" and
   exits 1: Bun does not look in dot folders, and the only tests are in `.claude/hooks/`. CI knows this
   (`ci.yml`: `if [ -d tests ]; then bun test; else bun test ./.claude/hooks/; fi`). A fresh session that follows
   the skill gets a red step, and under `check.mjs` the `testsPass` check, now on enforce, then holds its stop.
   EXPECTED: every command in the block passes on a clean clone. FIX: that line becomes
   `bun test ./.claude/hooks/` (with a word that plain `bun test` takes over once `tests/` exists, if wanted);
   only `.claude/skills/verify/SKILL.md`. Run the three commands from a clean clone to show it.
2. UNIT: `CLAUDE.md`, "Tests: `bun test`". TAG: Pre-existing (on `main`, untouched here). Same cause as 1: the
   line names a command that finds no tests today. For the queue; not this pull request's.
3. UNIT: the body's criterion 8. TAG: Nit. It says `verify` was "followed from a clean clone" but times only the
   install; say which commands ran.

## Edge cases

- Leaving mid-request: PASS. `rules.test.ts` covers the Stop hook letting go on `stop_hook_active` (in the 119).
- Slow or failed network: PASS. `kit-match` and `no-screen` read only files; ran with no network call. The hooks'
  "could not read" refusals are covered in `rules.test.ts`.
- The smallest phone: no screen is changed or reached; Editors has none. Nothing to run.
- WebKit: no screen; Editors' CI has no browser job. Nothing to run.

## CI at 6f0f884 (run 48111010319, all ended)

`checks (lint)` success; `checks (check)` success; `checks (test)` success; `rules` success; `commit-authors`
success; `gate` success. Six jobs, none red.

## Also checked

- Three commits, each by McThayDT <107786093+mcthaydt@users.noreply.github.com>, each with a `Checked:` line; no
  co-author or session trailer. The body ends "Requested by **McThayDT**". No live-state file at the head.
- Review focus 3 (ready and merge go through the blocking hooks) cannot be judged yet: the pull request is a draft.
