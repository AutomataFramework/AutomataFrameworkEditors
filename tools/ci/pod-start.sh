#!/usr/bin/env bash
# PID 1 of a CI pod. The gate's Worker (tools/ci/gate-worker) sends this file in the pod's env and
# runs it with `bash -c`, so it always comes from main, never from the pull request under test.
# It starts one just-in-time runner per config in AE_JIT; each takes one job of its run as an
# unprivileged user. The Worker deletes the pod when the run ends, so PID 1 never exits (RunPod
# would restart a container whose PID 1 exits, and its runners with it).
set -uo pipefail

RUNNER_VERSION=2.338.2
# Measured on 2026-11-27 from the release's tarball.
RUNNER_SHA256=baebf204307bac6193480852732f0aba2ae97b6c5597c244f4d5558390147c40
# Past any job's timeout-minutes (20): a runner still alive by then is stopped.
LIMIT=40m
SECRET=/root/ae-secret

log() { echo "[ae-pod] $(date -u +%H:%M:%S) $*"; }

# The JIT configs go to root-only files and leave the environment, so nothing a job starts
# inherits them. /proc/1/environ keeps the original block, but only root can read it.
umask 077
mkdir -p "$SECRET"
read -ra jits <<<"${AE_JIT:?AE_JIT is missing}"
for i in "${!jits[@]}"; do printf '%s' "${jits[$i]}" >"$SECRET/jit-$i"; done
count=${#jits[@]}
# RunPod puts its own RUNPOD_API_KEY (and other RUNPOD_* values) in every pod's environment
# (measured 2026-11-27 by the Examples thread): they leave too. Each runner also starts from env -i.
unset jits AE_JIT AE_START
for v in $(compgen -e | grep -E '^RUNPOD_'); do unset "$v"; done
umask 022

# Jobs run as `runner`, never as root, which could read the files above.
id runner >/dev/null 2>&1 || useradd --create-home --shell /bin/bash runner
home=/home/runner
cd "$home" || exit 1
log "downloading actions runner $RUNNER_VERSION"
tarball="actions-runner-linux-x64-$RUNNER_VERSION.tar.gz"
if ! curl -fsSL -o "$tarball" "https://github.com/actions/runner/releases/download/v$RUNNER_VERSION/$tarball" ||
  ! echo "$RUNNER_SHA256  $tarball" | sha256sum -c -; then
  log "runner download failed or failed its checksum: the sweep deletes this pod"
  exec sleep infinity
fi
for ((i = 0; i < count; i++)); do mkdir -p "r$i" && tar xzf "$tarball" -C "r$i"; done
rm "$tarball"
./r0/bin/installdependencies.sh >/dev/null 2>&1 || log "installdependencies.sh failed; trying the runners anyway"
chown -R runner:runner "$home"

log "starting $count runner(s)"
for ((i = 0; i < count; i++)); do
  # A clean environment for each runner; the JIT config arrives on stdin, not in argv.
  (
    timeout "$LIMIT" runuser -u runner -- env -i HOME="$home" PATH=/usr/local/bin:/usr/bin:/bin \
      bash -c 'cd "$1" && exec ./run.sh --jitconfig "$(cat)"' _ "$home/r$i" <"$SECRET/jit-$i"
    log "runner $i exited with $?"
  ) &
done
wait
log "every runner has exited: waiting for the gate to delete this pod"
exec sleep infinity
