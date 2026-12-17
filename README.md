# Automata Framework Editors

This repository is reserved for the 3D authoring studio. It currently contains development checks and no runnable editor.
The [Framework queue](https://github.com/AutomataFramework/AutomataFramework/blob/main/docs/superpowers/queue.md)
sets the order of work. See [Editors context](docs/superpowers/queue.md) for the game and studio workflow.

Use the [verification checklist](AGENTS.md#verification-checklist) to run lint, type checking and tests.
The required CI gate also checks commit identities and PR text on pull requests and merge queue entries.

Framework owns the shared formats and runtime. The Framework shell uses Svelte 5, Tailwind CSS and anime.js.
Confirm editor dependencies when the first feature needs them. Keep Cloudflare Workers previews behind Cloudflare Access.
