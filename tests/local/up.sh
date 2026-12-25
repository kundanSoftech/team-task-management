#!/usr/bin/env bash
# Builds the app against the local gateway and starts everything. Ctrl-C stops the services it started.
set -euo pipefail
cd "$(dirname "$0")/../.."
./tests/local/db.sh
psql -q -h 127.0.0.1 -p 55432 -U postgres -d ttm -v ON_ERROR_STOP=1 -f tests/local/fixtures.sql >/dev/null
eval "$(node tests/local/gateway.mjs keys)"
[ -n "${SKIP_BUILD:-}" ] || ./tests/local/build.sh
trap 'kill $(jobs -p) 2>/dev/null' EXIT
PGRST_DB_URI=postgres://postgres@127.0.0.1:55432/ttm PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon PGRST_SERVER_PORT=54322 PGRST_DB_EXTRA_SEARCH_PATH=public,extensions \
  PGRST_SERVER_HOST=127.0.0.1 PGRST_JWT_SECRET=local-test-secret-that-is-long-enough-1234567890 postgrest >"${TMPDIR:-/tmp}/ttm-postgrest.log" 2>&1 &
SUPABASE_URL=http://localhost:54321 SUPABASE_ANON_KEY=$ANON SUPABASE_SERVICE_ROLE_KEY=$SERVICE DENO_SERVE_ADDRESS=tcp:127.0.0.1:54323 \
  npx --yes deno run --no-config --node-modules-dir=none --allow-net --allow-env supabase/functions/manage-members/index.ts >"${TMPDIR:-/tmp}/ttm-function.log" 2>&1 &
node tests/local/gateway.mjs &
wait
