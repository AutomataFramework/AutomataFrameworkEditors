---
name: visual-check
description: Use when a change touches screens, layout, copy that people read, or anything a person looks at.
---

# Visual check

This runs on its own whenever a change touches what people look at: the diff touches screen files or copy, or a picture moved. A pull request that touches what people see is not green until this check is done and its fixes are made. The owner still gives final acceptance once, as part of the finished result.

A small change (a copy fix, one screen) gets step 1 only, by the session that made it. A set of screens or a slice, the first one included, gets a fresh reviewer, and the session that built the screens fixes what it found, in the same pull request.

## Approved pictures

- There is an approved picture of every screen at the 3 sizes of the device matrix in Settings, signed in and signed out where the screen differs. Moving screens are shot at set moments (still frames, fonts loaded, frozen clocks, changing counts masked), so the same code gives the same picture. Play is also shot twice, 3 s apart: what should move must move.
- CI compares every screen the change reaches with its approved picture. A pixel change fails CI until the owner approves the new picture on the screens page. Every changed picture waits for the owner on the screens page before merge; the approval is one line under the `## Approved screens` heading of `docs/superpowers/history.md`, `- <date>, #<number> at <sha7>: <screens>`, and the hooks read it from `main`. A picture is never re-recorded to hide a defect.

## Shoot what the change touches

Reviews cover only the screens a change touches, at the sizes it affects. Copy and fonts are shot at the smallest size, where words wrap first. A shared style, token or component is shot on every screen it reaches, at every size of the device matrix. Where a program can tell from the changed files which screens a change reaches, it picks them.

## Before the build: a layout sketch

A brief that adds or changes a screen carries a box sketch of it, in the spec or the pull request body: the main action, the panels and the way back, at the smallest and largest device. No pixel designs and no approval of the look before the build. A built screen that differs from it is a defect unless the pull request names the reason.

## Slice end

Do not move to the next slice without one design round (Settings) on the screens and sizes the slice changed: shoot them, a fresh reviewer checks every screenshot one by one, never a sample, and the session that built them fixes what it found. Then the screens page goes to the owner once.

## Screens page

The coordinator shows the screens page once at the end of every slice, after the design round and before the owner's walk; between slice ends, a pull request that changes a picture puts just its changed pictures on it. It is one link, grouped by flow in the order a person meets them, each screen at each size shot, labeled with its name and commit, old and new side by side where one changed. It is for viewing, not keeping: once the owner has looked at it, its pictures are no longer needed, nothing keeps a copy of them, and the coordinator deletes the page where the runtime can (or lists it for the owner to delete). Approvals name each screen and its commit, never a picture, and a later look shoots the screens again.

## Skip what is already approved

Each step looks only at screens the owner has not approved yet. A screen's approval ends when anything that affects it changes: its own files, shared styles, shared components or behavior.

## Reviews in batches

A review of many screens runs in batches within the session limit in Settings, each with a fresh reviewer on the same commit, looking at every screenshot in its batch. Reviewers measure what can be measured (contrast, overlap, sizes and positions) from the pixels and judge by eye only the rest. A thing 20 px or less off its mockup, or rewrapped, is a nit.

## The steps

1. **Words-and-design check:** at the sizes the change affects. Could a drunk grandma understand every word? Plain words, one main action visible without scrolling, buttons big enough for a thumb. Then layout and polish.
2. **End-to-end walk:** the slice-end walk (`review`), read here. No screen is a dead end, and every error says what to do next.
3. **Last look:** after the fixes, by the same reviewer, on what the fixes touched, within the tries in Settings.

Steps 1 and 2 run side by side and judge against the acceptance criteria; step 3 waits for the fixes.
