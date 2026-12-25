#!/usr/bin/env bash
# Builds the static export against the local gateway.
set -euo pipefail
cd "$(dirname "$0")/../.."
eval "$(node tests/local/gateway.mjs keys)"
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=$ANON NEXT_PUBLIC_BASE_PATH=/team-task-management npm run build
