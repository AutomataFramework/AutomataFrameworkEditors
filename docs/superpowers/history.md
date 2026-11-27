# History

## Setup

- Rules kit: the apps kit from https://mcthaydt.com/prompts/claude-md-apps/, installed 2026-11-27 (slice 0).
- Superpowers: 7.0.2 (the version this session loaded, read from its plugin.json on 2026-11-27); its testing skills are dropped from the kits (thread "Drop Superpowers testing skills from kits", 2026-11-27).

## Standing permissions

- Merging (the owner's decision card in the project thread "Set up Editors repo and RunPod CI", 2026-11-27 04:06 UTC): a session merges a pull request in lane 1 or 2, or a lane 3 change to CI workflow files or the gate's own code, once `gate` is green on its head and its lane's reviews and audits are done, and reports after. Every other lane 3 change still needs the owner's word.
- Merge guard setting (the owner's decision card in the same thread, 2026-11-27 05:06 UTC): `mergeGreen.statuses` in `.claude/hooks/rules.json` goes from `["gate"]` (a form the hook cannot read; `gate` here is a check run, not a commit status) to `[]`, as in the Site repo. The merging session checks `gate`'s check run on the head itself before each merge.

## Flaky tests

None yet.

## Lessons

None yet.
