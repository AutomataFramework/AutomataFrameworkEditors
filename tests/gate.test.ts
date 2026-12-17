import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

test("gate requires successful checks and skips identity only on main pushes", () => {
  const workflow = Bun.YAML.parse(readFileSync(".github/workflows/ci.yml", "utf8")) as {
    jobs: { gate: { needs: string[]; if: string; steps: { run: string }[] } };
  };
  const gate = workflow.jobs.gate;
  expect(gate.needs.sort()).toEqual(["checks", "commit-authors"]);
  expect(gate.if).toBe("always()");
  const script = gate.steps.at(-1)!.run;
  const results = ["success", "failure", "cancelled", "skipped", ""];
  for (const EVENT of ["pull_request", "merge_group", "push"]) {
    for (const CHECKS of results)
      for (const AUTHORS of results) {
        const { status } = spawnSync("bash", ["-e", "-c", script], { env: { EVENT, CHECKS, AUTHORS } });
        const pass = CHECKS === "success" && AUTHORS === (EVENT === "push" ? "skipped" : "success");
        expect(status, JSON.stringify({ EVENT, CHECKS, AUTHORS })).toBe(pass ? 0 : 1);
      }
  }
});
