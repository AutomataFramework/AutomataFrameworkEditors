// Stand-ins for GitHub, RunPod and the ledger, so the gate's logic runs with no network.
import { sign } from "../../tools/ci/gate-worker/apis.ts";
import { storeLedger, type Deps, type Env } from "../../tools/ci/gate-worker/gate.ts";

export const pem = async () => {
  const pair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  const der = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  let s = "";
  for (const b of der) s += String.fromCharCode(b);
  return `-----BEGIN PRIVATE KEY-----\n${btoa(s)}\n-----END PRIVATE KEY-----\n`;
};

export const REPO = "AutomataFramework/AutomataFrameworkEditors";

export const envOf = async (over: Partial<Env> = {}): Promise<Env> => ({
  REPO,
  IMAGE: "docker.io/library/node:24-bookworm@sha256:abc",
  MONTH_CAP_USD: "50",
  APP_ID: "123",
  APP_PRIVATE_KEY: await pem(),
  RUNPOD_API_KEY: "rp-key",
  WEBHOOK_SECRET: "hook-secret",
  ...over,
});

export interface Seen {
  method: string;
  url: string;
  body: unknown;
  auth: string;
}

export interface World {
  pods: { id: string; name: string; createdAt: string; cost?: number }[];
  runners: { id: number; name: string; status: string }[];
  /** The pod create answers with no `cost`, as an answer without RunPod's price would. */
  unpriced?: boolean;
  /** Labels GitHub adds to every just-in-time runner on its own. */
  addLabels: string[];
  runs: Record<string, { event: string; status: string; head_sha: string; head_repository: { full_name: string } }>;
  /** Paths (method and path) that answer 403, as a key that lacks a permission would. */
  forbid: string[];
  /** Flavors RunPod refuses, with the status it answers. */
  refuse: Record<string, number>;
  seen: Seen[];
}

export const world = (over: Partial<World> = {}): World => ({
  pods: [],
  runners: [],
  addLabels: [],
  runs: {
    "77": {
      event: "pull_request",
      status: "queued",
      head_sha: "sha77",
      head_repository: { full_name: REPO },
    },
  },
  refuse: {},
  forbid: [],
  seen: [],
  ...over,
});

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

export const fakeFetch = (w: World, now: () => number) => {
  let nextRunner = 1;
  let nextPod = 1;
  return async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    const auth = String((init.headers as Record<string, string>)?.authorization ?? "");
    w.seen.push({ method, url: input, body, auth });
    const p = url.pathname;
    if (w.forbid.includes(`${method} ${p}`)) return json(403, { message: "Resource not accessible" });
    if (url.host === "api.github.com") {
      if (p === `/repos/${REPO}/installation`) return json(200, { id: 9 });
      if (p === "/app/installations/9/access_tokens") return json(201, { token: "inst-token" });
      const run = /^\/repos\/[^/]+\/[^/]+\/actions\/runs\/(\d+)$/.exec(p);
      if (run && method === "GET") {
        const r = w.runs[run[1] ?? ""];
        return r ? json(200, r) : json(404, { message: "Not Found" });
      }
      if (p.endsWith("/actions/runs") && method === "GET") return json(200, { workflow_runs: [] });
      if (p.endsWith("/actions/runners") && method === "GET") return json(200, { runners: w.runners });
      if (p.endsWith("/runs/0/force-cancel")) return json(404, {});
      if (p.endsWith("/force-cancel")) return json(202, {});
      if (p.endsWith("/actions/runners/generate-jitconfig") && !body?.name) return json(422, { message: "name" });
      if (p.endsWith("/actions/runners/generate-jitconfig")) {
        const id = nextRunner++;
        w.runners.push({ id, name: body.name, status: "offline" });
        const labels = [...w.addLabels, ...(body.labels as string[])].map((name) => ({ name }));
        return json(201, { runner: { id, labels }, encoded_jit_config: `jit-${id}` });
      }
      if (/\/actions\/runners\/\d+$/.test(p) && method === "DELETE") {
        w.runners = w.runners.filter((r) => `${r.id}` !== p.split("/").at(-1));
        return new Response(null, { status: 204 });
      }
      if (p.includes("/statuses/")) return json(201, {});
    }
    if (url.host === "api.runpod.io") {
      if (p === "/v2/pods" && method === "GET") return json(200, { pods: w.pods });
      if (p === "/v2/pods" && method === "POST" && !body?.name) return json(400, { error: "name" });
      if (p === "/v2/pods" && method === "POST") {
        const flavor = body?.cpu?.id as string;
        if (w.refuse[flavor]) return json(w.refuse[flavor] ?? 500, { error: "no stock" });
        const pod = {
          id: `pod${nextPod++}`,
          name: body.name,
          createdAt: new Date(now()).toISOString(),
          ...(w.unpriced ? {} : { cost: 0.06 }),
        };
        w.pods.push(pod);
        return json(201, pod);
      }
      const del = /^\/v2\/pods\/(\w+)$/.exec(p);
      if (del && method === "DELETE") {
        w.pods = w.pods.filter((x) => x.id !== del[1]);
        return new Response(null, { status: 204 });
      }
    }
    return json(599, { error: `the fake has no route for ${method} ${input}` });
  };
};

export const memoryStore = () => {
  const m = new Map<string, unknown>();
  return {
    m,
    async get<T>(k: string) {
      return m.get(k) as T | undefined;
    },
    async put(k: string, v: unknown) {
      m.set(k, structuredClone(v));
    },
    async delete(k: string) {
      return m.delete(k);
    },
    async list<T>({ prefix }: { prefix: string }) {
      return new Map([...m].filter(([k]) => k.startsWith(prefix))) as Map<string, T>;
    },
  };
};

export const depsOf = (w: World, clock: { t: number }, store = memoryStore()): Deps => ({
  fetch: fakeFetch(w, () => clock.t),
  now: () => clock.t,
  startScript: "#!/usr/bin/env bash\necho start\n",
  ledger: storeLedger(store),
});

export const delivery = async (env: Env, event: string, payload: unknown) => {
  const body = JSON.stringify(payload);
  return { event, body, signature: await sign(env.WEBHOOK_SECRET, body) };
};

export const queued = (labels: string[], run = 77, attempt = 1) => ({
  action: "queued",
  repository: { full_name: REPO },
  workflow_job: { run_id: run, run_attempt: attempt, labels },
});

export const STARTER = ["ae-ci-77-1", "ae-ci-n3"];
