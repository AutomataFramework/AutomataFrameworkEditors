# Owner rules

Every instruction the owner gives, one dated line each, written in the turn it is given (time from `date`), in the owner's words where they are short. Every session loads this file. A rule that changes how work runs also goes into the owner's own rule-change pull request that turn.

- 2026-11-27 04:32 UTC: Sessions may merge any pull request in Framework, Examples, Editors and Site once its reviews pass and CI is green, and report after (full scope in `history.md`).
- 2026-12-01 (handoff): Short, plain updates. Decision cards only when needed. Speed matters, but look and scale matter more.
- 2026-12-01 (handoff): The owner won't run commands. Use the owner's Mac (Remote Control, or the browser) for owner-side steps; never ask the owner to type secrets into a page.
- 2026-12-01 (handoff): Tell the owner whenever you break a rule.
- 2026-12-01 (handoff): Look work: "Fable designs, Opus plans, Sonnet builds", mockups first, owner picks. Sonnet builds is replaced by the 2026-12-02 03:46 UTC line.
- 2026-12-01 (handoff): Ask for product choices, money and new accounts. Everything else: do it and report.
- 2026-12-01 (handoff): Never name private games in public repos.
- 2026-12-01 (handoff): Input priority: touch first, then gamepad, then keyboard and mouse, with the Mac trackpad first class.
- 2026-12-01 (handoff): Finish roadmap Stages 1 to 4, through Release 0, by about the end of March 2027.
- 2026-12-01 15:44 UTC: "Set up Automata Framework with this kit and run it. It is App. What it is for: a framework to build games." Kit v8, `apps/` folder.
- 2026-12-01 15:45 UTC: Owner-only setup steps run on the owner's Mac through Remote Control (card). This bends the kit rule that nothing runs on the owner's computer for a public repo, for repo settings only.
- 2026-12-01 15:45 UTC: Recap time zone is Central (America/Chicago) (card).
- 2026-12-01 15:45 UTC: Cloudflare Workers Paid, $5 a month, approved for preview links (card).
- 2026-12-01 15:45 UTC: GitHub org stays on Free; Editors has no branch protection or auto-merge, and the owner merges its pull requests by hand (card).
- 2026-12-01 15:45 UTC: Graphify: "not the site, but everything else": index Framework, Examples and Editors on the Free plan.
- 2026-12-01 15:46 UTC: Fresh-agent check runs capped at $25 a month of API spend (card).
- 2026-12-01 15:57 UTC: "You have permission to branch rules, hook launcher install, Workers Paid at $5 a month, creating the Graphify and Cloudflare tokens as GitHub secrets, Zero Trust, and the Cloudflare GitHub app"
- 2026-12-01 16:04 UTC: The hook check `bypassFlags` is set to observe so cloud sessions can open, ready and merge pull requests through `gh api` (card).
- 2026-12-01 16:04 UTC: Graphify's last free slot goes to Examples, so Editors is not indexed (card). This replaces the 15:45 line for Editors. 16:17 UTC: "remove EditorsV1 from Graphify" to free that slot.
- 2026-12-01 15:46 UTC: No store accounts yet; Stage 1 exports use free signing and emulators until the first game ships to a store (card).
- 2026-12-01 16:07 UTC: Naming the owner's private game in a public repo is a soft rule now: "I don't really care if [it] is named, but try to avoid it." Avoid it; a slip is minor and needs no history rewrite.
- 2026-12-01 16:34 UTC: "Use established programming and architectural design patterns whenever it makes sense to." Game patterns reference: https://gameprogrammingpatterns.com/contents.html
- 2026-12-01 16:34 UTC: Fix the two hook gaps Graphify found on Framework #27 (launcher fails open; GraphQL merge via a variable) in a follow-up pull request (card).
- 2026-12-01 16:39 UTC: "The game programming patterns should also used for the framework itself": Stage 1a, which moves the built code onto the stack, starts with an audit of refactor opportunities for design patterns.
- 2026-12-01 16:47 UTC: Editors goes public for now ("we'll go private once we get real work done"), instead of a GitHub Team upgrade; it gets the same main ruleset and merge queue as the other repos. Replaces the 15:45 line on Editors.
- 2026-12-01 16:49 UTC: "Yes to both" (Stage 0 spike card): one test room server on the owner's Fly.io account, smallest machine, stopped when idle, stop and report past $5 a month; one test game on the owner's Ruken maker account, test play only, never sent live, with the room host as its one website.
- 2026-12-01 17:21 UTC: "You don't need to ask me permission to merge things": no merge cards. Merge once the review passes and CI is green, then report.
- 2026-12-01 19:31 UTC: "assume they pass, but mark that we didn't actually do it; we also don't have iphone, just ipad": the owner has an iPad, not an iPhone, so Apple mobile checks use iPad Safari. A check the owner chooses to skip is written "assumed to pass, not tested", never as passed.
- 2026-12-01 20:16 UTC: "yes" to fewer GitHub prompts (allow rules for quoted org endpoints, `search/` and `-X GET` reads, spec `2026-12-01-gh-read-allow-rules-design.md` in Framework). How to write commands so they match: one command per Bash call (no `;`, `&&`, pipes into loops or `for` loops); `gh api` with the endpoint first, unquoted, flags after; a read with fields is `gh api -X GET <endpoint> -f …` (fields alone make it a POST); merge with `gh pr merge N --merge --auto`, or in the cloud, where GraphQL is blocked, `gh api repos/<owner>/<repo>/pulls/N/ccr/auto_merge -X PUT -f merge_method=merge`.
- 2026-12-02 03:46 UTC: "replace sonnet with opus for implementation": builders and fixers run on Opus 5.5, medium effort (high for a job marked hard or after a medium try fails), never Sonnet, as Settings in CLAUDE.md says. Look work is now "Fable designs, Opus plans, Opus builds". This replaces the Sonnet part of the 2026-12-01 Look work line.
- 2026-12-08 12:20 UTC: "we don't use sonnet anymore, we use opus instead". No role, setting, scheduled task or workflow default uses Sonnet; where a model is needed and Settings in CLAUDE.md names none, it is Opus 5.5.
