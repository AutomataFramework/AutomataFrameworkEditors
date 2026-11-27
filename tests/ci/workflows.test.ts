// The workflows run only where the gate can start a machine: never on GitHub's own runners (this
// repo is private), and each run's pod holds exactly one runner per job that asks for it.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";

const DIR = ".github/workflows";
const files = readdirSync(DIR).filter((f) => f.endsWith(".yml"));

interface Job {
  "runs-on": string | string[];
  "timeout-minutes"?: number;
  steps: { uses?: string; env?: Record<string, string> }[];
}

const jobsOf = (f: string) =>
  (Bun.YAML.parse(readFileSync(`${DIR}/${f}`, "utf8")) as { jobs: Record<string, Job> }).jobs;

describe.each(files)("%s", (f) => {
  const jobs = jobsOf(f);
  const labelled = Object.entries(jobs);

  test("parses and has jobs", () => {
    expect(labelled.length).toBeGreaterThan(0);
  });

  test("every job runs on its own run's pod only: no GitHub-hosted label, no bare self-hosted", () => {
    for (const [name, job] of labelled) {
      const on = [job["runs-on"]].flat();
      expect(on, name).not.toContain("self-hosted");
      expect(on, name).toContain("ae-ci-${{ github.run_id }}-${{ github.run_attempt }}");
      for (const l of on) expect(/ubuntu|windows|macos/.test(l), `${name}: ${l}`).toBe(false);
    }
  });

  test("one job asks for the pod, and for one runner per job", () => {
    const starters = labelled.flatMap(([, job]) => [job["runs-on"]].flat().filter((l) => /^ae-ci-n\d+$/.test(l)));
    expect(starters).toHaveLength(1);
    expect(starters[0]).toBe(`ae-ci-n${labelled.length}`);
  });

  test("every job has a time limit within the pod's (20 minutes at most)", () => {
    for (const [name, job] of labelled) {
      expect(job["timeout-minutes"], name).toBeGreaterThan(0);
      expect(job["timeout-minutes"], name).toBeLessThanOrEqual(20);
    }
  });

  test("every action is pinned to a full commit", () => {
    for (const [name, job] of labelled) {
      for (const s of job.steps) if (s.uses) expect(s.uses, name).toMatch(/@[0-9a-f]{40}$/);
    }
  });
});

test("no job of the gate uses a secret, so a pull request's code never sees one", () => {
  expect(readFileSync(`${DIR}/gate.yml`, "utf8")).not.toContain("secrets.");
});

test("the Worker deploys from main only, even when started by hand", () => {
  const deploy = jobsOf("gate-worker.yml")["deploy"] as Job & { if?: string };
  expect(deploy.if).toBe("github.ref == 'refs/heads/main'");
});
