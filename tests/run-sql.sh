#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
./tests/local/db.sh
export PGHOST=127.0.0.1 PGPORT=55432 PGUSER=postgres
psql -q -v ON_ERROR_STOP=1 -d ttm -f tests/local/fixtures.sql >/dev/null
psql -d ttm -f tests/rls.sql
