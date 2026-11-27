#!/usr/bin/env bash
# The owner runs this once, on their Mac, from a checkout of this repo. It makes the CI's GitHub
# App, deploys the gate's Worker to the owner's Cloudflare account with its secrets, points this
# repo's webhook at it, and stores what the Worker's own redeploys (gate-worker.yml) and the
# Examples repo need. Safe to run again: it reuses what it made and never makes a second App.
#
#   bash tools/ci/gate-worker/setup.sh
#
# Needs gh (signed in as an owner of the AutomataFramework organization), Node 24, curl and openssl.
# Keys are pasted at prompts (nothing shows) and go straight to where they are used, never to a
# command line. The App's private key is kept in ~/.config/automata (only you can read it).
set -euo pipefail
export GH_PAGER=cat

ORG=AutomataFramework
REPO=$ORG/AutomataFrameworkEditors
EXAMPLES=$ORG/AutomataFrameworkExamples
KEEP="${XDG_CONFIG_HOME:-$HOME/.config}/automata"
cd "$(dirname "$0")/../../.."
WRANGLER=(corepack pnpm exec wrangler)
CONFIG=tools/ci/gate-worker/wrangler.toml

step() { printf '\n== %s\n' "$*"; }
fail() {
  echo "STOPPED: $*" >&2
  exit 1
}

step "1 of 9. Tools"
gh auth status >/dev/null 2>&1 || fail "gh is not signed in: run gh auth login, then this again"
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)' || fail "needs Node 24 or newer"
corepack pnpm install --frozen-lockfile >/dev/null || fail "pnpm install failed (see above)"
echo "ok"

step "2 of 9. The CI's GitHub App (it starts the runners; it is made once)"
if [[ -s "$KEEP/ci-app.json" && -s "$KEEP/ci-app.pem" ]]; then
  echo "Already made: $(cat "$KEEP/ci-app.json")"
else
  node tools/ci/gate-worker/app.mjs create "$ORG" "$KEEP" || fail "the App was not made"
fi
APP_ID="$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).id' "$KEEP/ci-app.json")"
SLUG="$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).slug' "$KEEP/ci-app.json")"

step "3 of 9. Install the App on Editors and Examples"
if ! node tools/ci/gate-worker/app.mjs check "$KEEP" "$REPO" "$EXAMPLES" >/dev/null 2>&1; then
  echo "On the page that opens: choose \"Only select repositories\", pick AutomataFrameworkEditors and"
  echo "AutomataFrameworkExamples, and press Install."
  open "https://github.com/apps/$SLUG/installations/new" 2>/dev/null || echo "Open https://github.com/apps/$SLUG/installations/new"
  read -rp "Press Enter once you have pressed Install: " _
fi
node tools/ci/gate-worker/app.mjs check "$KEEP" "$REPO" "$EXAMPLES" || fail "the App is not installed on both repos: run this again"

step "4 of 9. The App for the Examples repo's GPU jobs"
gh variable set AUTOMATA_CI_APP_ID --repo "$EXAMPLES" --body "$APP_ID"
gh secret set AUTOMATA_CI_APP_KEY --repo "$EXAMPLES" <"$KEEP/ci-app.pem"
# A first-time contributor's pull request waits for your approval before any job runs.
gh api -X PUT "repos/$EXAMPLES/actions/permissions/fork-pr-contributor-approval" \
  -f approval_policy=all_external_contributors >/dev/null
echo "ok"

step "5 of 9. The RunPod key for the Worker"
echo "Paste the RunPod key you made for CI (automata-ci). If you no longer have it, make a new one with"
echo "All permissions at https://www.runpod.io/console/user/settings and paste that."
read -rsp "Paste the RunPod key, then press Enter: " RUNPOD_KEY
echo
curl -fsS -o /dev/null -H @<(printf 'authorization: Bearer %s\n' "$RUNPOD_KEY") https://api.runpod.io/v2/pods ||
  fail "RunPod refused that key: make one with All permissions and run this again"
echo "ok"

step "6 of 9. Deploy the Worker to your Cloudflare account"
"${WRANGLER[@]}" whoami >/dev/null 2>&1 || "${WRANGLER[@]}" login
out="$("${WRANGLER[@]}" deploy --config "$CONFIG" 2>&1 | tee /dev/stderr)"
URL="$(grep -oE 'https://[a-z0-9.-]+\.workers\.dev' <<<"$out" | head -n 1)"
[[ -n "$URL" ]] || fail "could not find the Worker's workers.dev address above"
# Kept here and reused, so running this again never leaves the webhook and the Worker on different secrets.
if [[ ! -s "$KEEP/gate-webhook-secret" ]]; then
  (umask 077 && openssl rand -hex 32 | tr -d '\n' >"$KEEP/gate-webhook-secret")
fi
printf '%s' "$APP_ID" | "${WRANGLER[@]}" secret put APP_ID --config "$CONFIG" >/dev/null
"${WRANGLER[@]}" secret put APP_PRIVATE_KEY --config "$CONFIG" <"$KEEP/ci-app.pem" >/dev/null
printf '%s' "$RUNPOD_KEY" | "${WRANGLER[@]}" secret put RUNPOD_API_KEY --config "$CONFIG" >/dev/null
"${WRANGLER[@]}" secret put WEBHOOK_SECRET --config "$CONFIG" <"$KEEP/gate-webhook-secret" >/dev/null
unset RUNPOD_KEY
echo "Deployed to $URL with its four secrets."

step "7 of 9. Cloudflare token for the Worker's own redeploys from main (asked once)"
if gh secret list --repo "$REPO" | cut -f1 | grep -qx CLOUDFLARE_API_TOKEN; then
  echo "Already stored."
else
  echo "Open https://dash.cloudflare.com/profile/api-tokens and press Create Token. Next to"
  echo "\"Edit Cloudflare Workers\" press Use template. Under Account Resources pick your account, under"
  echo "Zone Resources pick \"All zones from an account\" and your account, then press Continue to"
  echo "summary, Create Token, and Copy."
  read -rsp "Paste the Cloudflare token, then press Enter: " CF_TOKEN
  echo
  accounts="$(curl -fsS -H @<(printf 'authorization: Bearer %s\n' "$CF_TOKEN") https://api.cloudflare.com/client/v4/accounts)" ||
    fail "Cloudflare did not accept that token"
  account="$(node -e 'const r = JSON.parse(require("fs").readFileSync(0, "utf8")).result; if (r.length !== 1) process.exit(1); console.log(r[0].id)' <<<"$accounts")" ||
    fail "that token should reach exactly one account (Account Resources)"
  gh variable set CLOUDFLARE_ACCOUNT_ID --repo "$REPO" --body "$account"
  printf '%s' "$CF_TOKEN" | gh secret set CLOUDFLARE_API_TOKEN --repo "$REPO"
  unset CF_TOKEN
fi
gh variable set GATE_WORKER_URL --repo "$REPO" --body "$URL"
gh secret set GATE_WEBHOOK_SECRET --repo "$REPO" <"$KEEP/gate-webhook-secret"

step "8 of 9. Check: every call the Worker makes is allowed (nothing is made or spent)"
sig="sha256=$(printf '{}' | openssl dgst -sha256 -hmac "$(cat "$KEEP/gate-webhook-secret")" -r | cut -d' ' -f1)"
answer="$(curl -sS -X POST -H "x-hub-signature-256: $sig" --data '{}' "$URL/preflight")"
echo "$answer"
[[ "$answer" == ok:* ]] || fail "the Worker cannot make every call it needs (named above): fix that key and run this again"

step "9 of 9. This repo's webhook, and GitHub's ping"
id="$(gh api "repos/$REPO/hooks" --jq ".[] | select(.config.url == \"$URL\") | .id")"
# The body goes on stdin, so the secret is never on a command line.
body() {
  printf '{"name":"web","active":true,"events":["workflow_job","workflow_run"],"config":{"url":"%s","content_type":"json","insecure_ssl":"0","secret":"%s"}}' \
    "$URL" "$(cat "$KEEP/gate-webhook-secret")"
}
if [[ -n "$id" ]]; then
  body | gh api -X PATCH "repos/$REPO/hooks/$id" --input - >/dev/null
else
  id="$(body | gh api -X POST "repos/$REPO/hooks" --input - --jq .id)"
fi
before="$(gh api "repos/$REPO/hooks/$id/deliveries?per_page=1" --jq '.[0].id // 0')"
gh api -X POST "repos/$REPO/hooks/$id/pings" >/dev/null
got=""
for _ in 1 2 3 4 5 6 7 8 9 10; do
  sleep 3
  got="$(gh api "repos/$REPO/hooks/$id/deliveries?per_page=100" \
    --jq "[.[] | select(.event == \"ping\" and .id > $before)][0].status_code // empty")"
  if [[ "$got" == "200" ]]; then
    echo
    echo "ALL DONE. The gate starts its own pods now. Copy this line back to Claude:"
    echo "setup ok: app $APP_ID, worker $URL"
    exit 0
  fi
done
fail "GitHub's ping did not get a 200 (got: ${got:-no answer yet}). See: gh api repos/$REPO/hooks/$id/deliveries"
