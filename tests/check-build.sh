#!/usr/bin/env bash
# Fails when the static export is unusable or leaks a secret even though `next build` succeeded.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f out/index.html ] && [ -f out/login/index.html ] && [ -f out/404.html ] || { echo "Missing pages in out/"; exit 1; }
css=$(cat out/_next/static/chunks/*.css)
if grep -q '@apply\|@theme' <<<"$css"; then echo "CSS wasn't compiled by Tailwind"; exit 1; fi
node - <<'JS'
// Looks for real keys, not the prefix check inside supabase-js. Legacy keys are JWTs, so decode them.
const { readdirSync, readFileSync } = require("node:fs");
for (const f of readdirSync("out", { recursive: true, withFileTypes: true })) {
  if (!f.isFile()) continue;
  const text = readFileSync(`${f.parentPath}/${f.name}`, "utf8");
  const claims = [...text.matchAll(/eyJ[\w-]+\.(eyJ[\w-]+)\.[\w-]+/g)].map((m) => Buffer.from(m[1], "base64url").toString());
  if (/sb_secret_[\w-]{8,}/.test(text) || claims.some((c) => c.includes("service_role"))) { console.error(`Secret key found in ${f.name}`); process.exit(1); }
}
JS
echo "Static export looks right"
