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
FAILED=()
# A step FAILS when its exit status is nonzero OR its log contains a failed assertion even though the status was 0 (a false green): a line starting FAIL,
# "N passed, M failed" with M above zero, or "# fail N" with N above zero. Failures are accumulated; the runner exits nonzero after every requested step ran.
logfail() { grep -Eq '^ *FAIL |[0-9]+ passed, [1-9][0-9]* failed|^# fail [1-9]' "$1"; }
run() { local n=$1; shift; echo "== $n"; ( "$@" ) > "$O/$n.log" 2>&1; local rc=$?; local tail; tail=$(grep -E "passed|failed|PASS=|# pass|# fail|Passed|0 failed" "$O/$n.log" | tail -2 | tr '\n' ' ' | cut -c1-160); local why=""
  [ $rc -ne 0 ] && why="exit=$rc"; if logfail "$O/$n.log"; then why="${why:+$why }LOG-HAS-FAILED-ASSERTIONS"; fi
  if [ -n "$why" ]; then FAILED+=("$n"); echo "$n FAILED ($why)  $tail" | tee -a "$O/summary.txt"; else echo "$n exit=0  $tail" | tee -a "$O/summary.txt"; fi; }
# strict fixtures: any failure is recorded as a failed step and the steps that need the fixtures are skipped (never run on stale ones)
FIX_OK=1; fresh() { if bash scripts/test/setup-fresh.sh > "$O/setup-fresh.log" 2>&1; then FIX_OK=1; else FIX_OK=0; FAILED+=("setup-fresh"); echo "setup-fresh FAILED (see setup-fresh.log); dependent steps skipped" | tee -a "$O/summary.txt"; fi; [ $FIX_OK = 1 ]; }
if has unit; then
  run typecheck npx tsc --noEmit
  run lint npx eslint src
  run unit npm test
fi
if has db; then
  run rls bash scripts/test/rls.sh
  run migration-guards bash scripts/test/migration-guards.sh
  run phase5-migration bash scripts/test/phase5-migration.sh
  run approvals-db bash -c 'bash scripts/test/db-reset.sh >/dev/null 2>&1; node scripts/test/approvals-db.cjs'
  run site-approvals-release bash scripts/test/site-approvals-release.sh
  run preflight-diagnostics bash scripts/test/preflight-diagnostics.sh
  run preflight-forecast bash scripts/test/preflight-forecast.sh
  run runner-selftest bash scripts/test/runner-selftest.sh "$O/selftest"
fi
if has build; then fresh && run production-build bash scripts/test/start-app.sh; fi
BUILD_OK=1; for f in "${FAILED[@]:-}"; do [ "$f" = production-build ] || [ "$f" = setup-fresh ] && BUILD_OK=0; done; [ -f .next/BUILD_ID ] || BUILD_OK=0
if ! has e2e && ! has redirects && ! has special; then :; elif [ $BUILD_OK = 0 ]; then FAILED+=("no-usable-build: e2e, redirect and special steps NOT run"); echo "no usable production build: e2e, redirect and special steps NOT run (never run against a stale build)" | tee -a "$O/summary.txt"; STEPS=$(echo " $STEPS " | sed -e "s/ e2e / /" -e "s/ redirects / /" -e "s/ special / /"); fi
if has e2e; then
  # the standard production build is reused; each suite gets a fresh database and an emptied content cache
  for s in ${E2E_SUITES:-admin-e2e public-e2e auth-e2e enquiry-e2e media-e2e pdf-e2e health-e2e correction-e2e regions-e2e cms-fixes-e2e site-fixes-e2e video-region-e2e showroom-visual-e2e showroom-lifecycle-e2e phase3-e2e phase4-e2e phase4-fix-e2e phase5-e2e reference-e2e admin-visual hosted-rehearsal logo-display-e2e brand-e2e redirect-outage visitor-e05-e2e visitor-e05-interaction-e2e visitor-e05-journey-e2e visitor-e05-editor-e2e team-carousel-e2e figures-journey-e2e home-featured-e2e herokit-e2e herokit-cosmetic-e2e herokit-map-mobile-e2e herokit-motion-e2e feature-visibility-e2e cms-workflow-e2e cms-activation-e2e selection-e2e enquiry-states-e2e}; do
    # visitor-e05-e2e asserts STARTER-mode home content: it gets its own fresh build, because pages revalidated at run time by earlier suites persist under .next
    # and a reused build can serve them (seen once in the PR #32 combined run: 3 failures that did not reproduce on a fresh or reused build in isolation).
    if [ "$s" = "visitor-e05-e2e" ]; then run "$s" bash scripts/test/e2e.sh "$s"; else run "$s" env REUSE_BUILD=1 bash scripts/test/e2e.sh "$s"; fi
  done
  # PR #32: the NEW application on the PREVIOUS database schema (setup state, nothing approved, restore refused)
  run approvals-old-schema-e2e env SKIP_MIGRATION=20261223000000 bash scripts/test/e2e.sh approvals-old-schema-e2e
  # PR #19 visual corrections: their own fixtures, loaded after a fresh database
  [[ " ${SKIP:-} " == *" visual-fixes-e2e "* ]] || run visual-fixes-e2e bash -c 'bash scripts/test/setup-fresh.sh && bash scripts/test/restart-app.sh && node scripts/test/visual-fixes-setup.cjs && node scripts/test/visual-fixes-e2e.cjs'
  # Enhancement 06 (experience gallery): labelled synthetic fixtures, then the CMS editor journey and the visitor journeys
  run e06-gallery-e2e bash -c 'bash scripts/test/setup-fresh.sh && bash scripts/test/restart-app.sh && node scripts/test/e06-fixtures.cjs && node scripts/test/e06-visitor-e2e.cjs && node scripts/test/e06-framing-e2e.cjs && node scripts/test/e06-edges-e2e.cjs && node scripts/test/e06-layout-e2e.cjs && node scripts/test/e06-editor-e2e.cjs && node scripts/test/e06-video-editor-e2e.cjs && node scripts/test/e06-final-corrections-e2e.cjs && node scripts/test/e06-private-projection-e2e.cjs'
fi
if has redirects; then
  # closed build, standard fixtures (rules are loaded by the matrix itself), then with the database stand-in stopped
  run redirect-matrix-closed bash -c 'bash scripts/test/setup-fresh.sh && bash scripts/test/restart-app.sh && OUT='"$O"'/redirects LABEL=final node scripts/test/redirect-matrix.cjs'
  # COLD START with the database stand-in unreachable: the keys are read while it runs, then it is stopped and a NEW app instance is started with them
  # (restart-app.sh would start the app with no keys at all, which tests "not configured", not "unreachable"). The warm-cache scenario is redirect-outage.cjs.
  run redirect-matrix-outage-cold bash -c 'K=$(curl -s localhost:54321/__mock/keys); AN=$(echo "$K" | node -e "process.stdin.on(\"data\",d=>console.log(JSON.parse(d).anon))"); SV=$(echo "$K" | node -e "process.stdin.on(\"data\",d=>console.log(JSON.parse(d).service))"); fuser -k 54321/tcp >/dev/null 2>&1; sleep 1; fuser -k 3300/tcp >/dev/null 2>&1; sleep 0.7; rm -rf .next/cache/fetch-cache; (NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=$AN SUPABASE_SERVICE_ROLE_KEY=$SV RATE_LIMIT_SALT=test-salt REDIRECT_MAP_TTL_MS=1000 nohup node node_modules/next/dist/bin/next start -p 3300 >/var/tmp/pgtest/app.log 2>&1 &); for i in $(seq 1 40); do sleep 0.5; curl -s -o /dev/null localhost:3300/privacy && break; done; sleep 1; OUTAGE=1 OUT='"$O"'/redirects LABEL=final node scripts/test/redirect-matrix.cjs; rc=$?; bash scripts/test/start-mock.sh >/dev/null; exit $rc'
fi
if has special; then
  run indexing-check bash scripts/test/indexing-check.sh
  run seo-audit-closed-and-open env KEEP_APP=1 bash scripts/test/seo-audit.sh "$O/seo-audit"
  run redirect-matrix-open bash -c 'OUT='"$O"'/redirects LABEL=final MODE=open ORIGIN=https://www.example.org SKIP_FIXTURES=0 node scripts/test/redirect-matrix.cjs'
  # accessibility rules (axe), keyboard, reflow, touch targets and every analytics event, on a build with a FIXTURE analytics adapter configured
  run phase6-checks bash -c 'A='"$O"'/p6; mkdir -p $A/axe $A/shots && (cd $A/axe && { [ -d node_modules/axe-core ] || { npm init -y >/dev/null 2>&1 && npm i axe-core >/dev/null 2>&1; }; }) && [ -d $A/axe/node_modules/axe-core ] && bash scripts/test/setup-fresh.sh && NEXT_PUBLIC_ANALYTICS_SRC=http://127.0.0.1:54398/adapter.js bash scripts/test/start-app.sh && node scripts/test/seed-rich.cjs >/dev/null 2>&1 && node scripts/test/phase6-checks.cjs $A'
  # BriefMenu accessible name, description and behaviour (PR #32 QA erratum); reuses the axe install made by phase6-checks
  run brief-a11y-e2e bash -c 'A='"$O"'/p6; [ -d $A/axe/node_modules/axe-core ] && bash scripts/test/setup-fresh.sh && NEXT_PUBLIC_ANALYTICS_SRC=http://127.0.0.1:54398/adapter.js bash scripts/test/restart-app.sh && node scripts/test/seed-rich.cjs >/dev/null 2>&1 && node scripts/test/brief-a11y-e2e.cjs $A/axe'
  run consent-check bash scripts/test/consent-check.sh
fi
if [ ${#FAILED[@]} -gt 0 ]; then echo "FAILED STEPS (${#FAILED[@]}): ${FAILED[*]}" | tee -a "$O/summary.txt"; echo "ALLDONE-WITH-FAILURES" >> "$O/summary.txt"; exit 1; fi
echo "ALL STEPS PASSED" >> "$O/summary.txt"; echo ALLDONE >> "$O/summary.txt"
