#!/usr/bin/env bash
# Starts the built app against the Firestore EMULATOR on port 3100 and runs the
# HTTP performance driver. Called by `npm run perf` inside `firebase emulators:exec`.
# Usage: PERF_ARGS="--raters 20 --weight" npm run perf   (run `npm run build` first)
set -euo pipefail
if [ -z "${FIRESTORE_EMULATOR_HOST:-}" ]; then
  echo "Refusing to run: FIRESTORE_EMULATOR_HOST is not set." >&2; exit 1
fi
export FIREBASE_PROJECT_ID=demo-bangla-poetry
export BP_DEBUG_METRICS=1
export ID_HASH_KEY=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
if curl -s -o /dev/null http://127.0.0.1:3100; then
  echo "Port 3100 is already in use; stop that server first." >&2; exit 1
fi
set -m  # run the server in its own process group so the whole tree stops at exit
npx next start -p 3100 > "${PERF_SERVER_LOG:-/dev/null}" 2>&1 &
SERVER_PGID=$!
trap 'kill -- -$SERVER_PGID 2>/dev/null || true' EXIT
for _ in $(seq 1 60); do
  curl -sf -o /dev/null http://127.0.0.1:3100/api/debug/metrics && break
  sleep 0.5
done
npx tsx --conditions=react-server scripts/perf-http.ts ${PERF_ARGS:-}
