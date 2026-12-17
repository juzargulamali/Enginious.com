#!/usr/bin/env bash
# Phase 6 crawl audit against the LOCAL stand-ins and labelled fixtures (never a hosted project).
# Builds the app twice from one database: CLOSED (the state until launch) and SIMULATED LAUNCH (production, ALLOW_INDEXING=true, a
# reserved test origin). In each mode scripts/test/seo-audit.cjs crawls every reachable public page and checks the route eligibility
# matrix (docs/seo-route-matrix.md): robots, canonical, sitemap, structured data, titles, links, query variants, private routes.
#   bash scripts/test/seo-audit.sh [output-dir]      MODES="closed open" (default both)
set -uo pipefail
cd "$(dirname "$0")/../.."
OUT=${1:-/var/tmp/pgtest/seo-audit}; mkdir -p "$OUT"
export NODE_PATH=$(npm root -g)
bash scripts/test/pg-start.sh >/dev/null; bash scripts/test/db-reset.sh >/dev/null 2>&1 || { echo "db reset failed"; exit 2; }
bash scripts/test/start-mock.sh >/dev/null; bash scripts/test/seed-users.sh >/dev/null
source scripts/test/env.sh
ORIGIN=https://www.example.org
serve() { # $1 = env assignments for build and run
  fuser -k 3300/tcp >/dev/null 2>&1; sleep 0.5; rm -rf .next
  env $1 npx next build >/var/tmp/pgtest/seo-build.log 2>&1 || { echo "  (build failed once, usually a web-font download; retrying)"; rm -rf .next; env $1 npx next build >/var/tmp/pgtest/seo-build.log 2>&1; } || { tail -20 /var/tmp/pgtest/seo-build.log; exit 2; }
  (env $1 REDIRECT_MAP_TTL_MS=1000 nohup node node_modules/next/dist/bin/next start -p 3300 >/var/tmp/pgtest/seo-app.log 2>&1 &); sleep 4
}
rc=0; seeded=0
for mode in ${MODES:-closed open}; do
  echo "== $mode"
  if [ "$mode" = open ]; then serve "VERCEL_ENV=production ALLOW_INDEXING=true NEXT_PUBLIC_SITE_URL=$ORIGIN"; else serve "A=1"; fi
  if [ $seeded = 0 ]; then node scripts/test/seed-rich.cjs >/var/tmp/pgtest/seo-seed.log 2>&1 || { tail -5 /var/tmp/pgtest/seo-seed.log; exit 2; }; seeded=1; sleep 2; fi
  node scripts/test/seo-audit.cjs "$mode" "$OUT" "$ORIGIN" || rc=1
done
[ "${KEEP_APP:-0}" = 1 ] || fuser -k 3300/tcp >/dev/null 2>&1
exit $rc
