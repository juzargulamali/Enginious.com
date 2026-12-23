#!/usr/bin/env bash
# Strict fresh local fixtures: Postgres, an empty migrated database, the Supabase stand-in and the test users. Any failed step stops here with a message
# and a nonzero status, so no suite can run against stale or half-built fixtures. (SKIP_MIGRATION is passed through to db-reset.sh.)
cd "$(dirname "$0")/../.."
step() { local n=$1; shift; "$@" >/var/tmp/pgtest-setup-$n.log 2>&1 || { echo "SETUP FAILED: $n (log: /var/tmp/pgtest-setup-$n.log)"; tail -5 /var/tmp/pgtest-setup-$n.log; exit 2; }; }
mkdir -p /var/tmp/pgtest
step pg-start bash scripts/test/pg-start.sh
step db-reset bash scripts/test/db-reset.sh
step start-mock bash scripts/test/start-mock.sh
step seed-users bash scripts/test/seed-users.sh
echo "fixtures ready"
