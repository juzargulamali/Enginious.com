#!/usr/bin/env bash
# Restart the LOCAL app on :3300 from the existing production build, with an empty content cache (no rebuild, no database reset).
# Used by suites that change the local database underneath the app (for example a simulated catalogue outage).
cd "$(dirname "$0")/../.."
fuser -k 3300/tcp >/dev/null 2>&1 || true; sleep 0.5; rm -rf .next/cache/fetch-cache; source scripts/test/env.sh
NOTIFY_PROVIDER=resend RESEND_API_KEY=test-key NOTIFY_FROM=cms@example.test NOTIFY_FALLBACK_TO=staff@example.test NOTIFY_OVERRIDE_TO=authorised-test@example.test RESEND_API_URL=http://127.0.0.1:54399/emails REDIRECT_MAP_TTL_MS=1000 nohup node node_modules/next/dist/bin/next start -p 3300 >/var/tmp/pgtest/app.log 2>&1 &
for i in $(seq 1 30); do sleep 0.5; curl -s -o /dev/null localhost:3300/privacy 2>/dev/null && break; done; sleep 1
[ "$(curl -s -o /dev/null -w '%{http_code}' localhost:3300/privacy)" = 200 ] || { echo "restart-app: the app did not come up" >&2; exit 1; }
