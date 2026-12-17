import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

function workflow(name: string) {
  return Bun.YAML.parse(readFileSync(`.github/workflows/${name}.yml`, "utf8")) as {
    on: { pull_request: { types: string[] }; push?: { branches: string[] } };
    concurrency: { group: string };
    jobs: Record<
      string,
      { if?: string; steps: { run?: string; if?: string; "continue-on-error"?: boolean; with?: { ref?: string } }[] }
    >;
  };
}

test("every code event runs the same required gate, edits cannot replace it", () => {
  const ci = workflow("ci");
  expect(ci.on).toEqual({
    pull_request: { types: ["opened", "synchronize", "reopened"] },
    push: { branches: ["main"] },
  });
  const gate = ci.jobs.gate!;
  expect(gate.if).toBeUndefined();
  const commands = gate.steps.filter((step) => step.run);
  expect(commands.map((step) => step.run)).toEqual([
    "pnpm install --frozen-lockfile",
    "pnpm lint",
    "pnpm exec bun check",
    "pnpm exec bun test",
  ]);
  for (const step of commands) {
    expect(step.if).toBeUndefined();
    expect(step["continue-on-error"]).toBeUndefined();
  }
});

test("identity and text checks use trusted code and separate concurrency on edits", () => {
  const metadata = workflow("commit-authors");
  expect(metadata.on.pull_request.types.sort()).toEqual(["edited", "opened", "reopened", "synchronize"]);
  expect(metadata.concurrency.group).not.toEqual(workflow("ci").concurrency.group);
  const steps = metadata.jobs["commit-authors"]!.steps;
  expect(steps[0]?.with?.ref).toMatch(/^\$\{\{ github\.event\.pull_request\.base\.sha \}\}$/);
  expect(steps.at(-1)?.run).toBe("node scripts/check-commit-authors.ts");
});
