#!/usr/bin/env bash
# Final integrated regression (LOCAL stand-ins only; never a hosted project). ONE suite at a time: every suite that restarts the local app or the
# storage mock does so while nothing else is running. One log per step in $1 (default /var/tmp/pgtest/final), one line per step in summary.txt.
#   bash scripts/test/final-regression.sh [outdir]          STEPS="unit db build e2e redirects special" selects groups (default all)
set -uo pipefail
cd "$(dirname "$0")/../.."
O=${1:-/var/tmp/pgtest/final}; mkdir -p "$O"; : > "$O/summary.txt"
export NODE_PATH=$(npm root -g)
STEPS=${STEPS:-unit db build e2e redirects special}
has() { [[ " $STEPS " == *" $1 "* ]]; }
run() { local n=$1; shift; echo "== $n"; ( "$@" ) > "$O/$n.log" 2>&1; local rc=$?; local tail; tail=$(grep -E "passed|failed|PASS=|# pass|# fail|Passed|0 failed" "$O/$n.log" | tail -2 | tr '\n' ' ' | cut -c1-160); echo "$n exit=$rc  $tail" | tee -a "$O/summary.txt"; }
fresh() { bash scripts/test/pg-start.sh >/dev/null; bash scripts/test/db-reset.sh >/dev/null 2>&1; bash scripts/test/start-mock.sh >/dev/null; bash scripts/test/seed-users.sh >/dev/null; }
if has unit; then
  run typecheck npx tsc --noEmit
  run lint npx eslint src
  run unit npm test
fi
if has db; then
  run rls bash scripts/test/rls.sh
  run migration-guards bash scripts/test/migration-guards.sh
  run phase5-migration bash scripts/test/phase5-migration.sh
fi
if has build; then fresh; run production-build bash scripts/test/start-app.sh; fi
if has e2e; then
  # the standard production build is reused; each suite gets a fresh database and an emptied content cache
  for s in admin-e2e public-e2e auth-e2e enquiry-e2e media-e2e pdf-e2e health-e2e correction-e2e regions-e2e cms-fixes-e2e site-fixes-e2e video-region-e2e showroom-visual-e2e showroom-lifecycle-e2e phase3-e2e phase4-e2e phase4-fix-e2e phase5-e2e reference-e2e admin-visual hosted-rehearsal; do
    run "$s" env REUSE_BUILD=1 bash scripts/test/e2e.sh "$s"
  done
  # PR #19 visual corrections: their own fixtures, loaded after a fresh database
  run visual-fixes-e2e bash -c 'fresh() { bash scripts/test/db-reset.sh >/dev/null 2>&1; bash scripts/test/start-mock.sh >/dev/null; bash scripts/test/seed-users.sh >/dev/null; bash scripts/test/restart-app.sh; }; fresh && node scripts/test/visual-fixes-setup.cjs && node scripts/test/visual-fixes-e2e.cjs'
fi
if has redirects; then
  # closed build, standard fixtures (rules are loaded by the matrix itself), then with the database stand-in stopped
  run redirect-matrix-closed bash -c 'bash scripts/test/db-reset.sh >/dev/null 2>&1; bash scripts/test/start-mock.sh >/dev/null; bash scripts/test/seed-users.sh >/dev/null; bash scripts/test/restart-app.sh; OUT='"$O"'/redirects LABEL=final node scripts/test/redirect-matrix.cjs'
  run redirect-matrix-outage bash -c 'fuser -k 54321/tcp >/dev/null 2>&1; sleep 1; bash scripts/test/restart-app.sh; OUTAGE=1 OUT='"$O"'/redirects LABEL=final node scripts/test/redirect-matrix.cjs; rc=$?; bash scripts/test/start-mock.sh >/dev/null; exit $rc'
fi
if has special; then
  run indexing-check bash scripts/test/indexing-check.sh
  run seo-audit-closed-and-open env KEEP_APP=1 bash scripts/test/seo-audit.sh "$O/seo-audit"
  run redirect-matrix-open bash -c 'OUT='"$O"'/redirects LABEL=final MODE=open ORIGIN=https://www.example.org SKIP_FIXTURES=0 node scripts/test/redirect-matrix.cjs'
  # accessibility rules (axe), keyboard, reflow, touch targets and every analytics event, on a build with a FIXTURE analytics adapter configured
  run phase6-checks bash -c 'A='"$O"'/p6; mkdir -p $A/axe $A/shots; (cd $A/axe && [ -d node_modules/axe-core ] || (npm init -y >/dev/null 2>&1; npm i axe-core >/dev/null 2>&1)); bash scripts/test/pg-start.sh >/dev/null; bash scripts/test/db-reset.sh >/dev/null 2>&1; bash scripts/test/start-mock.sh >/dev/null; bash scripts/test/seed-users.sh >/dev/null; NEXT_PUBLIC_ANALYTICS_SRC=http://127.0.0.1:54398/adapter.js bash scripts/test/start-app.sh && node scripts/test/seed-rich.cjs >/dev/null 2>&1 && node scripts/test/phase6-checks.cjs $A'
  run consent-check bash scripts/test/consent-check.sh
fi
echo ALLDONE >> "$O/summary.txt"
