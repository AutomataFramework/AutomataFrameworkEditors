# Editors context

The [Framework queue](https://github.com/AutomataFramework/AutomataFramework/blob/main/docs/superpowers/queue.md)
is the single work list. Its order is 10a, 10b, public launch of the core examples only with explicit owner approval,
14 through 14b, Pre-15, then 3D. There is no active 2D editor work.

After Framework upgrades to kit v22, follow its queue at `docs/queue.md`. See the local [owner rules](owner-rules.md) for past decisions.

## Once Framework reaches 3D

Prove the shared JSON scene in Framework first. Every game feature exposed in the studio must also work entirely
through code. Game data stays in JSON. Reserve TOML for local editor settings.

Alternate between the game and the studio, one capability at a time.

1. Build a playable part of the game.
2. Identify what the creator needs to control by hand in that scene.
3. Add just that capability to the studio.
4. Return to the same scene, use the new control and verify the playable result. Repeat from the game.

World, Characters, Feel, Sound, Story, Screens and Data are candidate workspaces in one 3D studio. In World,
plan view, 3D view and the game camera share the same selection. Let creators place objects freely. Show the
gap between objects so the creator can judge the distance and decide whether to move anything.

Design for landscape tablets first, support PC and treat landscape phones as optional. Before the first screen
ships, add private preview verification and document how to run it.
