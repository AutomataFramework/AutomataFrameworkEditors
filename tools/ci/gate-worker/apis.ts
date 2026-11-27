// The outside APIs the gate's Worker calls: RunPod's REST API (v2) and GitHub's, as a GitHub App.
// Web APIs only, so the same code runs in the Worker and in bun's tests with a stand-in fetch.

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export interface Answer<T> {
  status: number;
  body: T;
}

export type Call = <T>(method: string, path: string, body?: unknown) => Promise<Answer<T>>;

const enc = (s: string) => new TextEncoder().encode(s);

const b64 = (bytes: Uint8Array) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};

const b64url = (bytes: Uint8Array) => b64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export const base64 = (text: string) => b64(enc(text));

/** A JSON caller for one API. Retries only an outside service's 429 and 5xx answers, twice. */
export const caller = (f: Fetch, base: string, auth: () => string, extra: Record<string, string> = {}): Call => {
  return async <T>(method: string, path: string, body?: unknown): Promise<Answer<T>> => {
    let last: Answer<T> | undefined;
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await f(`${base}${path}`, {
        method,
        headers: {
          authorization: auth(),
          accept: "application/json",
          "user-agent": "automata-editors-gate",
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...extra,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const text = await res.text();
      let parsed: unknown = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = text;
      }
      last = { status: res.status, body: parsed as T };
      if (res.status !== 429 && res.status < 500) return last;
    }
    return last as Answer<T>;
  };
};

export const ok = <T>(what: string, r: Answer<T>): T => {
  if (r.status < 200 || r.status > 299) throw new Error(`${what} answered ${r.status}: ${JSON.stringify(r.body)}`);
  return r.body;
};

/** GitHub's `X-Hub-Signature-256`: HMAC-SHA256 of the raw body, checked in constant time by WebCrypto. */
export const verify = async (secret: string, body: string, header: string | null) => {
  const hex = /^sha256=([0-9a-f]{64})$/.exec(header ?? "")?.[1];
  if (!secret || !hex) return false;
  const sig = Uint8Array.from(hex.match(/../g) ?? [], (h) => Number.parseInt(h, 16));
  const key = await crypto.subtle.importKey("raw", enc(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", key, sig, enc(body));
};

export const sign = async (secret: string, body: string) => {
  const key = await crypto.subtle.importKey("raw", enc(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc(body)));
  return `sha256=${Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("")}`;
};

const der = (tag: number, body: Uint8Array) => {
  const n = body.length;
  const len = n < 0x80 ? [n] : n < 0x100 ? [0x81, n] : n < 0x10000 ? [0x82, n >> 8, n & 0xff] : null;
  if (!len) throw new Error("the App private key is too long");
  return new Uint8Array([tag, ...len, ...body]);
};

/**
 * The key as PKCS#8 DER. GitHub hands out PKCS#1 ("BEGIN RSA PRIVATE KEY"), which WebCrypto
 * cannot import, so it is wrapped: SEQUENCE { 0, rsaEncryption AlgorithmIdentifier, OCTET STRING }.
 */
export const pkcs8 = (pem: string) => {
  const raw = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  if (!pem.includes("BEGIN RSA PRIVATE KEY")) return raw;
  const version = new Uint8Array([0x02, 0x01, 0x00]);
  const rsa = new Uint8Array([
    0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00,
  ]);
  return der(0x30, new Uint8Array([...version, ...rsa, ...der(0x04, raw)]));
};

/** A GitHub App JWT (RS256), backdated a minute for clock drift and valid for nine. */
export const appJwt = async (appId: string, pem: string, now: number) => {
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pkcs8(pem),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const iat = Math.floor(now / 1000) - 60;
  const head = b64url(enc(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = b64url(enc(JSON.stringify({ iat, exp: iat + 540, iss: appId })));
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc(`${head}.${claims}`)));
  return `${head}.${claims}.${b64url(sig)}`;
};

/** What the gate asks of the App: runners (administration), runs (actions) and commit statuses. */
export const APP_PERMISSIONS = {
  administration: "write",
  actions: "write",
  statuses: "write",
} as const;

const GITHUB = "https://api.github.com";
const GITHUB_HEADERS = { "x-github-api-version": "2022-11-28" };

/** An installation token for one repository, with only the permissions the gate uses. */
export const github = async (f: Fetch, appId: string, pem: string, repo: string, now: number): Promise<Call> => {
  const jwt = await appJwt(appId, pem, now);
  const app = caller(f, GITHUB, () => `Bearer ${jwt}`, GITHUB_HEADERS);
  const install = ok("GET installation", await app<{ id: number }>("GET", `/repos/${repo}/installation`));
  const { token } = ok(
    "POST access_tokens",
    await app<{ token: string }>("POST", `/app/installations/${install.id}/access_tokens`, {
      repositories: [repo.split("/")[1]],
      permissions: APP_PERMISSIONS,
    }),
  );
  return caller(f, GITHUB, () => `Bearer ${token}`, GITHUB_HEADERS);
};

export const RUNPOD = "https://api.runpod.io";

export const runpod = (f: Fetch, key: string): Call => caller(f, RUNPOD, () => `Bearer ${key}`);

export interface Pod {
  id: string;
  name: string;
  createdAt?: string;
  /** RunPod's hourly price for the pod, in US dollars. */
  cost?: number;
}

interface PodPage {
  pods: Pod[];
  pagination?: { nextCursor: string | null; hasNextPage: boolean };
}

export const allPods = async (rp: Call): Promise<Pod[]> => {
  const pods: Pod[] = [];
  let cursor: string | null = null;
  do {
    const page: PodPage = ok(
      "GET /v2/pods",
      await rp<PodPage>("GET", `/v2/pods${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`),
    );
    pods.push(...page.pods);
    cursor = page.pagination?.hasNextPage ? page.pagination.nextCursor : null;
  } while (cursor);
  return pods;
};
