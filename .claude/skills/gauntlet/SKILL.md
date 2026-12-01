---
name: gauntlet
description: Use when a new slice starts: the slice is built with the Gauntlet loop, a lead with a builder and a separate critic for each piece, judged against a bar.
---

# Gauntlet

Every new slice is built with the Gauntlet loop: a lead splits the slice into the smallest pieces that can be improved and judged on their own, and each piece gets a builder and a separate critic with fresh context, who compares the real output with the bar and sends the biggest gap back for another round.

- **The bar** for this project is not set yet: the coordinator proposes one per slice in one sentence and sends it to the owner as a decision card. The critic compares against it in a blind A/B comparison when possible: our screen and the bar's, names and logos covered, labeled A and B in a random order. A bar the owner has not set is proposed by the coordinator in one sentence and goes to the owner as a decision card.
- **Limits.** The slice inherits the limits in Settings: the slice rounds, the session limits and the writer limit. A round is build, judge, fix, and the critic judges the fix; a fix nobody judged never passes. Out of rounds with a blocking defect left, the slice is reported incomplete, with the bar reached, the evidence and what is open.
- **Threads.** Builders, critics and required reviews are separate threads, started by the coordinator on the models Settings names. The lead only reads, but takes a code-writing place; its builders count as writing code.
- The slice ends like any other, in the order `staged-path` gives under Slice end.

The coordinator fills in the two blanks below, `[GOAL]` with the slice's goal and `[OPTIONAL REFERENCES]` with the bar above, runs this prompt once, and adds one line to the prompt it hands the slice lead, so the limit travels with it: "Stop after N rounds and report the bar reached, the evidence and what is left", with N the slice rounds in Settings. That line wins over anything in the prompt about rounds. It is Matt Shumer's Claude of Duty prompt, with the models added:

I want to run a Gauntlet Loop for this goal:

[GOAL]

Possible references or quality bars:

[OPTIONAL REFERENCES]

Choose the strongest concrete bar that an agent can actually inspect and compare its work against. If I have not supplied one, propose a useful comp or measurement that plays the same role for this task that real Call of Duty screenshots played for Matt Shumer's Claude of Duty game (read the prompt: https://github.com/mshumer/Claude-of-Duty/blob/main/prompt.md). Explain the bar in one sentence.

Then write a short prompt for Claude Code or Codex in the style of Matt's prompt (minimal is better here, we want the agent to decide the specifics!).

Give the lead agent the goal and the bar, but let it choose the approach. Tell it to divide the goal into the smallest pieces that can be improved and judged independently. For each important piece, it should fan out a builder and a separate critic with fresh context.

Each critic must inspect the real output, compare it directly with the bar—using a blind A/B comparison when possible—identify the biggest remaining gap, and send it back for another round. Keep looping until our output wins or I stop the run.

Have the lead agent send progress updates, early playable previews and material decisions to the coordinator, following the owner visibility rules.

The lead orchestrates. It runs on the model and effort Settings names for the slice lead, splits the work and writes a self-contained brief (goal, the files it owns, what it waits on, acceptance check, branch) for each builder and critic, and the coordinator starts each one as its own thread on the model and effort Settings names for its role. The lead's first step is sending builder briefs, not building. Do not prescribe the architecture, exact decomposition, or a fixed number of rounds. Keep the final prompt short, just like Matt's.
