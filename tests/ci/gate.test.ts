import { describe, expect, test } from "bun:test";
import {
  EXAMPLES_MAX_POD_MS,
  FALLBACK_COST_PER_HR,
  handle,
  MAX_POD_MS,
  MAX_PODS,
  ONLINE_MS,
  preflight,
  PREFLIGHT,
  storeLedger,
  sweep,
} from "../../tools/ci/gate-worker/gate.ts";
import { delivery, depsOf, envOf, memoryStore, queued, REPO, STARTER, world } from "./fakes.ts";

const T0 = Date.parse("2026-11-27T04:00:00Z");

const posts = (w: ReturnType<typeof world>, pathEnd: string) =>
  w.seen.filter((s) => s.method === "POST" && new URL(s.url).pathname.endsWith(pathEnd));

describe("a starter job", () => {
  test("starts one pod holding one runner per job, with main's start script", async () => {
    const env = await envOf();
    const w = world();
    const out = await handle(await delivery(env, "workflow_job", queued(STARTER)), env, depsOf(w, { t: T0 }));
    expect(out.status).toBe(201);
    const jit = posts(w, "/generate-jitconfig");
    expect(jit).toHaveLength(3);
    expect(jit.every((j) => JSON.stringify((j.body as { labels: string[] }).labels) === JSON.stringify(STARTER))).toBe(
      true,
    );
    const pod = posts(w, "/v2/pods");
    expect(pod).toHaveLength(1);
    const body = pod[0]?.body as {
      name: string;
      image: string;
      env: Record<string, string>;
      cpu: { id: string };
    };
    expect(body.name).toStartWith("ae-ci-77-1-");
    expect(body.image).toBe(env.IMAGE);
    expect(body.env["AE_JIT"]).toBe("jit-1 jit-2 jit-3");
    expect(atob(body.env["AE_START"] ?? "")).toBe("#!/usr/bin/env bash\necho start\n");
    // No key of the gate reaches the pod.
    expect(JSON.stringify(body)).not.toContain(env.RUNPOD_API_KEY);
    expect(JSON.stringify(body)).not.toContain("inst-token");
    expect(pod[0]?.auth).toBe(`Bearer ${env.RUNPOD_API_KEY}`);
  });

  test("a second delivery for the same run starts nothing", async () => {
    const env = await envOf();
    const w = world();
    const deps = depsOf(w, { t: T0 });
    await handle(await delivery(env, "workflow_job", queued(STARTER)), env, deps);
    const again = await handle(await delivery(env, "workflow_job", queued(STARTER)), env, deps);
    expect(again.status).toBe(200);
    expect(posts(w, "/v2/pods")).toHaveLength(1);
  });

  test("a job without the count label starts nothing", async () => {
    const env = await envOf();
    const w = world();
    const out = await handle(await delivery(env, "workflow_job", queued(["ae-ci-77-1"])), env, depsOf(w, { t: T0 }));
    expect(out.status).toBe(202);
    expect(w.seen).toHaveLength(0);
  });

  test("a label naming another run is refused", async () => {
    const env = await envOf();
    const w = world();
    const out = await handle(
      await delivery(env, "workflow_job", queued(["ae-ci-5-1", "ae-ci-n3"])),
      env,
      depsOf(w, { t: T0 }),
    );
    expect(out.status).toBe(400);
    expect(w.seen).toHaveLength(0);
  });

  test("a bad signature is refused before anything is read", async () => {
    const env = await envOf();
    const w = world();
    const d = await delivery(env, "workflow_job", queued(STARTER));
    const out = await handle({ ...d, signature: `sha256=${"0".repeat(64)}` }, env, depsOf(w, { t: T0 }));
    expect(out.status).toBe(401);
    expect(w.seen).toHaveLength(0);
  });

  test("another repository's job is ignored", async () => {
    const env = await envOf();
    const w = world();
    const job = { ...queued(STARTER), repository: { full_name: "someone/else" } };
    const out = await handle(await delivery(env, "workflow_job", job), env, depsOf(w, { t: T0 }));
    expect(out.status).toBe(202);
    expect(w.seen).toHaveLength(0);
  });
});

describe("refusals", () => {
  test("a fork's run gets no pod and no runner, and is cancelled with a reason on its commit", async () => {
    const env = await envOf();
    const w = world({
      runs: {
        "77": {
          event: "pull_request",
          status: "queued",
          head_sha: "sha77",
          head_repository: { full_name: "stranger/fork" },
        },
      },
    });
    const out = await handle(await delivery(env, "workflow_job", queued(STARTER)), env, depsOf(w, { t: T0 }));
    expect(out.status).toBe(503);
    expect(posts(w, "/generate-jitconfig")).toHaveLength(0);
    expect(posts(w, "/v2/pods")).toHaveLength(0);
    expect(posts(w, "/statuses/sha77")).toHaveLength(1);
    expect(posts(w, "/actions/runs/77/force-cancel")).toHaveLength(1);
  });

  test("past the month's cap no pod starts", async () => {
    const env = await envOf({ MONTH_CAP_USD: "1" });
    const w = world();
    const store = memoryStore();
    await store.put("spent:2026-11", 1.5);
    const out = await handle(await delivery(env, "workflow_job", queued(STARTER)), env, depsOf(w, { t: T0 }, store));
    expect(out.status).toBe(503);
    expect(out.text).toContain("cap");
    expect(posts(w, "/v2/pods")).toHaveLength(0);
    expect(posts(w, "/actions/runs/77/force-cancel")).toHaveLength(1);
  });

  test("a cap that is not a number starts nothing", async () => {
    const env = await envOf({ MONTH_CAP_USD: "fifty" });
    const w = world();
    const out = await handle(await delivery(env, "workflow_job", queued(STARTER)), env, depsOf(w, { t: T0 }));
    expect(out.status).toBe(503);
    expect(posts(w, "/v2/pods")).toHaveLength(0);
  });

  test(`no more than ${MAX_PODS} CI pods are alive at once`, async () => {
    const env = await envOf();
    const pods = Array.from({ length: MAX_PODS }, (_, i) => ({
      id: `p${i}`,
      name: `ae-ci-${i}-1-x`,
      createdAt: new Date(T0).toISOString(),
    }));
    const w = world({ pods });
    const out = await handle(await delivery(env, "workflow_job", queued(STARTER)), env, depsOf(w, { t: T0 }));
    expect(out.status).toBe(503);
    expect(posts(w, "/v2/pods")).toHaveLength(0);
  });

  test("when no flavor has stock, the runners made for it are deleted and the run is cancelled", async () => {
    const env = await envOf();
    const w = world({ refuse: { cpu3c: 500, cpu3g: 500, cpu5c: 500 } });
    const out = await handle(await delivery(env, "workflow_job", queued(STARTER)), env, depsOf(w, { t: T0 }));
    expect(out.status).toBe(503);
    const deletes = w.seen.filter((s) => s.method === "DELETE" && s.url.includes("/actions/runners/"));
    expect(deletes).toHaveLength(3);
    expect(posts(w, "/actions/runs/77/force-cancel")).toHaveLength(1);
  });

  test("falls back to the next flavor when the first has no stock", async () => {
    const env = await envOf();
    const w = world({ refuse: { cpu3c: 500 } });
    const out = await handle(await delivery(env, "workflow_job", queued(STARTER)), env, depsOf(w, { t: T0 }));
    expect(out.status).toBe(201);
    expect(out.text).toContain("cpu3g");
  });
});

describe("a run's end", () => {
  test("deletes that run's pod only and books what it cost", async () => {
    const env = await envOf();
    const clock = { t: T0 };
    const w = world({
      pods: [{ id: "other", name: "ruken-runner", createdAt: new Date(T0).toISOString() }],
    });
    const store = memoryStore();
    const deps = depsOf(w, clock, store);
    await handle(await delivery(env, "workflow_job", queued(STARTER)), env, deps);
    clock.t = T0 + 30 * 60_000;
    const done = {
      action: "completed",
      repository: { full_name: REPO },
      workflow_run: { id: 77, run_attempt: 1 },
    };
    const out = await handle(await delivery(env, "workflow_run", done), env, deps);
    expect(out.text).toStartWith("stopped ae-ci-77-1-");
    expect(w.pods.map((p) => p.name)).toEqual(["ruken-runner"]);
    // Half an hour at the fake's $0.06 an hour.
    expect(await storeLedger(store).spent(clock.t)).toBeCloseTo(0.03, 6);
  });
});

describe("the sweep", () => {
  test("deletes pods of ended runs and pods older than any run, and nothing else", async () => {
    const env = await envOf();
    const now = T0 + 2 * MAX_POD_MS;
    const at = (t: number) => new Date(t).toISOString();
    const w = world({
      pods: [
        { id: "a", name: "ae-ci-77-1-k1", createdAt: at(now - 5 * 60_000) },
        { id: "b", name: "ae-ci-78-1-k2", createdAt: at(now - 5 * 60_000) },
        { id: "c", name: "ae-ci-79-1-k3", createdAt: at(now - MAX_POD_MS - 60_000) },
        { id: "d", name: "ruken-runner", createdAt: at(T0) },
        { id: "e", name: "ax-ci-1-1-k", createdAt: at(T0) },
      ],
      runs: {
        "77": {
          event: "pull_request",
          status: "in_progress",
          head_sha: "s",
          head_repository: { full_name: REPO },
        },
        "78": {
          event: "pull_request",
          status: "completed",
          head_sha: "s",
          head_repository: { full_name: REPO },
        },
        "79": {
          event: "pull_request",
          status: "in_progress",
          head_sha: "s",
          head_repository: { full_name: REPO },
        },
      },
    });
    await sweep(env, depsOf(w, { t: now }));
    // "e" is an old Examples pod: swept too since 2026-11-27 (see the next test).
    expect(w.pods.map((p) => p.id).sort()).toEqual(["a", "d"]);
  });

  test("deletes Examples pods past their age by label time, else createdAt, and keeps young ones and the ledger", async () => {
    const env = await envOf();
    const store = memoryStore();
    const ledger = storeLedger(store);
    await ledger.started({ id: "mine", name: "ae-ci-9-1-x", costPerHr: 1, createdAt: T0 });
    const now = T0 + 2 * MAX_POD_MS;
    const at = (t: number) => new Date(t).toISOString();
    const label = (t: number) => `ax-ci-5-1-${t.toString(36).padStart(8, "0")}abcd`;
    const over = now - EXAMPLES_MAX_POD_MS - 60_000;
    const under = now - EXAMPLES_MAX_POD_MS + 60_000;
    const w = world({
      pods: [
        { id: "mine", name: "ae-ci-9-1-x", createdAt: at(now - 60_000) },
        { id: "old_label", name: label(over), createdAt: at(now) },
        { id: "young_label", name: label(under), createdAt: at(T0) },
        { id: "old_replacement", name: `${label(over)}-2`, createdAt: at(now) },
        { id: "old_created", name: "ax-ci-6-1-k", createdAt: at(over) },
        { id: "young_created", name: "ax-ci-7-1-k", createdAt: at(under) },
        { id: "unknown", name: "ax-ci-8-1-k", createdAt: "" },
        { id: "other", name: "ruken-runner", createdAt: at(T0) },
      ],
      runs: {
        "9": { event: "pull_request", status: "in_progress", head_sha: "s", head_repository: { full_name: REPO } },
      },
    });
    const out = await sweep(env, depsOf(w, { t: now }, store));
    expect(w.pods.map((p) => p.id).sort()).toEqual(["mine", "other", "unknown", "young_created", "young_label"]);
    expect(out.text).toContain(`swept examples ${label(over)} ${label(over)}-2 ax-ci-6-1-k`);
    expect(await ledger.live()).toEqual(["mine"]);
  });

  test("deletes an old Examples pod when this gate has no pod and every GitHub call fails", async () => {
    const env = await envOf();
    const now = T0 + 2 * MAX_POD_MS;
    const at = (t: number) => new Date(t).toISOString();
    const w = world({
      pods: [
        { id: "old", name: "ax-ci-6-1-k", createdAt: at(now - EXAMPLES_MAX_POD_MS - 60_000) },
        { id: "other", name: "ruken-runner", createdAt: at(T0) },
      ],
    });
    const deps = depsOf(w, { t: now });
    const fetch = deps.fetch;
    deps.fetch = async (input, init) =>
      new URL(String(input)).host === "api.github.com" ? new Response("down", { status: 503 }) : fetch(input, init);
    const out = await sweep(env, deps);
    expect(w.pods.map((p) => p.id)).toEqual(["other"]);
    expect(out.text).toContain("swept examples ax-ci-6-1-k");
  });

  test("stops counting a pod that was deleted by hand", async () => {
    const env = await envOf();
    const store = memoryStore();
    const ledger = storeLedger(store);
    await ledger.started({ id: "gone", name: "ae-ci-1-1-x", costPerHr: 1, createdAt: T0 });
    await sweep(env, depsOf(world(), { t: T0 + 3_600_000 }, store));
    expect(await ledger.live()).toEqual([]);
    expect(await ledger.spent(T0 + 10 * 3_600_000)).toBeCloseTo(1, 6);
  });
});

describe("the ledger", () => {
  test("claims a key once", async () => {
    const ledger = storeLedger(memoryStore());
    expect(await ledger.claim("1-1")).toBe(true);
    expect(await ledger.claim("1-1")).toBe(false);
  });

  test("counts live pods by the hour and books stopped ones to their month", async () => {
    const ledger = storeLedger(memoryStore());
    await ledger.started({ id: "p", name: "n", costPerHr: 0.5, createdAt: T0 });
    expect(await ledger.spent(T0 + 2 * 3_600_000)).toBeCloseTo(1, 6);
    await ledger.stopped("p", T0 + 3_600_000);
    expect(await ledger.spent(T0 + 10 * 3_600_000)).toBeCloseTo(0.5, 6);
    // A new month starts at zero.
    expect(await ledger.spent(Date.parse("2026-12-02T00:00:00Z"))).toBe(0);
  });
});

describe("the deploy's key check", () => {
  test("passes when every call the Worker makes is allowed, and makes nothing", async () => {
    const env = await envOf();
    const w = world();
    const d = await delivery(env, "preflight", {});
    const out = await preflight(d, env, depsOf(w, { t: T0 }));
    expect(out).toEqual({ status: 200, text: `ok: ${PREFLIGHT(REPO).length} calls allowed` });
    expect(w.pods).toHaveLength(0);
  });

  test("names each call a key may not make", async () => {
    const env = await envOf();
    const w = world({ forbid: ["POST /v2/pods", `DELETE /repos/${REPO}/actions/runners/0`] });
    const out = await preflight(await delivery(env, "preflight", {}), env, depsOf(w, { t: T0 }));
    expect(out.status).toBe(503);
    expect(out.text).toContain("POST /v2/pods answered 403");
    expect(out.text).toContain("actions/runners/0 answered 403");
  });

  test("an unsigned request is refused", async () => {
    const env = await envOf();
    const out = await preflight({ signature: null, body: "{}" }, env, depsOf(world(), { t: T0 }));
    expect(out.status).toBe(401);
  });

  test("every call the gate's code makes is in the check", () => {
    const src = Bun.file("tools/ci/gate-worker/gate.ts");
    return src.text().then((text) => {
      const code = text.slice(0, text.indexOf("export const PREFLIGHT"));
      const calls = [...code.matchAll(/(?:gh|rp)(?:<[^>]+>)?\("(GET|POST|DELETE)", `([^`]+)`/g)].map(
        (m) => `${m[1]} ${m[2]}`,
      );
      expect(calls.length).toBeGreaterThan(5);
      const checked = PREFLIGHT("${env.REPO}").map((c) => `${c.method} ${c.path}`);
      const shape = (s: string) =>
        s
          .replace(/\$\{[^}]+\}/g, "X")
          .replace(/\?.*$/, "")
          .replace(/\/(0+|ae-preflight-none)(?=\/|$)/g, "/X");
      for (const c of calls) expect(checked.map(shape), c).toContain(shape(c));
    });
  });
});

describe("audit round 1 fixes", () => {
  test("runners are registered with the run's own labels only, never self-hosted", async () => {
    const env = await envOf();
    const w = world();
    await handle(await delivery(env, "workflow_job", queued(STARTER)), env, depsOf(w, { t: T0 }));
    for (const j of posts(w, "/generate-jitconfig")) {
      expect((j.body as { labels: string[] }).labels).toEqual(["ae-ci-77-1", "ae-ci-n3"]);
    }
  });

  test("books the price RunPod gives as `cost`", async () => {
    const env = await envOf();
    const store = memoryStore();
    const w = world();
    await handle(await delivery(env, "workflow_job", queued(STARTER)), env, depsOf(w, { t: T0 }, store));
    expect(await storeLedger(store).spent(T0 + 3_600_000)).toBeCloseTo(0.06, 6);
  });

  test("with no price, books the highest rate and says so on the commit", async () => {
    const env = await envOf();
    const store = memoryStore();
    const w = world({ unpriced: true });
    const out = await handle(await delivery(env, "workflow_job", queued(STARTER)), env, depsOf(w, { t: T0 }, store));
    expect(out.text).toContain("RunPod gave no price");
    expect(await storeLedger(store).spent(T0 + 3_600_000)).toBeCloseTo(FALLBACK_COST_PER_HR, 6);
    const status = posts(w, "/statuses/sha77");
    expect(status).toHaveLength(1);
    expect(JSON.stringify(status[0]?.body)).toContain("no price");
  });

  const inProgress = () =>
    world({
      runs: {
        "77": { event: "pull_request", status: "in_progress", head_sha: "sha77", head_repository: { full_name: REPO } },
      },
    });

  test("a pod whose runners never come online is replaced once, then the run is cancelled", async () => {
    const env = await envOf();
    const w = inProgress();
    const clock = { t: T0 };
    const deps = depsOf(w, clock);
    await handle(await delivery(env, "workflow_job", queued(STARTER)), env, deps);
    const first = w.pods[0]?.name ?? "";

    // Before the deadline nothing happens.
    clock.t = T0 + ONLINE_MS - 60_000;
    await sweep(env, deps);
    expect(w.pods.map((p) => p.name)).toEqual([first]);

    clock.t = T0 + ONLINE_MS + 60_000;
    const out = await sweep(env, deps);
    expect(out.text).toContain(`replaced ${first}`);
    expect(w.pods).toHaveLength(1);
    const second = w.pods[0]?.name ?? "";
    expect(second).not.toBe(first);
    expect(w.runners.map((r) => r.name)).toEqual([1, 2, 3].map((i) => `${second}-${i}`));
    expect(posts(w, "/force-cancel")).toHaveLength(0);

    clock.t += ONLINE_MS + 60_000;
    const again = await sweep(env, deps);
    expect(w.pods).toHaveLength(0);
    expect(w.runners).toHaveLength(0);
    expect(posts(w, "/v2/pods")).toHaveLength(2);
    expect(posts(w, "/actions/runs/77/force-cancel")).toHaveLength(1);
    const status = posts(w, "/statuses/sha77").at(-1)?.body as { state: string; description: string };
    expect(status.state).toBe("failure");
    expect(status.description).toContain(second);
    expect(status.description).toContain(`${second}-1`);
    expect(again.text).toContain("refused");
  });

  test("a pod with a runner online, or with every runner gone, is left alone", async () => {
    const env = await envOf();
    const w = inProgress();
    const clock = { t: T0 };
    const deps = depsOf(w, clock);
    await handle(await delivery(env, "workflow_job", queued(STARTER)), env, deps);
    const first = w.pods[0]?.name ?? "";
    w.runners[0] = { ...(w.runners[0] as { id: number; name: string }), status: "online" };
    clock.t = T0 + ONLINE_MS + 60_000;
    await sweep(env, deps);
    w.runners = [];
    clock.t += ONLINE_MS;
    await sweep(env, deps);
    expect(w.pods.map((p) => p.name)).toEqual([first]);
    expect(posts(w, "/v2/pods")).toHaveLength(1);
  });
});

describe("audit round 2 fixes", () => {
  test("a refused delete during a replace is tried again next sweep, and the run is still replaced", async () => {
    const env = await envOf();
    const w = world({
      runs: {
        "77": { event: "pull_request", status: "in_progress", head_sha: "sha77", head_repository: { full_name: REPO } },
      },
    });
    const clock = { t: T0 };
    const deps = depsOf(w, clock);
    await handle(await delivery(env, "workflow_job", queued(STARTER)), env, deps);
    const first = w.pods[0]?.name ?? "";
    w.forbid = ["DELETE /v2/pods/pod1"];
    clock.t = T0 + ONLINE_MS + 60_000;
    const out = await sweep(env, deps);
    expect(out.text).toContain(`could not delete ${first}`);
    expect(w.runners).toHaveLength(3);
    w.forbid = [];
    clock.t += 10 * 60_000;
    const again = await sweep(env, deps);
    expect(again.text).toContain(`replaced ${first}`);
    expect(w.pods).toHaveLength(1);
    expect(w.pods[0]?.name).not.toBe(first);
    expect(w.runners).toHaveLength(3);
  });

  test("a runner GitHub gives a label it was not asked for (self-hosted) is deleted and the run cancelled", async () => {
    const env = await envOf();
    const w = world({ addLabels: ["self-hosted"] });
    const out = await handle(await delivery(env, "workflow_job", queued(STARTER)), env, depsOf(w, { t: T0 }));
    expect(out.status).toBe(503);
    expect(out.text).toContain("self-hosted");
    expect(w.pods).toHaveLength(0);
    expect(w.runners).toHaveLength(0);
    expect(posts(w, "/actions/runs/77/force-cancel")).toHaveLength(1);
  });
});

test("a refusal force-cancels the run and never sends a plain cancel", async () => {
  const env = await envOf();
  const w = world({
    runs: {
      "77": {
        event: "pull_request",
        status: "queued",
        head_sha: "sha77",
        head_repository: { full_name: "someone/fork" },
      },
    },
  });
  await handle(await delivery(env, "workflow_job", queued(STARTER)), env, depsOf(w, { t: T0 }));
  const sent = w.seen.filter((s) => s.method === "POST" && /\/actions\/runs\/77\//.test(s.url));
  expect(sent.map((s) => new URL(s.url).pathname.split("/").at(-1))).toEqual(["force-cancel"]);
});
