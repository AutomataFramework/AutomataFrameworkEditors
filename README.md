# Automata Framework Editors

This repository is reserved for the 3D authoring studio. It currently contains development checks and no runnable editor.
See [Editors context](docs/queue.md) for the Framework work order and the game and studio workflow.

Use the [verification checklist](AGENTS.md#local-verification) to run lint, type checking and tests.
GitHub repeats these checks in `gate`. The separate `commit-authors` check validates commits and PR text on every PR and edit.

Framework owns the shared formats and runtime. The Framework shell uses Svelte 5, Tailwind CSS and anime.js.
Confirm editor dependencies when the first feature needs them. Keep Cloudflare Workers previews behind Cloudflare Access.
