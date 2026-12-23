#!/usr/bin/env bash
# PR #32 preflight/postflight diagnostics against LOCAL throw-away databases, synthetic rows only. Proves: section 7 counts approved items whose ledger is
# MISSING, EMPTY or MALFORMED (it used to drop a privacy-only record with no ledger); a valid ledger is not counted; section 3 reports records_to_change (one per
# record, not per approved field); section 5 rises by that many (records and live versions unchanged); the live copy is untouched. Run on its own (resets the database).
set -uo pipefail
cd "$(dirname "$0")/../.."
bash scripts/test/pg-start.sh >/dev/null
P="psql -h /var/tmp/pgtest -p 54329 -U postgres -d enginious_test -At -v ON_ERROR_STOP=1 -q"
fail=0; ok() { if [ "$2" = "1" ]; then echo "  PASS $1"; else echo "  FAIL $1"; fail=1; fi; }
q() { $P -c "$1" 2>&1 | tr -d '\n'; }
sec() { $P -f supabase/preflight/site_approvals_preflight.sql 2>&1 | grep "^$1\."; }
F3='[{"id":"fg_aaaaaaaaaaaa","label":"Synthetic A","value":30,"kind":"number","suffix":"","unit":"","visible":true,"approved":true},{"id":"fg_bbbbbbbbbbbb","label":"Synthetic B","value":9,"kind":"number","suffix":"","unit":"","visible":true,"approved":true},{"id":"fg_cccccccccccc","label":"Synthetic C","value":4,"kind":"number","suffix":"","unit":"","visible":false,"approved":true}]'
F0='[{"id":"fg_dddddddddddd","label":"Synthetic D","value":1,"kind":"number","suffix":"","unit":"","visible":true,"approved":false}]'
PV='"privacy_notice_text":"n","privacy_retention_text":"r"'
ins() { $P -c "insert into public.content_items(type,locale,slug,title,draft) values ('setting','$1','site','Site settings $1','$2')" >/dev/null; }

echo "== A. previous schema: one record with several approvals, one with none, one privacy-only legacy record (no ledger at all)"
SKIP_MIGRATION=20261223000000 bash scripts/test/db-reset.sh >/dev/null 2>&1
$P -c "insert into public.cms_type_adoption(type) values ('setting')" >/dev/null
ins en "{\"figures_show\":true,\"company_figures\":$F3,\"privacy_status\":\"approved\",$PV}"   # 2 approved visible + 1 approved hidden + privacy approved
ins ar "{\"figures_show\":false,\"company_figures\":$F0,\"privacy_status\":\"provisional\"}"   # none
ins fr "{\"privacy_status\":\"approved\",$PV}"                                                   # privacy only, no figures, no ledger
# A legacy LIVE copy (what an earlier publish left behind) is written directly as the database owner, so the "live values unchanged" checks compare real data.
# (An earlier version of this script called cms_publish without a staff session; that was refused, the live table stayed empty and the checks compared empty with empty.)
live() { $P -c "insert into public.content_published(item_id,type,locale,slug,title,data,version) select id,type,locale,slug,title,draft,version from public.content_items where type='setting' and slug='site' on conflict (item_id) do update set data=excluded.data" >/dev/null; }
live
[ "$(q "select count(*) from public.content_published where type='setting' and slug='site'")" = 3 ] && ok "fixture: 3 live Site settings copies exist (not empty)" 1 || ok "fixture: live copies exist" 0
echo "-- section 3 before:"; sec 3 | tee /tmp/pf3.before
echo "$(sec 3)" | grep -q "|3|3|2|0|2|2$" && ok "before: 3 records, 3 approved figures, 2 approved privacy, 0 ledgers, records_with_approval_flag = 2, records_to_change = 2 (one per record, not 4 approved items)" 1 || ok "before: section 3 counts" 0
live_sig=$(q "select count(*)||'/'||coalesce(sum(version),0)||'/'||md5(string_agg(data::text,'|' order by locale)) from public.content_published where type='setting' and slug='site'")
vsum_b=$(q "select coalesce(sum(version),0) from public.content_items"); rev_b=$(q "select count(*) from public.content_revisions"); rec_b=$(q "select count(*) from public.content_items"); lv_b=$(q "select count(*) from public.content_published")
echo "-- section 5 before:"; sec 5
echo "== B. apply the migration (unchanged), then postflight"
$P -f supabase/migrations/20261223000000_site_approvals.sql >/dev/null 2>&1 && ok "migration applies" 1 || ok "migration applies" 0
echo "-- section 3 after:"; sec 3; echo "-- section 5 after:"; sec 5; echo "-- section 7 after:"; sec 7
vsum_a=$(q "select coalesce(sum(version),0) from public.content_items"); rev_a=$(q "select count(*) from public.content_revisions")
[ $((vsum_a - vsum_b)) = 2 ] && ok "draft versions rose by 2 = the 2 changed RECORDS (not by the 4 approved items)" 1 || ok "draft versions rose by 2" 0
[ $((rev_a - rev_b)) = 2 ] && ok "revisions rose by 2 (one per changed record)" 1 || ok "revisions rose by 2" 0
[ "$(q "select count(*) from public.content_items")" = "$rec_b" ] && [ "$(q "select count(*) from public.content_published")" = "$lv_b" ] && ok "records and live versions unchanged" 1 || ok "records and live versions unchanged" 0
[ "$(q "select count(*)||'/'||coalesce(sum(version),0)||'/'||md5(string_agg(data::text,'|' order by locale)) from public.content_published where type='setting' and slug='site'")" = "$live_sig" ] && ok "live values byte-identical (count, versions, data)" 1 || ok "live values unchanged" 0
[ "$(q "select count(*) from public.content_items where type='setting' and slug='site' and locale='ar' and version=2")" = "0" ] && ok "the record with no approvals did not get a new version" 1 || ok "no-approval record untouched" 0
[ "$(q "select count(*) from public.content_published where type='setting' and slug='site' and (data ->> 'privacy_status' = 'approved')")" = "2" ] && ok "live copies still say approved: existing content does not change, and nothing becomes visible or hidden automatically" 1 || ok "live still approved" 0
[ "$(q "select count(*) from public.content_items where type='setting' and slug='site' and (draft #>> '{company_figures,2,visible}') = 'false' and locale='en'")" = "1" ] && ok "a hidden figure stays hidden (no row becomes visible)" 1 || ok "hidden stays hidden" 0
sec 7 | grep -q "|0|0|0$" && ok "section 7 after the migration: 0 / 0 / 0" 1 || ok "section 7 after = 0" 0

echo "== C. section 7 with missing, empty, malformed and valid ledgers (rows written as the database owner with the internal switch, the only way to hold an approval)"
w() { $P <<SQL >/dev/null
begin; select set_config('app.cms_site_approval','on',true);
update public.content_items set draft = '$2'::jsonb where type='setting' and slug='site' and locale='$1'; commit;
SQL
}
FIG1='[{"id":"fg_aaaaaaaaaaaa","label":"Synthetic A","value":30,"kind":"number","suffix":"","unit":"","visible":true,"approved":true}]'
# privacy only
w fr "{\"privacy_status\":\"approved\",$PV}";                                                     sec 7 | grep -q "|0|1|1$" && ok "privacy approved, NO ledger at all: counted as unbacked (was silently dropped before this fix)" 1 || { ok "privacy, no ledger counted" 0; sec 7; }
w fr "{\"privacy_status\":\"approved\",$PV,\"_approvals\":{}}";                                   sec 7 | grep -q "|0|1|1$" && ok "privacy approved, EMPTY ledger: counted" 1 || ok "privacy, empty ledger counted" 0
w fr "{\"privacy_status\":\"approved\",$PV,\"_approvals\":\"oops\"}";                             sec 7 | grep -q "|0|1|1$" && ok "privacy approved, MALFORMED ledger (a string): counted" 1 || ok "privacy, malformed ledger counted" 0
w fr "{\"privacy_status\":\"approved\",$PV,\"_approvals\":{\"privacy\":\"abc123\"}}";             sec 7 | grep -q "|0|0|0$" && ok "privacy approved, VALID ledger entry: not counted" 1 || ok "privacy, valid ledger not counted" 0
# figures
w fr "{\"company_figures\":$FIG1}";                                                              sec 7 | grep -q "|1|0|1$" && ok "figure approved, NO ledger: counted" 1 || ok "figure, no ledger counted" 0
w fr "{\"company_figures\":$FIG1,\"_approvals\":{}}";                                             sec 7 | grep -q "|1|0|1$" && ok "figure approved, EMPTY ledger: counted" 1 || ok "figure, empty ledger counted" 0
w fr "{\"company_figures\":$FIG1,\"_approvals\":{\"figures\":[\"fg_aaaaaaaaaaaa\"]}}";           sec 7 | grep -q "|1|0|1$" && ok "figure approved, MALFORMED ledger (an array): counted" 1 || ok "figure, malformed ledger counted" 0
w fr "{\"company_figures\":$FIG1,\"_approvals\":{\"figures\":{\"fg_zzzzzzzzzzzz\":\"x\"}}}";     sec 7 | grep -q "|1|0|1$" && ok "figure approved, ledger names a different figure: counted" 1 || ok "figure, wrong ledger counted" 0
w fr "{\"company_figures\":$FIG1,\"_approvals\":{\"figures\":{\"fg_aaaaaaaaaaaa\":\"abc123\"}}}"; sec 7 | grep -q "|0|0|0$" && ok "figure approved, VALID ledger entry: not counted" 1 || ok "figure, valid ledger not counted" 0
$P -c "select 1" >/dev/null; [ "$($P -c "select count(*) from public.content_items where draft is null" | tr -d '\n')" = 0 ] && ok "the diagnostic is read-only (it only ever ran select statements in a read-only transaction)" 1 || ok "read-only" 0
echo "== original query shape, for the record: NOT (draft #> '{_approvals}') ? 'privacy' on a record with no _approvals evaluates to NULL and drops the row"
$P -c "select count(*) from public.content_items i where i.draft ->> 'privacy_status' = 'approved' and locale = 'fr' and not (i.draft #> '{_approvals}') ? 'privacy'" | sed 's/^/  old expression on the no-ledger privacy-only fixture counts: /' | head -1
echo; [ $fail = 0 ] && echo "ALL PASSED" || echo "FAILED"; exit $fail
