// The Cloudflare Worker's entry. First deployed by tools/ci/gate-worker/setup.sh; after that,
// .github/workflows/gate-worker.yml redeploys it whenever main changes tools/ci, so it runs main's copy.
import startScript from "../pod-start.sh";
import { handle, preflight, storeLedger, sweep, type Deps, type Env, type Ledger } from "./gate.ts";

interface Storage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<boolean>;
  list<T>(options: { prefix: string }): Promise<Map<string, T>>;
}

interface Stub {
  fetch(url: string, init: RequestInit): Promise<Response>;
}

interface Namespace {
  idFromName(name: string): unknown;
  get(id: unknown): Stub;
}

type WorkerEnv = Env & { LEDGER: Namespace };

/** The one ledger: a Durable Object runs one request at a time, so two deliveries never both claim a run. */
export class GateLedger {
  private ledger: Ledger;

  constructor(state: { storage: Storage }) {
    this.ledger = storeLedger(state.storage);
  }

  async fetch(request: Request): Promise<Response> {
    const { op, args } = (await request.json()) as { op: keyof Ledger; args: unknown[] };
    const fn = this.ledger[op] as (...a: unknown[]) => Promise<unknown>;
    return Response.json({ value: (await fn(...args)) ?? null });
  }
}

const ledgerOf = (env: WorkerEnv): Ledger => {
  const stub = env.LEDGER.get(env.LEDGER.idFromName("gate"));
  const call =
    (op: keyof Ledger) =>
    async (...args: unknown[]) => {
      const r = await stub.fetch("https://ledger/", {
        method: "POST",
        body: JSON.stringify({ op, args }),
      });
      return ((await r.json()) as { value: unknown }).value;
    };
  return {
    claim: call("claim") as Ledger["claim"],
    started: call("started") as Ledger["started"],
    stopped: call("stopped") as Ledger["stopped"],
    spent: call("spent") as Ledger["spent"],
    live: call("live") as Ledger["live"],
  };
};

const depsOf = (env: WorkerEnv): Deps => ({
  fetch: (input, init) => fetch(input, init),
  now: () => Date.now(),
  startScript,
  ledger: ledgerOf(env),
});

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    if (request.method !== "POST") return new Response("the Automata Editors CI gate\n");
    const signature = request.headers.get("x-hub-signature-256");
    const body = await request.text();
    const work =
      new URL(request.url).pathname === "/preflight"
        ? preflight({ signature, body }, env, depsOf(env))
        : handle({ event: request.headers.get("x-github-event"), signature, body }, env, depsOf(env));
    const out = await work.catch((err: unknown) => ({
      status: 500,
      text: err instanceof Error ? err.message : String(err),
    }));
    console.log(`${out.status} ${out.text}`);
    return new Response(`${out.text}\n`, { status: out.status });
  },

  async scheduled(_event: unknown, env: WorkerEnv): Promise<void> {
    const out = await sweep(env, depsOf(env));
    console.log(`sweep: ${out.status} ${out.text}`);
  },
};
