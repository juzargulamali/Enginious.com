#!/usr/bin/env bash
# PR #32: the read-only FORECAST (preflight section 3 records_to_change) against the ACTUAL backfill, on the previous schema, with synthetic older-style rows.
# For every case: forecast (the record alone) vs actual new draft version and revision after the unchanged migration. Then the same rows together: section 3 forecast == section 5 delta.
# Also: live bytes, hidden state, record and live counts, permissions, rollback. Local throw-away database only; synthetic rows. Resets the database; run on its own.
# usage: PREFLIGHT=<path to a preflight file> bash scripts/test/preflight-forecast.sh      (default: supabase/preflight/site_approvals_preflight.sql)
set -uo pipefail
cd "$(dirname "$0")/../.."
PF=${PREFLIGHT:-supabase/preflight/site_approvals_preflight.sql}
bash scripts/test/pg-start.sh >/dev/null
P="psql -h /var/tmp/pgtest -p 54329 -U postgres -d enginious_test -At -v ON_ERROR_STOP=1 -q"
fail=0; ok() { if [ "$2" = "1" ]; then echo "  PASS $1"; else echo "  FAIL $1"; fail=1; fi; }
q() { $P -c "$1" 2>&1 | tr -d '\n'; }
last() { awk -F'|' '{print $NF}'; }
sec() { $P -f "$PF" 2>&1 | grep "^$1\."; }
PV='"privacy_notice_text":"Synthetic notice","privacy_retention_text":"Synthetic retention"'
FA='{"id":"fg_aaaaaaaaaaaa","label":"Synthetic A","value":30,"kind":"number","suffix":"","unit":"","visible":true,"approved":true}'
FB='{"id":"fg_bbbbbbbbbbbb","label":"Synthetic B","value":9,"kind":"number","suffix":"","unit":"","visible":true,"approved":true}'
# locale|description|expected-actual-change(1/0)|draft
CASES=(
"en|figure with no approved property (visible false)|1|{\"figures_show\":true,\"company_figures\":[{\"label\":\"Projects delivered\",\"value\":100,\"visible\":false}]}"
"ar|provisional, stale legacy keys only, no active approval|1|{\"figures_show\":false,\"privacy_status\":\"provisional\",$PV,\"_figures_approved\":true,\"_privacy_text_hash\":\"deadbeef\"}"
"fr|explicit approved:false, no legacy keys|0|{\"figures_show\":true,\"company_figures\":[{\"id\":\"fg_dddddddddddd\",\"label\":\"Synthetic D\",\"value\":1,\"kind\":\"number\",\"visible\":false,\"approved\":false}],\"privacy_status\":\"provisional\",$PV}"
"de|normal record, no figures|0|{\"figures_show\":false,\"privacy_status\":\"provisional\",$PV}"
"es|multi-approval: 2 approved figures + approved privacy|1|{\"figures_show\":true,\"company_figures\":[$FA,$FB],\"privacy_status\":\"approved\",$PV}"
"it|approved is JSON null|1|{\"company_figures\":[{\"id\":\"fg_eeeeeeeeeeee\",\"label\":\"Synthetic E\",\"value\":5,\"approved\":null}]}"
"pt|approved is the string true and the number 1|1|{\"company_figures\":[{\"id\":\"fg_ffffffffffff\",\"label\":\"Synthetic F\",\"value\":5,\"approved\":\"true\"},{\"id\":\"fg_gggggggggggg\",\"label\":\"Synthetic G\",\"value\":5,\"approved\":1}]}"
"nl|one figure false, one with no approved property|1|{\"company_figures\":[{\"id\":\"fg_hhhhhhhhhhhh\",\"label\":\"H\",\"value\":1,\"approved\":false},{\"id\":\"fg_iiiiiiiiiiii\",\"label\":\"I\",\"value\":2}]}"
"ja|company_figures is an empty array|0|{\"figures_show\":true,\"company_figures\":[]}"
"ko|company_figures is not an array (null)|0|{\"figures_show\":true,\"company_figures\":null}"
"zh|array holding only non-objects|0|{\"company_figures\":[1,\"x\",null]}"
"ru|stale _approvals ledger, no approved flag|1|{\"company_figures\":[{\"id\":\"fg_jjjjjjjjjjjj\",\"label\":\"J\",\"value\":3,\"approved\":false}],\"_approvals\":{\"figures\":{\"fg_jjjjjjjjjjjj\":\"abc\"}}}"
"tr|privacy approved only, no ledger|1|{\"privacy_status\":\"approved\",$PV}"
)
ins() { $P -c "insert into public.content_items(type,locale,slug,title,draft) values ('setting','$1','site','Site settings $1','$2')" >/dev/null; }
clear_rows() { $P -c "delete from public.content_items where type='setting' and slug='site'" >/dev/null; }
live() { $P -c "insert into public.content_published(item_id,type,locale,slug,title,data,version) select id,type,locale,slug,title,draft,version from public.content_items where type='setting' and slug='site' on conflict (item_id) do update set data=excluded.data" >/dev/null; }

echo "preflight file under test: $PF"
echo "== 1. previous schema: each case ALONE, forecast from section 3 (records_to_change = last column)"
SKIP_MIGRATION=20261223000000 bash scripts/test/db-reset.sh >/dev/null 2>&1
$P -c "insert into public.cms_type_adoption(type) values ('setting')" >/dev/null
declare -A FC
for c in "${CASES[@]}"; do IFS='|' read -r loc desc exp draft <<<"$c"; clear_rows; ins "$loc" "$draft" || { echo "  FIXTURE REFUSED by the previous schema: $loc ($desc)"; fail=1; continue; }
  FC[$loc]=$(sec 3 | last); done
clear_rows
echo "== 2. all cases together; live copies written; snapshot"
for c in "${CASES[@]}"; do IFS='|' read -r loc desc exp draft <<<"$c"; ins "$loc" "$draft"; done
live
snap() { $P -c "select locale||'|'||version||'|'||(select count(*) from public.content_revisions r where r.item_id=i.id)||'|'||md5(draft::text) from public.content_items i where type='setting' and slug='site' order by locale"; }
snap > /tmp/pfc.before
live_sig=$(q "select count(*)||'/'||sum(version)||'/'||md5(string_agg(data::text,'|' order by locale)) from public.content_published where type='setting' and slug='site'")
vis_live=$(q "select md5(string_agg(coalesce(f->>'visible','-'),',' order by p.locale, ord)) from public.content_published p, jsonb_array_elements(case when jsonb_typeof(p.data->'company_figures')='array' then p.data->'company_figures' else '[]'::jsonb end) with ordinality as t(f,ord) where p.type='setting' and p.slug='site'")
vis_draft=$(q "select md5(string_agg(coalesce(f->>'visible','-'),',' order by i.locale, ord)) from public.content_items i, jsonb_array_elements(case when jsonb_typeof(i.draft->'company_figures')='array' then i.draft->'company_figures' else '[]'::jsonb end) with ordinality as t(f,ord) where i.type='setting' and i.slug='site'")
rec_b=$(q "select count(*) from public.content_items"); lv_b=$(q "select count(*) from public.content_published")
echo "-- section 3 (all together):"; sec 3 | tee /tmp/pfc.s3; echo "-- section 5 before:"; sec 5 | tee /tmp/pfc.s5b
vb=$(sec 5 | awk -F'|' '{print $4}'); rb=$(sec 5 | awk -F'|' '{print $5}'); agg=$(sec 3 | last); flag=$(sec 3 | awk -F'|' '{print $(NF-1)}')
echo "== 3. apply the migration (unchanged)"
$P -f supabase/migrations/20261223000000_site_approvals.sql >/dev/null 2>&1 && ok "migration applies on the previous schema" 1 || ok "migration applies" 0
snap > /tmp/pfc.after; echo "-- section 5 after:"; sec 5
va=$(sec 5 | awk -F'|' '{print $4}'); ra=$(sec 5 | awk -F'|' '{print $5}')
echo; printf "  %-4s %-62s %9s %7s %7s\n" locale case forecast version revision
actual_total=0
for c in "${CASES[@]}"; do IFS='|' read -r loc desc exp draft <<<"$c"
  b=$(grep "^$loc|" /tmp/pfc.before); a=$(grep "^$loc|" /tmp/pfc.after)
  dv=$(( $(cut -d'|' -f2 <<<"$a") - $(cut -d'|' -f2 <<<"$b") )); dr=$(( $(cut -d'|' -f3 <<<"$a") - $(cut -d'|' -f3 <<<"$b") )); actual_total=$((actual_total+dv))
  printf "  %-4s %-62s %9s %7s %7s\n" "$loc" "$desc" "${FC[$loc]:-?}" "$dv" "$dr"
  [ "${FC[$loc]:-x}" = "$dv" ] && [ "$dv" = "$dr" ] && [ "$dv" = "$exp" ] && ok "$loc: forecast ${FC[$loc]} = actual version +$dv = revision +$dr (expected $exp): $desc" 1 || ok "$loc: forecast ${FC[$loc]:-?} vs actual version +$dv, revision +$dr (expected $exp): $desc" 0
done
[ "$agg" = "$actual_total" ] && [ $((va-vb)) = "$agg" ] && [ $((ra-rb)) = "$agg" ] && ok "section 3 forecast ($agg) = section 5 delta in versions (+$((va-vb))) and revisions (+$((ra-rb))) = sum of per-record changes ($actual_total)" 1 || ok "aggregate forecast $agg vs section 5 versions +$((va-vb)), revisions +$((ra-rb)), per-record sum $actual_total" 0
echo "  true approval totals stay separate: records_with_approval_flag=$flag (not the same number as records_to_change=$agg when older rows only need normalising)"
[ "$flag" != "$agg" ] && ok "records_with_approval_flag ($flag) differs from records_to_change ($agg): normalization-only records are counted in the forecast and not as approvals" 1 || ok "flag vs change counts differ" 0
[ "$(q "select count(*) from public.content_items")" = "$rec_b" ] && [ "$(q "select count(*) from public.content_published")" = "$lv_b" ] && ok "records and live versions unchanged" 1 || ok "records and live versions unchanged" 0
[ "$(q "select count(*)||'/'||sum(version)||'/'||md5(string_agg(data::text,'|' order by locale)) from public.content_published where type='setting' and slug='site'")" = "$live_sig" ] && ok "live copies byte-identical (count, versions, data)" 1 || ok "live copies unchanged" 0
[ "$(q "select md5(string_agg(coalesce(f->>'visible','-'),',' order by p.locale, ord)) from public.content_published p, jsonb_array_elements(case when jsonb_typeof(p.data->'company_figures')='array' then p.data->'company_figures' else '[]'::jsonb end) with ordinality as t(f,ord) where p.type='setting' and p.slug='site'")" = "$vis_live" ] && ok "live visible/hidden state unchanged" 1 || ok "live visible state" 0
[ "$(q "select md5(string_agg(coalesce(f->>'visible','-'),',' order by i.locale, ord)) from public.content_items i, jsonb_array_elements(case when jsonb_typeof(i.draft->'company_figures')='array' then i.draft->'company_figures' else '[]'::jsonb end) with ordinality as t(f,ord) where i.type='setting' and i.slug='site'")" = "$vis_draft" ] && ok "draft visible/hidden state unchanged (no hidden row became visible; the 'visible' flags are identical)" 1 || ok "draft visible state" 0
[ "$(q "select count(*) from public.content_items where type='setting' and slug='site' and draft::text like '%\"approved\": true%'")" = "0" ] && [ "$(q "select count(*) from public.content_items where type='setting' and slug='site' and (draft ? '_figures_approved' or draft ? '_privacy_text_hash' or draft ? '_approvals')")" = "0" ] && ok "after: no approved:true, no legacy key, no ledger in any draft" 1 || ok "after: drafts normalised" 0
sec 7 | grep -q "|0|0|0$" && ok "section 7 after: 0 / 0 / 0" 1 || ok "section 7 after" 0
echo "-- section 3 after (NOT a forecast any more):"; sec 3
[ "$(q "select has_function_privilege('authenticated','public.cms_approve_site_setting(uuid,integer,text,text)','execute')::text||has_function_privilege('anon','public.cms_approve_site_setting(uuid,integer,text,text)','execute')::text")" = "truefalse" ] && ok "permissions: authenticated may call the approve function, anon may not" 1 || ok "permissions" 0
echo "== 4. rollback (no approvals granted through the new function, so no acknowledgement is needed)"
out=$($P -f supabase/rollback/site_approvals_rollback.sql 2>&1)
[ "$(q "select to_regprocedure('public.cms_approve_site_setting(uuid,integer,text,text)') is null and to_regprocedure('public.cms_publish_guard_base(uuid)') is null")" = "t" ] && ok "rollback removes the new objects" 1 || { ok "rollback removes the new objects" 0; echo "$out" | tail -3; }
[ "$(q "select count(*)||'/'||sum(version)||'/'||md5(string_agg(data::text,'|' order by locale)) from public.content_published where type='setting' and slug='site'")" = "$live_sig" ] && [ "$(q "select count(*) from public.content_items")" = "$rec_b" ] && ok "after rollback: live copies byte-identical, record count unchanged" 1 || ok "after rollback live/records" 0
echo; [ $fail = 0 ] && echo "ALL PASSED" || echo "FAILED"; exit $fail
