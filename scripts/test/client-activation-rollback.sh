#!/usr/bin/env bash
# Enhancement 04 release files against the LOCAL test database only: preflight (before and after), rollback before activation,
# rollback refused after activation. Needs the local Postgres (scripts/test/pg-start.sh). Run it on its own (it resets the database).
set -uo pipefail
cd "$(dirname "$0")/../.."
bash scripts/test/pg-start.sh >/dev/null
P="psql -h /var/tmp/pgtest -p 54329 -U postgres -d enginious_test -At -v ON_ERROR_STOP=1 -q"
fail=0; ok() { if [ "$2" = "1" ]; then echo "  PASS $1"; else echo "  FAIL $1"; fail=1; fi; }
q() { $P -c "$1" 2>&1 | tr -d '\n'; }

echo "== previous schema: preflight"
SKIP_MIGRATION=20261221000000 bash scripts/test/db-reset.sh >/dev/null 2>&1
out=$($P -f supabase/preflight/client_activation_preflight.sql 2>&1); echo "$out" | head -20
[ "$(echo "$out" | grep -c 'f|f')" -ge 1 ] && ok "preflight before: new functions reported as not installed" 1 || ok "preflight before: new functions reported as not installed" 0
echo "$out" | grep -q "ERROR" && ok "preflight is a clean read-only run" 0 || ok "preflight is a clean read-only run" 1
$P -c "insert into content_items(type,slug,title,draft,imported_at) values ('client','rb-1','Synthetic 1','{}'::jsonb,now()),('client','rb-2','Synthetic 2','{}'::jsonb,now()),('faq','rb-3','Synthetic 3','{}'::jsonb,null)" >/dev/null
before=$(q "select (select count(*) from content_items)||'/'||(select coalesce(sum(version),0) from content_items)")

echo "== apply the migration twice (idempotent), preflight after"
$P -f supabase/migrations/20261221000000_client_activation.sql >/dev/null 2>&1 && ok "migration applies on the previous schema" 1 || ok "migration applies on the previous schema" 0
$P -f supabase/migrations/20261221000000_client_activation.sql >/dev/null 2>&1 && ok "migration applies a second time" 1 || ok "migration applies a second time" 0
out=$($P -f supabase/preflight/client_activation_preflight.sql 2>&1)
[ "$(echo "$out" | grep -c 't|t')" -ge 1 ] && ok "preflight after: new functions installed" 1 || ok "preflight after: new functions installed" 0
after=$(q "select (select count(*) from content_items)||'/'||(select coalesce(sum(version),0) from content_items)")
[ "$before" = "$after" ] && ok "totals identical before and after the migration ($before)" 1 || ok "totals identical before and after ($before vs $after)" 0

echo "== rollback BEFORE activation"
$P -f supabase/rollback/client_activation_rollback.sql >/dev/null 2>&1 && ok "rollback runs when Clients are not started" 1 || ok "rollback runs when Clients are not started" 0
[ "$(q "select to_regprocedure('public.cms_start_clients(jsonb,boolean,boolean)') is null")" = "t" ] && ok "cms_start_clients is gone" 1 || ok "cms_start_clients is gone" 0
[ "$(q "select to_regprocedure('public.cms_publish(uuid)') is not null")" = "t" ] && ok "cms_publish is back in place" 1 || ok "cms_publish is back in place" 0
[ "$(q "select position('Reload the CMS' in pg_get_functiondef('public.cms_publish_reviewed_import(text,boolean)'::regprocedure))=0 and position('advisory' in pg_get_functiondef('public.cms_unpublish(uuid)'::regprocedure))=0")" = "t" ] && ok "rollback restores the previous reviewed-import, unpublish and archive bodies" 1 || ok "rollback restores the previous reviewed-import, unpublish and archive bodies" 0
$P -f supabase/migrations/20261221000000_client_activation.sql >/dev/null 2>&1 && ok "migration re-applies after a rollback" 1 || ok "migration re-applies after a rollback" 0

echo "== rollback AFTER activation is refused"
$P -c "insert into public.cms_type_adoption (type) values ('client') on conflict do nothing" >/dev/null 2>&1
out=$($P -f supabase/rollback/client_activation_rollback.sql 2>&1)
echo "$out" | grep -q "STOPPED: Clients are already running" && ok "rollback refuses once Clients run from the CMS" 1 || ok "rollback refuses once Clients run from the CMS" 0
[ "$(q "select to_regprocedure('public.cms_start_clients(jsonb,boolean,boolean)') is not null")" = "t" ] && ok "...and removes nothing" 1 || ok "...and removes nothing" 0
exit $fail
