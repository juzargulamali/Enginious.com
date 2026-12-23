#!/usr/bin/env bash
# Full local CMS verification against the LOCAL stand-ins (never a real project): for EACH suite a fresh test database and a
# fresh production build, so no suite can see another's data or the app's content cache.
#   bash scripts/test/e2e.sh [suite...]      suites: admin-e2e public-e2e auth-e2e enquiry-e2e media-e2e admin-visual
#   REUSE_BUILD=1 skips rebuilding (the content cache is emptied, so the suite still starts from its own data)
set -uo pipefail
cd "$(dirname "$0")/../.."
export NODE_PATH=$(npm root -g)
rc=0
for s in ${@:-admin-e2e}; do
  echo "== $s"
  bash scripts/test/setup-fresh.sh || { echo "fixture setup failed: $s not run"; exit 2; }
  if [ "${REUSE_BUILD:-0}" = "1" ]; then
    fuser -k 3300/tcp >/dev/null 2>&1 || true; for _ in $(seq 1 40); do fuser 3300/tcp >/dev/null 2>&1 || break; sleep 0.25; done; rm -rf .next/cache/fetch-cache; source scripts/test/env.sh
    NOTIFY_PROVIDER=resend RESEND_API_KEY=test-key NOTIFY_FROM=cms@example.test NOTIFY_FALLBACK_TO=staff@example.test NOTIFY_OVERRIDE_TO=authorised-test@example.test RESEND_API_URL=http://127.0.0.1:54399/emails REDIRECT_MAP_TTL_MS=1000 nohup node node_modules/next/dist/bin/next start -p 3300 >/var/tmp/pgtest/app.log 2>&1 &
    sleep 4; [ "$(curl -s -o /dev/null -w '%{http_code}' localhost:3300/privacy)" = 200 ] || { echo "app did not start: $s not run"; exit 2; }
  else
    bash scripts/test/start-app.sh || exit 2
  fi
  node scripts/test/$s.cjs || rc=1
done
exit $rc
