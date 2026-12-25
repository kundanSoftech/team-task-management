#!/usr/bin/env bash
# Resets the local test database, then runs the browser suite. Needs tests/local/up.sh running.
set -euo pipefail
cd "$(dirname "$0")/.."
./tests/local/db.sh
psql -q -h 127.0.0.1 -p 55432 -U postgres -d ttm -v ON_ERROR_STOP=1 -f tests/local/fixtures.sql >/dev/null
for _ in $(seq 1 40); do # PostgREST reloads its schema after the reset
  [ "$(curl -s -o /dev/null -w '%{http_code}' http://localhost:54321/rest/v1/tasks?limit=1)" = 401 ] && break; sleep 0.25
done
node tests/e2e.mjs "$@"
