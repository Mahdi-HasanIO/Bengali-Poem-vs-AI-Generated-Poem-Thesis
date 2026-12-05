#!/usr/bin/env bash
# Cold start of the Firestore Admin client: start a fresh `next start` (emulator),
# then time the first request that reads Firestore (GET /api/entry) and a second one.
# Run inside `firebase emulators:exec`. Usage: bash scripts/perf-coldstart.sh <runs>
set -euo pipefail
[ -n "${FIRESTORE_EMULATOR_HOST:-}" ] || { echo "emulator only" >&2; exit 1; }
export FIREBASE_PROJECT_ID=demo-bangla-poetry
export ID_HASH_KEY=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
npx tsx --conditions=react-server scripts/seed-config.ts > /dev/null
for i in $(seq 1 "${1:-5}"); do
  set -m
  npx next start -p 3100 > /dev/null 2>&1 &
  PG=$!
  until curl -s -o /dev/null http://127.0.0.1:3100/robots.txt; do sleep 0.2; done
  first=$(curl -s -o /dev/null -w "%{time_total}" http://127.0.0.1:3100/api/entry)
  second=$(curl -s -o /dev/null -w "%{time_total}" http://127.0.0.1:3100/api/entry)
  echo "run $i preferRest=${FIRESTORE_PREFER_REST:-0} first=${first}s second=${second}s"
  kill -- -$PG 2>/dev/null || true
  while curl -s -o /dev/null http://127.0.0.1:3100/robots.txt; do sleep 0.2; done
  set +m
done
