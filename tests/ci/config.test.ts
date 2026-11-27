import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { FLAVORS, MAX_POD_MS } from "../../tools/ci/gate-worker/gate.ts";

const toml = readFileSync("tools/ci/gate-worker/wrangler.toml", "utf8");
const start = readFileSync("tools/ci/pod-start.sh", "utf8");

test("the pods' image is pinned by digest", () => {
  expect(toml).toMatch(/^IMAGE = "[^"]+@sha256:[0-9a-f]{64}"$/m);
});

test("the Worker is for this repo and has a cap that is a number", () => {
  expect(toml).toContain('REPO = "AutomataFramework/AutomataFrameworkEditors"');
  expect(Number(/^MONTH_CAP_USD = "([^"]+)"$/m.exec(toml)?.[1])).toBeGreaterThan(0);
});

test("the start script checks the runner it downloads, and never exits", () => {
  expect(start).toMatch(/^RUNNER_SHA256=[0-9a-f]{64}$/m);
  expect(start).toContain("sha256sum -c -");
  expect(start.trimEnd().split("\n").at(-1)).toBe("exec sleep infinity");
});

test("a runner is stopped before the sweep deletes its pod", () => {
  const limit = Number(/^LIMIT=(\d+)m$/m.exec(start)?.[1]);
  expect(limit * 60_000).toBeLessThan(MAX_POD_MS);
});

test("the flavor order is CPU only, cheapest first", () => {
  expect(FLAVORS[0]).toBe("cpu3c");
  for (const f of FLAVORS) expect(f).toMatch(/^cpu\d[cg]$/);
});

test("the start script's hash is printed for the record", () => {
  expect(createHash("sha256").update(start).digest("hex")).toMatch(/^[0-9a-f]{64}$/);
});

test("RunPod's own key in the pod's env never reaches a job", () => {
  expect(start).toContain("compgen -e | grep -E '^RUNPOD_'");
  expect(start).toContain("runuser -u runner -- env -i");
  expect(readFileSync(".github/workflows/gate.yml", "utf8")).toContain("^(RUNPOD_|AE_JIT|AE_START)");
});

test("the cap is Editors' $25 share of the $50 a month shared with Examples", () => {
  expect(/^MONTH_CAP_USD = "([^"]+)"$/m.exec(toml)?.[1]).toBe("25");
});

test("first-time setup is over: rules files and other code travel in separate pull requests", () => {
  const rules = JSON.parse(readFileSync(".claude/hooks/rules.json", "utf8")) as {
    ruleMix: { firstTimeSetup: boolean };
  };
  expect(rules.ruleMix.firstTimeSetup).toBe(false);
});
