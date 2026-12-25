#!/usr/bin/env bash
# Starts a throwaway Postgres on 127.0.0.1:55432 (first run) and rebuilds the test database from the migrations.
set -euo pipefail
export LC_ALL="${LC_ALL:-en_US.UTF-8}"
cd "$(dirname "$0")/../.."
PGBIN="${PGBIN:-/opt/homebrew/opt/postgresql@17/bin}"
DATA="${TEST_PGDATA:-${TMPDIR:-/tmp}/ttm-test-pg}"
export PGHOST=127.0.0.1 PGPORT=55432 PGUSER=postgres
[ -d "$DATA" ] || "$PGBIN/initdb" -D "$DATA" -U postgres -A trust >/dev/null
"$PGBIN/pg_ctl" -D "$DATA" status >/dev/null 2>&1 ||
  "$PGBIN/pg_ctl" -D "$DATA" -o "-p 55432 -c listen_addresses=127.0.0.1 -c unix_socket_directories=''" -l "$DATA/log" -w start >/dev/null
psql -q -d postgres -c "drop database if exists ttm with (force)" -c "create database ttm"
psql -q -v ON_ERROR_STOP=1 -d ttm -f tests/local/supabase-stub.sql
for f in supabase/migrations/*.sql; do psql -q -v ON_ERROR_STOP=1 -1 -d ttm -f "$f"; done
echo "test database ready"
