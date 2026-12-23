#!/usr/bin/env bash
# PR #32 site approvals release files against LOCAL throw-away databases only: preflight (before and after), migration (twice), backfill, postflight,
# rollback refusal and rollback, old-application/new-schema and new-application/old-schema statements. Synthetic data. Run on its own (it resets the database).
set -uo pipefail
cd "$(dirname "$0")/../.."
bash scripts/test/pg-start.sh >/dev/null
P="psql -h /var/tmp/pgtest -p 54329 -U postgres -d enginious_test -At -v ON_ERROR_STOP=1 -q"
fail=0; ok() { if [ "$2" = "1" ]; then echo "  PASS $1"; else echo "  FAIL $1"; fail=1; fi; }
q() { $P -c "$1" 2>&1 | tr -d '\n'; }
FIG='[{"id":"fg_aaaaaaaaaaaa","label":"Synthetic A","value":30,"kind":"number","suffix":"","unit":"","visible":true,"approved":true},{"id":"fg_bbbbbbbbbbbb","label":"Synthetic B","value":9,"kind":"number","suffix":"","unit":"","visible":true,"approved":false}]'

echo "== previous schema: preflight"
SKIP_MIGRATION=20261223000000 bash scripts/test/db-reset.sh >/dev/null 2>&1
$P -c "insert into public.cms_type_adoption(type) values ('setting')" >/dev/null
$P -c "insert into public.content_items(type,slug,title,draft) values ('setting','site','Site settings','{\"figures_show\":true,\"company_figures\":$FIG,\"privacy_notice_text\":\"n\",\"privacy_retention_text\":\"r\",\"privacy_status\":\"approved\",\"_privacy_text_hash\":\"x\",\"_figures_approved\":[{\"id\":\"fg_aaaaaaaaaaaa\",\"fp\":\"x\"}]}'::jsonb)" >/dev/null
out=$($P -f supabase/preflight/site_approvals_preflight.sql 2>&1); echo "$out" | head -24
echo "$out" | grep -q "ERROR" && ok "preflight is a clean read-only run" 0 || ok "preflight is a clean read-only run" 1
echo "$out" | grep -q "^1. new objects installed.*|f|f|f|f|f|f" && ok "preflight before: no new object is installed" 1 || ok "preflight before: no new object is installed" 0
echo "$out" | grep -q "^3. Site settings drafts.*|1|1|1|0" && ok "preflight before: reports 1 approved figure and 1 approved privacy notice in the draft" 1 || ok "preflight before: reports 1 approved figure and 1 approved privacy notice in the draft" 0
# A legacy LIVE copy (what an earlier publish left behind) is written directly as the database owner, so the "live values unchanged" checks compare real data.
# (An earlier version of this script called cms_publish without a staff session; that was refused, the live table stayed empty and the checks compared empty with empty.)
live() { $P -c "insert into public.content_published(item_id,type,locale,slug,title,data,version) select id,type,locale,slug,title,draft,version from public.content_items where type='setting' and slug='site' on conflict (item_id) do update set data=excluded.data" >/dev/null; }
live
[ "$(q "select count(*) from public.content_published where type='setting' and slug='site'")" -ge 1 ] && ok "fixture: a live Site settings copy exists, so the live-copy checks below are not comparing empty with empty" 1 || ok "fixture: a live copy exists" 0
$P -c "set session_replication_role = replica; update public.content_items set status='published' where false" >/dev/null 2>&1
live_before=$(q "select count(*)||'/'||coalesce(sum(version),0) from public.content_published")
tot_before=$(q "select (select count(*) from content_items)||'/'||(select count(*) from content_published)")
live_json_before=$(q "select md5(coalesce((select data::text from content_published where type='setting' and slug='site'),''))")

echo "== apply the migration twice"
$P -f supabase/migrations/20261223000000_site_approvals.sql >/dev/null 2>&1 && ok "migration applies on the previous schema" 1 || ok "migration applies on the previous schema" 0
out2=$($P -f supabase/migrations/20261223000000_site_approvals.sql 2>&1); echo "$out2" | grep -q "ABORTED: cms_publish_guard_base already exists" && ok "applying it a second time stops safely with a clear message and changes nothing" 1 || ok "applying it a second time stops safely with a clear message" 0
echo "== backfill and postflight"
[ "$(q "select count(*) from public.content_items where type='setting' and slug='site' and draft::text like '%\"approved\": true%'")" = "0" ] && ok "backfill: the unbacked approval flag is withdrawn in the draft" 1 || ok "backfill: the unbacked approval flag is withdrawn in the draft" 0
[ "$(q "select draft->>'privacy_status' from public.content_items where type='setting' and slug='site'")" = "provisional" ] && ok "backfill: the privacy notice is Provisional again in the draft" 1 || ok "backfill: privacy back to Provisional" 0
[ "$(q "select company_figures_kept from (select jsonb_array_length(draft->'company_figures') company_figures_kept from public.content_items where type='setting' and slug='site') x")" = "2" ] && ok "backfill: both figures and their stable ids are kept (only the approval is withdrawn)" 1 || ok "backfill keeps rows" 0
[ "$(q "select md5(coalesce((select data::text from content_published where type='setting' and slug='site'),''))")" = "$live_json_before" ] && ok "the LIVE copy is byte-identical before and after the migration" 1 || ok "the live copy is identical" 0
out=$($P -f supabase/preflight/site_approvals_preflight.sql 2>&1)
echo "$out" | grep -q "^1. new objects installed.*|t|t|t|t|t|t" && ok "postflight: every new object is installed and the write guard is enabled" 1 || ok "postflight: every new object is installed" 0
echo "$out" | grep -q "^7. POSTFLIGHT.*|0$" && ok "postflight: no draft holds an approval that no administrator granted" 1 || ok "postflight: unbacked = 0" 0
echo "$out" | grep -q "^6. grants.*|t|f" && ok "postflight: authenticated may call the approve function, anon may not" 1 || ok "postflight: grants" 0
[ "$(q "select (select count(*) from content_items)||'/'||(select count(*) from content_published)")" = "$tot_before" ] && ok "record counts unchanged (drafts/live)" 1 || ok "record counts unchanged" 0

echo "== old application, new schema"
$P -c "insert into auth.users(id,email) values ('00000000-0000-0000-0000-00000000000a','a@test.local') on conflict do nothing; insert into public.cms_roles(user_id,role,email) values ('00000000-0000-0000-0000-00000000000a','administrator','a@test.local') on conflict do nothing" >/dev/null
$P <<SQL >/dev/null 2>&1 && ok "the previous two-argument restore call still works" 1 || ok "the previous restore call still works" 0
begin; select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}',true); set local role authenticated;
select public.cms_restore_revision((select id from public.content_items where type='setting' and slug='site'), (select min(id) from public.content_revisions)); commit;
SQL
echo "== rollback refuses while database-granted approvals exist"
$P -c "select set_config('request.jwt.claims','{\"sub\":\"00000000-0000-0000-0000-00000000000a\",\"role\":\"authenticated\"}',false)" >/dev/null
$P -c "insert into auth.users(id,email) values ('00000000-0000-0000-0000-00000000000a','a@test.local') on conflict do nothing; insert into public.cms_roles(user_id,role,email) values ('00000000-0000-0000-0000-00000000000a','administrator','a@test.local') on conflict do nothing" >/dev/null
$P <<SQL >/dev/null 2>&1
begin; select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}',true); set local role authenticated;
select public.cms_approve_site_setting((select id from public.content_items where type='setting' and slug='site'), (select version from public.content_items where type='setting' and slug='site'), 'figure', 'fg_aaaaaaaaaaaa'); commit;
SQL
[ "$(q "select count(*) from public.content_items where draft ? '_approvals'")" = "1" ] && ok "an administrator approval through the new function is recorded" 1 || ok "an administrator approval is recorded" 0
s3=$($P -f supabase/preflight/site_approvals_preflight.sql 2>&1 | grep "^3\."); echo "$s3" | awk -F'|' '{print "  (section 3 after an approval: "$0")"}' | cut -c1-200
echo "$s3" | awk -F'|' '{ exit !($5==1 && $6>=1) }' && ok "preflight after a new approval: drafts_with_database_approvals = 1 and the record counts as holding an approval (section 3 is no longer a forecast; it shows what a re-run of the backfill WOULD touch)" 1 || ok "preflight after a new approval" 0
vb=$(q "select version from public.content_items where type='setting' and slug='site'")
out=$($P -f supabase/rollback/site_approvals_rollback.sql 2>&1); echo "$out" | grep -q "STOPPED: Site settings hold approvals" && ok "rollback refuses (nothing changed) while such approvals exist" 1 || ok "rollback refuses while approvals exist" 0
[ "$(q "select version from public.content_items where type='setting' and slug='site'")" = "$vb" ] && [ "$(q "select to_regprocedure('public.cms_approve_site_setting(uuid,integer,text,text)') is not null")" = "t" ] && ok "...and the schema is exactly as before the attempt" 1 || ok "refusal changed nothing" 0
echo "== rollback with the explicit acknowledgement"
$P <<SQL >/dev/null 2>&1
set app.site_approvals_rollback_ack = 'withdraw-approvals';
\i supabase/rollback/site_approvals_rollback.sql
SQL
[ "$(q "select to_regprocedure('public.cms_approve_site_setting(uuid,integer,text,text)') is null and to_regprocedure('public.cms_publish_guard_base(uuid)') is null and to_regprocedure('public.cms_restore_revision(uuid,bigint)') is not null and to_regprocedure('public.cms_restore_revision(uuid,bigint,integer)') is null")" = "t" ] && ok "rollback removes the new objects and restores the previous functions" 1 || ok "rollback restores previous functions" 0
[ "$(q "select count(*) from pg_trigger where tgname='content_items_a_site_approvals'")" = "0" ] && ok "the write guard trigger is gone" 1 || ok "trigger gone" 0
[ "$(q "select count(*) from public.content_items where draft ? '_approvals'")" = "0" ] && ok "draft approvals were withdrawn by the acknowledged rollback (live copy untouched)" 1 || ok "draft approvals withdrawn" 0
[ "$(q "select md5(coalesce((select data::text from content_published where type='setting' and slug='site'),''))")" = "$live_json_before" ] && ok "the LIVE copy is still byte-identical after the rollback" 1 || ok "live copy identical after rollback" 0
out=$($P -f supabase/rollback/site_approvals_rollback.sql 2>&1); echo "$out" | grep -q "STOPPED: the site approvals migration is not applied" && ok "a second rollback refuses cleanly" 1 || ok "a second rollback refuses" 0
$P -f supabase/migrations/20261223000000_site_approvals.sql >/dev/null 2>&1 && ok "the migration can be applied again after a rollback" 1 || ok "re-apply after rollback" 0
echo "== new application, old schema (what the application must do) is proven by the editor suite with SKIP_MIGRATION=20261223000000 (see docs)"
exit $fail
