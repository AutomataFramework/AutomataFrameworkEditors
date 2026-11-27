// The gate's starter. This repo is private, so no job runs on GitHub's own machines (games kit,
// "CI and test machines"). GitHub's webhook tells this Cloudflare Worker when a job is queued; for
// a run's starter job it makes that run's just-in-time runners with the GitHub App and starts one
// RunPod CPU pod that holds them all. When the run ends it deletes the pod. A sweep every ten
// minutes deletes any pod a lost delivery left behind. Modelled on Floor Fifty's tools/ci/gate-worker.
import { allPods, base64, github, ok, runpod, verify, type Call, type Fetch, type Pod } from "./apis.ts";

export interface Env {
  /** The one repository whose jobs this starts pods for, `owner/name`. */
  REPO: string;
  /** The pods' image, pinned by digest. */
  IMAGE: string;
  /** The month's cap on this gate's own pods, in US dollars. Past it no pod starts. */
  MONTH_CAP_USD: string;
  APP_ID: string;
  /** The GitHub App's private key, PEM. */
  APP_PRIVATE_KEY: string;
  RUNPOD_API_KEY: string;
  WEBHOOK_SECRET: string;
}

/** The gate's own record of its pods and what they cost (a Durable Object in the Worker). */
export interface Ledger {
  /** True once per key: the first caller starts the run's pod, later ones see it started. */
  claim(key: string): Promise<boolean>;
  started(pod: { id: string; name: string; costPerHr: number; createdAt: number }): Promise<void>;
  /** The pod is gone: its cost so far is added to its month. */
  stopped(id: string, now: number): Promise<void>;
  /** This month's spend: stopped pods plus what live ones have cost so far. */
  spent(now: number): Promise<number>;
  /** The ids of the pods it holds as live. */
  live(): Promise<string[]>;
}

export interface Deps {
  fetch: Fetch;
  now: () => number;
  /** tools/ci/pod-start.sh, bundled at deploy. */
  startScript: string;
  ledger: Ledger;
}

export interface Reply {
  status: number;
  text: string;
}

const reply = (status: number, text: string): Reply => ({ status, text });

export const POD_PREFIX = "ae-ci-";
/** Every job of a run asks for this label, so only its own pod's runners take its jobs. */
export const RUN_LABEL = /^ae-ci-(\d+)-(\d+)$/;
/** Carried by the run's starter job only: how many runners the run's pod holds. */
export const COUNT_LABEL = /^ae-ci-n(\d+)$/;
export const MAX_RUNNERS = 6;
/** Pods alive at once; past this a runaway is refused, not paid for. */
export const MAX_PODS = 4;
/** Longer than any run (each job's timeout-minutes is at most 20): an older pod is left over. */
export const MAX_POD_MS = 60 * 60_000;
/**
 * The Examples repo's GPU pods. GitHub's timer never starts its own sweep (owner's choice, 2026-11-27: this cron
 * clears them too). Its age limit is Examples' SWEEP_AGE_MIN, read as Examples reads it: label time, else createdAt.
 * The label format is Examples' scripts/gpu/names.ts (`makeLabel`, `labelTime`): keep the two in step.
 * This pass runs before anything asks GitHub, so it works when this gate is idle or GitHub is down.
 */
export const EXAMPLES_PREFIX = "ax-ci-";
export const EXAMPLES_MAX_POD_MS = 50 * 60_000;

export const examplesAgeMs = (pod: Pod, now: number) => {
  const m = /^ax-ci-\d+-\d+-([0-9a-z]{8})[0-9a-z]{4,}(-\d)?$/.exec(pod.name);
  const t = m ? parseInt(m[1] ?? "", 36) : Date.parse(pod.createdAt ?? "");
  return Number.isFinite(t) ? now - t : null;
};

/** Deletes old Examples pods. Their ledger is Examples' own (closed at its next pod-start), never this gate's. */
const sweepExamples = async (rp: Call, pods: Pod[], now: number) => {
  const gone: string[] = [];
  for (const pod of pods.filter((p) => p.name.startsWith(EXAMPLES_PREFIX))) {
    const age = examplesAgeMs(pod, now);
    if (age === null || age <= EXAMPLES_MAX_POD_MS) continue;
    const r = await rp("DELETE", `/v2/pods/${pod.id}`);
    if (r.status < 300 || r.status === 404) gone.push(pod.name);
  }
  return gone;
};

/** CPU flavors in the order tried. */
export const FLAVORS = ["cpu3c", "cpu3g", "cpu5c"];
export const VCPU = 2;
/** RunPod caps a 2-vCPU CPU pod's disk at 20 GB. */
export const DISK_GB = 20;
/** Booked when RunPod's answer gives no price (its `cost`): above any flavor tried at 2 vCPU. */
export const FALLBACK_COST_PER_HR = 0.12;
/** A pod with no runner online this long after it started never came up: it is replaced once. */
export const ONLINE_MS = 8 * 60_000;

interface JobEvent {
  action?: string;
  repository?: { full_name?: string };
  workflow_job?: { run_id?: number; run_attempt?: number; labels?: string[]; head_sha?: string };
  workflow_run?: { id?: number; run_attempt?: number; status?: string };
}

interface Run {
  event: string;
  status: string;
  head_sha: string;
  head_repository?: { full_name?: string } | null;
}

/** The run label of a job and the runner count it asks for, or null when it is not a starter job. */
export const starterOf = (labels: string[]) => {
  const label = labels.find((l) => RUN_LABEL.test(l));
  const countLabel = labels.find((l) => COUNT_LABEL.test(l));
  if (!label || !countLabel) return null;
  const [, run, attempt] = RUN_LABEL.exec(label) ?? [];
  const count = Number(COUNT_LABEL.exec(countLabel)?.[1]);
  return { label, countLabel, run: run ?? "", attempt: attempt ?? "", count };
};

export const podPrefix = (run: string, attempt: string) => `${POD_PREFIX}${run}-${attempt}-`;

/** The run a pod belongs to, from its name, or null for a pod that is not the gate's. */
export const runOf = (name: string) => {
  const m = /^ae-ci-(\d+)-(\d+)-[0-9a-z]+$/.exec(name);
  return m ? { run: m[1] ?? "", attempt: m[2] ?? "" } : null;
};

/** Handles one webhook delivery; the reply's text is what GitHub shows as the delivery's response. */
export const handle = async (
  input: { event: string | null; signature: string | null; body: string },
  env: Env,
  deps: Deps,
): Promise<Reply> => {
  if (!(await verify(env.WEBHOOK_SECRET, input.body, input.signature))) return reply(401, "bad signature");
  if (input.event === "ping") return reply(200, "pong");
  const event = JSON.parse(input.body) as JobEvent;
  if (event.repository?.full_name !== env.REPO) return reply(202, `ignored: ${event.repository?.full_name}`);
  if (input.event === "workflow_run") return ended(event, env, deps);
  if (input.event !== "workflow_job") return reply(202, `ignored: ${input.event} event`);
  if (event.action !== "queued") return reply(202, `ignored: ${event.action}`);
  const job = event.workflow_job;
  const starter = starterOf(job?.labels ?? []);
  if (!starter) return reply(202, "ignored: not a starter job");
  // A job asks only for its own run's runners, so one run cannot start pods for another.
  if (starter.run !== String(job?.run_id) || starter.attempt !== String(job?.run_attempt)) {
    return reply(400, `refused: ${starter.label} is not run ${job?.run_id} attempt ${job?.run_attempt}`);
  }
  if (!(starter.count >= 1 && starter.count <= MAX_RUNNERS)) {
    return reply(400, `refused: ${starter.count} runners (1 to ${MAX_RUNNERS})`);
  }
  if (!(await deps.ledger.claim(`${starter.run}-${starter.attempt}`))) {
    return reply(200, `already started: run ${starter.run} attempt ${starter.attempt}`);
  }
  return start(starter, env, deps);
};

type Starter = NonNullable<ReturnType<typeof starterOf>>;

/** Says on the commit why no pod started, and cancels the run, so its jobs do not wait a day. */
const refuse = async (gh: Call, env: Env, run: string, sha: string, why: string): Promise<Reply> => {
  await gh("POST", `/repos/${env.REPO}/statuses/${sha}`, {
    state: "failure",
    context: "ci-pods",
    description: why.slice(0, 140),
  }).catch(() => undefined);
  // A force-cancel: a plain cancel can leave a job queued with no runner, which holds the pull
  // request's concurrency group, so every later run waits with no jobs (seen on 2026-11-27).
  await gh("POST", `/repos/${env.REPO}/actions/runs/${run}/force-cancel`).catch(() => undefined);
  return reply(503, `refused: ${why}`);
};

const start = async (s: Starter, env: Env, deps: Deps): Promise<Reply> => {
  const now = deps.now();
  const gh = await github(deps.fetch, env.APP_ID, env.APP_PRIVATE_KEY, env.REPO, now);
  const run = ok(`GET run ${s.run}`, await gh<Run>("GET", `/repos/${env.REPO}/actions/runs/${s.run}`));
  // A pull request from a fork never reaches a pod (roadmap, slice 0): no pod, no runner, no secret.
  if (run.head_repository?.full_name !== env.REPO) {
    return refuse(
      gh,
      env,
      s.run,
      run.head_sha,
      `run ${s.run} is from ${run.head_repository?.full_name ?? "a fork"}, not ${env.REPO}`,
    );
  }
  const cap = Number(env.MONTH_CAP_USD);
  const spent = await deps.ledger.spent(now);
  if (!(Number.isFinite(cap) && spent < cap)) {
    return refuse(
      gh,
      env,
      s.run,
      run.head_sha,
      `this month's CI cap is reached: $${spent.toFixed(2)} of $${env.MONTH_CAP_USD}`,
    );
  }
  const rp = runpod(deps.fetch, env.RUNPOD_API_KEY);
  const mine = (await allPods(rp)).filter((p) => p.name.startsWith(POD_PREFIX));
  const prefix = podPrefix(s.run, s.attempt);
  const already = mine.find((p) => p.name.startsWith(prefix));
  if (already) return reply(200, `already running: ${already.name} (${already.id})`);
  if (mine.length >= MAX_PODS) return refuse(gh, env, s.run, run.head_sha, `${mine.length} CI pods are already alive`);

  // A name no earlier start used: GitHub refuses a second runner of the same name.
  const podName = `${prefix}${now.toString(36)}`;
  const names = Array.from({ length: s.count }, (_, i) => `${podName}-${i + 1}`);
  const made: { id: number; jit: string }[] = [];
  try {
    for (const name of names) {
      const r = ok(
        "POST generate-jitconfig",
        await gh<{ runner: { id: number; labels?: { name: string }[] }; encoded_jit_config: string }>(
          "POST",
          `/repos/${env.REPO}/actions/runners/generate-jitconfig`,
          // Never `self-hosted`: only a job asking for this run's own label can take these runners.
          { name, labels: [s.label, s.countLabel], runner_group_id: 1 },
        ),
      );
      made.push({ id: r.runner.id, jit: r.encoded_jit_config });
      // GitHub may add default labels such as `self-hosted`: then any job could take this runner.
      const extra = (r.runner.labels ?? []).map((l) => l.name).filter((l) => l !== s.label && l !== s.countLabel);
      if (extra.length) throw new Error(`GitHub gave runner ${name} labels it was not asked for: ${extra.join(" ")}`);
    }
    const failures: string[] = [];
    for (const flavor of FLAVORS) {
      const r = await rp<Pod>("POST", "/v2/pods", {
        name: podName,
        image: env.IMAGE,
        cloud: "SECURE",
        cpu: { id: flavor, vcpuCount: VCPU },
        disk: DISK_GB,
        env: { AE_JIT: made.map((m) => m.jit).join(" "), AE_START: base64(deps.startScript) },
        entrypoint: ["bash", "-c"],
        cmd: ['echo "$AE_START" | base64 -d > /ae-start.sh && exec bash /ae-start.sh'],
      });
      if (r.status === 200 || r.status === 201) {
        // RunPod's Pod gives its hourly price as `cost`. Without one the cap books the highest rate, and says so.
        const priced = typeof r.body.cost === "number" && r.body.cost > 0;
        const costPerHr = priced ? (r.body.cost as number) : FALLBACK_COST_PER_HR;
        await deps.ledger.started({ id: r.body.id, name: podName, costPerHr, createdAt: now });
        const warning = `RunPod gave no price, booked at $${FALLBACK_COST_PER_HR}/hr`;
        if (!priced) {
          await gh("POST", `/repos/${env.REPO}/statuses/${run.head_sha}`, {
            state: "success",
            context: "ci-pods",
            description: `${podName}: ${warning}`.slice(0, 140),
          }).catch(() => undefined);
        }
        const said = `started ${podName} (${r.body.id}) on ${flavor} with ${names.length} runner(s)`;
        return reply(201, priced ? said : `${said}; ${warning}`);
      }
      failures.push(`${flavor} ${r.status}: ${JSON.stringify(r.body)}`);
      if (r.status === 402) break;
    }
    throw new Error(`no pod: ${failures.join("; ")}`);
  } catch (err) {
    // Runners with no pod would only clutter the list until GitHub removes them a day later.
    for (const m of made) await gh("DELETE", `/repos/${env.REPO}/actions/runners/${m.id}`).catch(() => undefined);
    return refuse(gh, env, s.run, run.head_sha, err instanceof Error ? err.message : String(err));
  }
};

const remove = async (rp: Call, pod: Pod, deps: Deps) => {
  const r = await rp("DELETE", `/v2/pods/${pod.id}`);
  if (r.status < 300 || r.status === 404) {
    await deps.ledger.stopped(pod.id, deps.now());
    return true;
  }
  return false;
};

/** A run has ended: its pod has nothing left to do, even when the run never reached its last job. */
const ended = async (event: JobEvent, env: Env, deps: Deps): Promise<Reply> => {
  if (event.action !== "completed") return reply(202, `ignored: ${event.action}`);
  const prefix = podPrefix(String(event.workflow_run?.id), String(event.workflow_run?.run_attempt));
  const rp = runpod(deps.fetch, env.RUNPOD_API_KEY);
  const gone: string[] = [];
  for (const pod of (await allPods(rp)).filter((p) => p.name.startsWith(prefix))) {
    if (await remove(rp, pod, deps)) gone.push(pod.name);
  }
  return reply(200, gone.length ? `stopped ${gone.join(" ")}` : "no pod to stop");
};

interface Runner {
  id: number;
  name: string;
  status: string;
}

/**
 * A pod none of whose runners is online after ONLINE_MS never came up. It and its runners are deleted
 * and the run gets one new pod; on a second miss the run is cancelled with a status naming them. A pod
 * with no runner left has had every job taken (a just-in-time runner leaves after its one job).
 */
const revive = async (pod: Pod, run: Run, runners: Runner[], gh: Call, rp: Call, env: Env, deps: Deps) => {
  const own = runners.filter((r) => r.name.startsWith(`${pod.name}-`));
  if (!own.length || own.some((r) => r.status === "online")) return null;
  const { run: id, attempt } = runOf(pod.name) ?? { run: "", attempt: "" };
  // A refused delete leaves the runners and the claim alone, so the next sweep tries again.
  if (!(await remove(rp, pod, deps))) return `could not delete ${pod.name}; retrying next sweep`;
  for (const r of own) await gh("DELETE", `/repos/${env.REPO}/actions/runners/${r.id}`).catch(() => undefined);
  if (!(await deps.ledger.claim(`replace:${id}-${attempt}`))) {
    const names = own.map((r) => r.name).join(" ");
    return (await refuse(gh, env, id, run.head_sha, `second pod ${pod.name}: no runner came online (${names})`)).text;
  }
  const count = own.length;
  const out = await start(
    { label: `${POD_PREFIX}${id}-${attempt}`, countLabel: `${POD_PREFIX}n${count}`, run: id, attempt, count },
    env,
    deps,
  );
  return `replaced ${pod.name}, whose runners never came online: ${out.text}`;
};

/**
 * Every ten minutes (the Worker's cron): deletes the gate's pods whose run has ended, or that are
 * older than any run. A delivery GitHub never sent would otherwise leave a pod billing for good.
 */
export const sweep = async (env: Env, deps: Deps): Promise<Reply> => {
  const rp = runpod(deps.fetch, env.RUNPOD_API_KEY);
  const pods = await allPods(rp);
  const examples = await sweepExamples(rp, pods, deps.now());
  const swept = examples.length ? [`swept examples ${examples.join(" ")}`] : [];
  // A pod deleted by hand stops costing: the ledger stops counting it too.
  const ids = new Set(pods.map((p) => p.id));
  for (const id of await deps.ledger.live()) if (!ids.has(id)) await deps.ledger.stopped(id, deps.now());
  const mine = pods.filter((p) => runOf(p.name));
  if (!mine.length) return reply(200, [...swept, "no pod"].join("; "));
  const now = deps.now();
  const gh = await github(deps.fetch, env.APP_ID, env.APP_PRIVATE_KEY, env.REPO, now);
  const gone: string[] = [];
  const notes: string[] = [];
  let runners: Runner[] | undefined;
  for (const pod of mine) {
    const created = Date.parse(pod.createdAt ?? "");
    let over = Number.isFinite(created) && now - created > MAX_POD_MS;
    let run: Run | undefined;
    if (!over) {
      const r = await gh<Run>("GET", `/repos/${env.REPO}/actions/runs/${runOf(pod.name)?.run}`);
      over = r.status === 404 || (r.status === 200 && r.body.status === "completed");
      if (r.status === 200) run = r.body;
    }
    if (over) {
      if (await remove(rp, pod, deps)) gone.push(pod.name);
    } else if (run && Number.isFinite(created) && now - created > ONLINE_MS) {
      runners ??= ok(
        "GET runners",
        await gh<{ runners: Runner[] }>("GET", `/repos/${env.REPO}/actions/runners?per_page=100`),
      ).runners;
      const note = await revive(pod, run, runners, gh, rp, env, deps);
      if (note) notes.push(note);
    }
  }
  const said = [...swept, ...(gone.length ? [`stopped ${gone.join(" ")}`] : []), ...notes];
  return reply(200, said.length ? said.join("; ") : `${mine.length} pod(s) still in use`);
};

/** A call the Worker makes, tried at each deploy with its own keys (`preflight`). */
interface Check {
  api: "runpod" | "github";
  method: string;
  path: string;
  /** A read must answer 200. A write is sent so it cannot act: any answer but 401 or 403 passes. */
  read: boolean;
}

export const PREFLIGHT = (repo: string): Check[] => [
  { api: "runpod", method: "GET", path: "/v2/pods", read: true },
  { api: "runpod", method: "POST", path: "/v2/pods", read: false },
  { api: "runpod", method: "DELETE", path: "/v2/pods/ae-preflight-none", read: false },
  { api: "github", method: "GET", path: `/repos/${repo}/actions/runs?per_page=1`, read: true },
  { api: "github", method: "GET", path: `/repos/${repo}/actions/runs/0`, read: false },
  { api: "github", method: "GET", path: `/repos/${repo}/actions/runners?per_page=1`, read: true },
  { api: "github", method: "POST", path: `/repos/${repo}/actions/runners/generate-jitconfig`, read: false },
  { api: "github", method: "DELETE", path: `/repos/${repo}/actions/runners/0`, read: false },
  { api: "github", method: "POST", path: `/repos/${repo}/actions/runs/0/force-cancel`, read: false },
  {
    api: "github",
    method: "POST",
    path: `/repos/${repo}/statuses/0000000000000000000000000000000000000000`,
    read: false,
  },
];

/**
 * The deploy's key check (games kit: every outside credential gets a preflight at deploy time):
 * every call the Worker makes, with its own keys, creating and spending nothing. 200 when all are
 * allowed, 503 naming each refused one. The request is signed with the webhook secret.
 */
export const preflight = async (
  input: { signature: string | null; body: string },
  env: Env,
  deps: Deps,
): Promise<Reply> => {
  if (!(await verify(env.WEBHOOK_SECRET, input.body, input.signature))) return reply(401, "bad signature");
  const refused: string[] = [];
  const rp = runpod(deps.fetch, env.RUNPOD_API_KEY);
  const gh = await github(deps.fetch, env.APP_ID, env.APP_PRIVATE_KEY, env.REPO, deps.now()).catch((err: unknown) => {
    refused.push(`the GitHub App's token (${err instanceof Error ? err.message : String(err)})`);
    return undefined;
  });
  const checks = PREFLIGHT(env.REPO);
  for (const c of checks) {
    const call = c.api === "runpod" ? rp : gh;
    if (!call) continue;
    const r = await call(c.method, c.path, c.method === "POST" ? {} : undefined);
    if (c.read ? r.status !== 200 : r.status === 401 || r.status === 403)
      refused.push(`${c.method} ${c.path} answered ${r.status}`);
  }
  const cap = Number(env.MONTH_CAP_USD);
  if (!(Number.isFinite(cap) && cap > 0)) refused.push(`MONTH_CAP_USD is not a positive number: ${env.MONTH_CAP_USD}`);
  return refused.length
    ? reply(503, `refused: ${refused.join("; ")}`)
    : reply(200, `ok: ${checks.length} calls allowed`);
};

/** The month a time falls in, as the ledger keys it. */
export const monthOf = (t: number) => new Date(t).toISOString().slice(0, 7);

interface Store {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<boolean>;
  list<T>(options: { prefix: string }): Promise<Map<string, T>>;
}

interface Live {
  id: string;
  name: string;
  costPerHr: number;
  createdAt: number;
}

/** The ledger over a Durable Object's storage, which runs one request at a time. */
export const storeLedger = (store: Store): Ledger => ({
  async claim(key) {
    if (await store.get(`claim:${key}`)) return false;
    await store.put(`claim:${key}`, true);
    return true;
  },
  async started(pod) {
    await store.put(`pod:${pod.id}`, pod);
  },
  async stopped(id, now) {
    const pod = await store.get<Live>(`pod:${id}`);
    if (!pod) return;
    const month = `spent:${monthOf(now)}`;
    const cost = (Math.max(0, now - pod.createdAt) / 3_600_000) * pod.costPerHr;
    await store.put(month, ((await store.get<number>(month)) ?? 0) + cost);
    await store.delete(`pod:${id}`);
  },
  async spent(now) {
    let total = (await store.get<number>(`spent:${monthOf(now)}`)) ?? 0;
    for (const pod of (await store.list<Live>({ prefix: "pod:" })).values()) {
      total += (Math.max(0, now - pod.createdAt) / 3_600_000) * pod.costPerHr;
    }
    return total;
  },
  async live() {
    return [...(await store.list<Live>({ prefix: "pod:" })).values()].map((p) => p.id);
  },
});
