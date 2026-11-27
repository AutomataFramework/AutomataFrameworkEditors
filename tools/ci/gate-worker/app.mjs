// The owner's setup helper for the CI's GitHub App (setup.sh runs it; plain Node, no packages).
//
//   node app.mjs create <org> <dir>   makes the App from a manifest: opens GitHub's "Create GitHub App"
//                                     page already filled in, catches GitHub's answer on 127.0.0.1, and
//                                     saves the App's id, name and private key in <dir> (shown once).
//   node app.mjs check <dir> <repo>...  says whether the App is installed on each repo (exit 1 if not).
import { createSign } from "node:crypto";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

const PORT = 47613;

const manifest = (org) => ({
  name: `${org} Editors CI`,
  url: "https://automataframework.com",
  hook_attributes: { url: "https://automataframework.com", active: false },
  redirect_url: `http://127.0.0.1:${PORT}/done`,
  public: false,
  // Runners (administration), runs (actions) and commit statuses; nothing else.
  default_permissions: { administration: "write", actions: "write", statuses: "write", metadata: "read" },
  default_events: [],
});

const escape = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const create = (org, dir) =>
  new Promise((resolve, reject) => {
    const server = createServer(async (req, res) => {
      const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
      if (url.pathname === "/") {
        res.writeHead(200, { "content-type": "text/html" });
        res.end(
          `<form id="f" method="post" action="https://github.com/organizations/${org}/settings/apps/new">` +
            `<input type="hidden" name="manifest" value="${escape(JSON.stringify(manifest(org)))}"></form>` +
            `<p>Opening GitHub...</p><script>document.getElementById("f").submit()</script>`,
        );
        return;
      }
      const code = url.searchParams.get("code");
      if (url.pathname !== "/done" || !code) {
        res.writeHead(404).end();
        return;
      }
      try {
        const r = await fetch(`https://api.github.com/app-manifests/${encodeURIComponent(code)}/conversions`, {
          method: "POST",
          headers: { accept: "application/vnd.github+json" },
        });
        if (!r.ok) throw new Error(`GitHub answered ${r.status}: ${await r.text()}`);
        const app = await r.json();
        mkdirSync(dir, { recursive: true, mode: 0o700 });
        writeFileSync(join(dir, "ci-app.pem"), app.pem, { mode: 0o600 });
        chmodSync(join(dir, "ci-app.pem"), 0o600);
        writeFileSync(join(dir, "ci-app.json"), JSON.stringify({ id: app.id, slug: app.slug }), { mode: 0o600 });
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("Done. You can close this tab and go back to the terminal.\n");
        server.close();
        resolve(app);
      } catch (err) {
        res.writeHead(500, { "content-type": "text/plain" }).end(String(err));
        server.close();
        reject(err);
      }
    });
    server.listen(PORT, "127.0.0.1", () => {
      const at = `http://127.0.0.1:${PORT}/`;
      console.log(`Opening ${at} : on GitHub's page press "Create GitHub App".`);
      try {
        execFileSync("open", [at]);
      } catch {
        console.log(`Open ${at} in your browser.`);
      }
    });
  });

const b64url = (b) => Buffer.from(b).toString("base64url");

const jwt = (id, pem) => {
  const iat = Math.floor(Date.now() / 1000) - 60;
  const body = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(JSON.stringify({ iat, exp: iat + 540, iss: String(id) }))}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(pem, "base64url")}`;
};

const check = async (dir, repos) => {
  const { id } = JSON.parse(readFileSync(join(dir, "ci-app.json"), "utf8"));
  const token = jwt(id, readFileSync(join(dir, "ci-app.pem"), "utf8"));
  let missing = 0;
  for (const repo of repos) {
    const r = await fetch(`https://api.github.com/repos/${repo}/installation`, {
      headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" },
    });
    console.log(`${repo}: ${r.ok ? "installed" : `not installed (GitHub answered ${r.status})`}`);
    if (!r.ok) missing++;
  }
  process.exit(missing ? 1 : 0);
};

const [mode, ...args] = process.argv.slice(2);
if (mode === "create" && args.length === 2) {
  const app = await create(args[0], args[1]);
  console.log(`Made the GitHub App "${app.slug}" (id ${app.id}).`);
} else if (mode === "check" && args.length >= 2) {
  await check(args[0], args.slice(1));
} else {
  console.error("usage: node app.mjs create <org> <dir> | node app.mjs check <dir> <owner/repo>...");
  process.exit(2);
}
