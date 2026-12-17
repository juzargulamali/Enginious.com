#!/usr/bin/env bash
# LOCAL test of the Phase 5 migration, its read-only preflight and its manual rollback, in a throwaway database (enginious_p5).
# Proves: historical enquiries are not rewritten (identical fingerprint); the migration can be run twice; 40 technologies are accepted
# and 41 refused; the rollback keeps every structured value in a backup table, returns rows to the earlier readable form and restores
# the earlier rules; the migration can then be applied again. Never touches a hosted project.
set -uo pipefail
cd "$(dirname "$0")/../.."
export PGHOST=${PGHOST:-/var/tmp/pgtest} PGPORT=${PGPORT:-54329} PGUSER=postgres
D=enginious_p5
P="psql -X -q -v ON_ERROR_STOP=1 -d $D"
Q() { psql -X -q -At -d $D -c "$1" 2>&1; }
fails=0
check() { if [ "$2" = "$3" ]; then echo "  PASS  $1"; else echo "  FAIL  $1  -> got '$2', expected '$3'"; fails=$((fails+1)); fi; }
M=supabase/migrations/20261219000000_phase5_enquiry_brief.sql
FP="select md5(coalesce(string_agg(id::text || ':' || coalesce(source_path, '') || ':' || array_to_string(technologies, ','), '|' order by id), '')) from public.enquiries"
FP_OLD="$FP where reference in ('ENQ-OLDAAAAA','ENQ-OLDAAAAB')"
slugs() { local out=""; for i in $(seq 1 "$1"); do out="$out${out:+,}\"t$i\""; done; echo "{$out}"; }

psql -X -q -d postgres -c "drop database if exists $D with (force)" -c "create database $D" >/dev/null 2>&1
$P -f supabase/tests/mock-supabase.sql >/dev/null 2>&1
for f in supabase/migrations/*.sql; do [ "$f" = "$M" ] && continue; $P -f "$f" >/dev/null 2>&1 || { echo "earlier migration failed: $f"; exit 2; }; done

# Historical enquiries, written the way the current production application writes them.
Q "insert into public.enquiries (reference, submission_id, region, name, email, message, technologies, source_path) values
  ('ENQ-OLDAAAAA', gen_random_uuid(), 'uae', 'Fixture One', 'one@example.test', 'A historical enquiry.', '$(slugs 12)', '/contact?project=expo&id=11111111-2222-4333-8444-555555555555&title=Expo+2020&also=t13%2Ct14'),
  ('ENQ-OLDAAAAB', gen_random_uuid(), 'ksa', 'Fixture Two', 'two@example.test', 'A second historical enquiry.', '{\"a\"}', '/technologies')" >/dev/null
BEFORE=$(Q "$FP")
check "before: 13 technologies are refused by the earlier rule" "$(Q "insert into public.enquiries (reference, submission_id, region, name, email, message, technologies) values ('ENQ-OLDAAAAC', gen_random_uuid(), 'uae', 'N', 'n@example.test', 'Hello there friend', '$(slugs 13)')" | grep -c "violates check constraint")" "1"
PRE=$($P -At -f supabase/preflight/phase5_preflight.sql 2>&1)
check "preflight runs read-only before the migration and reports 0 Phase 5 columns" "$(echo "$PRE" | grep -c "^2\. enquiry columns present|0$")" "1"
check "preflight changes nothing" "$(Q "$FP")" "$BEFORE"

$P -f "$M" >/dev/null 2>&1; check "the migration applies" "$?" "0"
$P -f "$M" >/dev/null 2>&1; check "the migration can be run a second time" "$?" "0"
check "historical enquiries are not rewritten (identical fingerprint)" "$(Q "$FP")" "$BEFORE"
check "historical enquiries are marked as the earlier form" "$(Q "select string_agg(storage_version::text, ',') from public.enquiries")" "1,1"
POST=$($P -At -f supabase/preflight/phase5_preflight.sql 2>&1)
check "preflight after: 8 columns, 23 link fields" "$(echo "$POST" | grep -cE "^(2\. enquiry columns present\|8|1\. link fields the database knows\|23)$")" "2"
check "staff can still update only handled_by and status" "$(Q "select string_agg(column_name, ',' order by column_name) from information_schema.column_privileges where table_schema='public' and table_name='enquiries' and grantee='authenticated' and privilege_type='UPDATE'")" "handled_by,status"

INS="insert into public.enquiries (reference, submission_id, region, name, email, message, storage_version, technologies, technologies_unmatched, catalogue_checked, reference_project_id, reference_project_slug, reference_project_title, reference_project_state, brief, source_path) values"
check "40 technologies are stored" "$(Q "$INS ('ENQ-NEWAAAAA', gen_random_uuid(), 'uae', 'Fixture New', 'new@example.test', 'A structured enquiry.', 2, '$(slugs 40)', '{gone}', true, '11111111-2222-4333-8444-555555555555', 'expo', 'Expo 2020 & more', 'confirmed', '{\"v\":1,\"city\":\"Dubai\"}', '/project-brief') returning cardinality(technologies)" | head -1)" "40"
check "41 technologies are refused" "$(Q "$INS ('ENQ-NEWAAAAB', gen_random_uuid(), 'uae', 'N', 'n@example.test', 'Hello there friend', 2, '$(slugs 41)', '{}', true, null, null, null, null, null, '/contact')" | grep -c "enquiries_technologies_max40")" "1"
check "a title without a confirmed reference is refused" "$(Q "$INS ('ENQ-NEWAAAAC', gen_random_uuid(), 'uae', 'N', 'n@example.test', 'Hello there friend', 2, '{}', '{}', false, null, 'expo', 'Expo', 'unchecked', null, '/contact')" | grep -c "violates check constraint")" "1"
check "a brief that is not an object is refused" "$(Q "$INS ('ENQ-NEWAAAAD', gen_random_uuid(), 'uae', 'N', 'n@example.test', 'Hello there friend', 2, '{}', '{}', true, null, null, null, null, '[1]', '/contact')" | grep -c "violates check constraint")" "1"
Q "$INS ('ENQ-NEWAAAAE', gen_random_uuid(), 'uae', 'Fixture Unchecked', 'u@example.test', 'Stored during an outage.', 2, '$(slugs 14)', '{}', false, null, 'expo', null, 'unchecked', null, '/contact')" >/dev/null
check "the new content types are accepted" "$(Q "insert into public.content_items (type, slug, title, draft) values ('build_stage', 'fx-stage', 'Stage', '{}'), ('finder', 'experience-finder', 'Finder', '{}') returning 1" | grep -c 1)" "2"

# ---- rollback
RB=$($P -f supabase/rollback/phase5_rollback.sql 2>&1); check "the rollback runs" "$?" "0"
check "the rollback reports the unchecked long selection" "$(echo "$RB" | grep -c "1 enquiries with an unchecked selection")" "1"
check "the rollback reports that the content type list was kept" "$(echo "$RB" | grep -c "build_stage / finder record")" "1"
check "Phase 5 columns are gone" "$(Q "select count(*) from information_schema.columns where table_schema='public' and table_name='enquiries' and column_name in ('storage_version','brief','catalogue_checked')")" "0"
check "every structured value is kept in the backup table" "$(Q "select count(*) || ':' || max(cardinality(technologies)) || ':' || count(brief) from public.enquiries_phase5_backup")" "2:40:1"
check "the backup table is closed to the API roles" "$(Q "select count(*) from information_schema.role_table_grants where table_name='enquiries_phase5_backup' and grantee in ('anon','authenticated')")" "0"
check "the structured enquiry is back in the earlier readable form" "$(Q "select cardinality(technologies) || ' ' || source_path from public.enquiries where reference='ENQ-NEWAAAAA'")" "12 /contact?project=expo&id=11111111-2222-4333-8444-555555555555&title=Expo+2020+%26+more&also=$(seq -f 't%g' 13 40 | paste -sd, | sed 's/,/%2C/g')"
check "historical enquiries are still untouched" "$(Q "$FP_OLD")" "$BEFORE"
check "the earlier twelve-entry rule is back" "$(Q "insert into public.enquiries (reference, submission_id, region, name, email, message, technologies) values ('ENQ-OLDAAAAD', gen_random_uuid(), 'uae', 'N', 'n@example.test', 'Hello there friend', '$(slugs 13)')" | grep -c "violates check constraint")" "1"
check "a second rollback refuses and changes nothing" "$($P -f supabase/rollback/phase5_rollback.sql 2>&1 | grep -c "Nothing to roll back")" "1"
Q "delete from public.content_items where type in ('build_stage','finder')" >/dev/null
# ---- and forward again
$P -f "$M" >/dev/null 2>&1; check "the migration applies again after a rollback" "$?" "0"
check "…and the backup is still there" "$(Q "select count(*) from public.enquiries_phase5_backup")" "2"
psql -X -q -d postgres -c "drop database if exists $D with (force)" >/dev/null 2>&1
echo "failed = $fails"; [ "$fails" = "0" ]
