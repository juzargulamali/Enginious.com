#!/usr/bin/env bash
# LOCAL test of the Phase 5 migration, its read-only preflight and its manual rollback, in a throwaway database (enginious_p5).
# Proves: historical enquiries are not rewritten (identical fingerprint); the migration can be run twice; 40 technologies are accepted
# and 41 refused; the rollback keeps every structured value in a backup table, returns rows to the earlier readable form WITHOUT letting
# an unchecked selection look verified, and restores the earlier rules; the migration can then be applied again and the restore script
# brings every structured enquiry back byte-identical. Never touches a hosted project.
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
Q "$INS ('ENQ-NEWAAAAF', gen_random_uuid(), 'uae', 'Fixture Long', 'l@example.test', repeat('x', 4850), 2, '$(slugs 30)', '{}', false, null, null, null, null, null, '/contact')" >/dev/null
FP_NEW="select md5(string_agg(reference || array_to_string(technologies, ',') || array_to_string(technologies_unmatched, ',') || coalesce(catalogue_checked::text, '') || coalesce(reference_project_id::text, '') || coalesce(reference_project_slug, '') || coalesce(reference_project_title, '') || coalesce(reference_project_state, '') || coalesce(brief::text, '') || coalesce(source_path, '') || message, '|' order by reference)) from public.enquiries where storage_version = 2"
NEW_BEFORE=$(Q "$FP_NEW")
check "the new content types are accepted" "$(Q "insert into public.content_items (type, slug, title, draft) values ('build_stage', 'fx-stage', 'Stage', '{}'), ('finder', 'experience-finder', 'Finder', '{}') returning 1" | grep -c 1)" "2"

# ---- rollback
RB=$($P -f supabase/rollback/phase5_rollback.sql 2>&1); check "the rollback runs" "$?" "0"
check "the rollback reports the unchecked selection" "$(echo "$RB" | grep -c "2 enquiries with an UNCHECKED selection")" "1"
check "UNCHECKED after rollback: nothing is left in the technologies column or in source_path that the earlier form would show as verified" "$(Q "select cardinality(technologies) || ' ' || source_path from public.enquiries where reference='ENQ-NEWAAAAE'")" "0 /contact"
check "UNCHECKED after rollback: the whole selection of 14 and the reference are readable in the message, labelled as not checked" "$(Q "select count(*) from public.enquiries where reference='ENQ-NEWAAAAE' and message like 'Stored during an outage.%NOT verified%Selected technologies, NOT checked against the catalogue when sent: $(seq -f 't%g' 1 14 | paste -sd'|' | sed 's/|/, /g')%Reference project requested, NOT checked when sent: expo%'")" "1"
check "UNCHECKED after rollback: the backup holds all 14 in order, the unchecked flag, the reference and the original message" "$(Q "select array_to_string(b.technologies, ',') || ' ' || b.catalogue_checked || ' ' || b.reference_project_slug || ' ' || b.reference_project_state || ' ' || b.message from public.enquiries_phase5_backup b join public.enquiries e on e.id=b.id where e.reference='ENQ-NEWAAAAE'")" "$(seq -f 't%g' 1 14 | paste -sd,) false expo unchecked Stored during an outage."
check "CHECKED after rollback: the unmatched selection and the existence of brief answers are noted in the message" "$(Q "select count(*) from public.enquiries where reference='ENQ-NEWAAAAA' and message like 'A structured enquiry.%Selected but not published when sent (not confirmed): gone%Project brief answers were supplied%'")" "1"
check "a message with no room for the note gets the one-line pointer and stays within the limit" "$(Q "select (char_length(message) <= 5000) || ' ' || (message like '%details the earlier form cannot hold are kept in the table enquiries_phase5_backup%') || ' ' || cardinality(technologies) from public.enquiries where reference='ENQ-NEWAAAAF'")" "true true 0"
check "the rollback reports that the content type list was kept" "$(echo "$RB" | grep -c "build_stage / finder record")" "1"
check "Phase 5 columns are gone" "$(Q "select count(*) from information_schema.columns where table_schema='public' and table_name='enquiries' and column_name in ('storage_version','brief','catalogue_checked')")" "0"
check "every structured value is kept in the backup table" "$(Q "select count(*) || ':' || max(cardinality(technologies)) || ':' || count(brief) || ':' || count(message) from public.enquiries_phase5_backup")" "3:40:1:3"
check "the backup table is closed to the API roles" "$(Q "select count(*) from information_schema.role_table_grants where table_name='enquiries_phase5_backup' and grantee in ('anon','authenticated')")" "0"
check "the structured enquiry is back in the earlier readable form" "$(Q "select cardinality(technologies) || ' ' || source_path from public.enquiries where reference='ENQ-NEWAAAAA'")" "12 /contact?project=expo&id=11111111-2222-4333-8444-555555555555&title=Expo+2020+%26+more&also=$(seq -f 't%g' 13 40 | paste -sd, | sed 's/,/%2C/g')"
check "historical enquiries are still untouched" "$(Q "$FP_OLD")" "$BEFORE"
check "the earlier twelve-entry rule is back" "$(Q "insert into public.enquiries (reference, submission_id, region, name, email, message, technologies) values ('ENQ-OLDAAAAD', gen_random_uuid(), 'uae', 'N', 'n@example.test', 'Hello there friend', '$(slugs 13)')" | grep -c "violates check constraint")" "1"
check "a second rollback refuses and changes nothing" "$($P -f supabase/rollback/phase5_rollback.sql 2>&1 | grep -c "Nothing to roll back")" "1"
CT=supabase/rollback/phase5_restore_content_types.sql
check "content types: the separate step refuses while build_stage / finder records exist" "$($P -f $CT 2>&1 | grep -c "still exist")" "1"
Q "delete from public.content_items where type in ('build_stage','finder')" >/dev/null
check "content types: after the records are deleted the separate step restores the earlier list" "$($P -f $CT 2>&1 | grep -c "earlier list of content types is restored")" "1"
check "content types: build_stage is refused again" "$(Q "insert into public.content_items (type, slug, title, draft) values ('build_stage', 'fx-stage2', 'Stage', '{}')" | grep -c "violates check constraint")" "1"
check "content types: the separate step can be run again and changes nothing" "$($P -f $CT 2>&1 | grep -c "already in place")" "1"
# ---- and forward again
$P -f "$M" >/dev/null 2>&1; check "the migration applies again after a rollback" "$?" "0"
check "…and the backup is still there" "$(Q "select count(*) from public.enquiries_phase5_backup")" "3"
check "re-applied, before the restore: rolled-back enquiries read as the earlier form, and the unchecked one shows no technology" "$(Q "select string_agg(storage_version || ':' || cardinality(technologies), ',' order by reference) from public.enquiries where reference like 'ENQ-NEW%'")" "1:12,1:0,1:0"
RS=$($P -At -f supabase/rollback/phase5_restore_from_backup.sql 2>&1); check "the restore from the backup runs" "$?" "0"
check "the restore reports every backed-up enquiry restored" "$(echo "$RS" | grep -c "^3|3$")" "1"
check "after the restore every structured enquiry is byte-identical to before the rollback (selection, flags, reference, brief, path, message)" "$(Q "$FP_NEW")" "$NEW_BEFORE"
check "historical enquiries are still untouched after the restore" "$(Q "$FP_OLD")" "$BEFORE"
$P -f supabase/rollback/phase5_restore_from_backup.sql >/dev/null 2>&1; check "the restore can be run a second time" "$?" "0"

# ---- rollback under concurrent enquiries (state here: migration applied, three structured enquiries, identical backup rows)
RBF=supabase/rollback/phase5_rollback.sql
TMP=$(mktemp -d)
cols() { Q "select count(*) from information_schema.columns where table_schema='public' and table_name='enquiries' and column_name='storage_version'"; }
SROW() { echo "('$1', gen_random_uuid(), 'uae', 'Fixture Concurrent', 'c@example.test', 'Arrived during maintenance.', 2, '$(slugs 40)', '{gone}', true, '11111111-2222-4333-8444-555555555555', 'expo', 'Expo 2020', 'confirmed', '{\"v\":1,\"city\":\"Riyadh\"}', '/project-brief')"; }
forward() { $P -f "$M" >/dev/null 2>&1 && $P -f supabase/rollback/phase5_restore_from_backup.sql >/dev/null 2>&1; }
# The window the finding describes, held open for three seconds: after the backup is taken, before the rows are rewritten.
slow() { sed 's/^-- application\/x-www-form-urlencoded.*/select pg_sleep(3);/' "$1"; }

# D. A backup row that differs from its enquiry aborts everything.
Q "update public.enquiries_phase5_backup set message = 'not the original' where id = (select id from public.enquiries where reference='ENQ-NEWAAAAA')" >/dev/null
check "verification: a backup row that differs from its enquiry aborts the rollback" "$($P -f $RBF 2>&1 | grep -c "Backup verification failed for 1 enquiries (ENQ-NEWAAAAA)")" "1"
check "verification: after the abort nothing was changed" "$(cols) $(Q "$FP_NEW")" "1 $NEW_BEFORE"
Q "update public.enquiries_phase5_backup b set message = e.message from public.enquiries e where e.id = b.id" >/dev/null

# B. The lock cannot be had (an enquiry is being written in a transaction that stays open): the rollback stops and changes nothing.
psql -X -q -d $D -c "begin" -c "$INS $(SROW ENQ-CONAAAAB)" -c "select pg_sleep(13)" -c "commit" >/dev/null 2>&1 &
W=$!; sleep 1
check "lock: with an enquiry transaction open for longer than the limit, the rollback stops with a lock timeout" "$($P -f $RBF 2>&1 | grep -c "lock timeout")" "1"
wait $W
check "lock: after the timeout nothing was changed, and the enquiry being written is stored intact" "$(cols) $(Q "select storage_version || ':' || cardinality(technologies) || ':' || (brief->>'city') from public.enquiries where reference='ENQ-CONAAAAB'") $(Q "select count(*) from public.enquiries_phase5_backup")" "1 2:40:Riyadh 3"

# A. An enquiry is being written when the rollback starts: the rollback waits, then backs it up before converting it.
psql -X -q -d $D -c "begin" -c "$INS $(SROW ENQ-CONAAAAA)" -c "select pg_sleep(3)" -c "commit" >/dev/null 2>&1 &
W=$!; sleep 1
RA=$($P -f $RBF 2>&1); check "in flight: the rollback waits for the enquiry being written and then runs" "$?" "0"
wait $W
check "in flight: that enquiry is in the backup, complete (40 technologies, reference, brief, original message)" "$(Q "select cardinality(b.technologies) || ':' || b.reference_project_slug || ':' || (b.brief->>'city') || ':' || b.message from public.enquiries_phase5_backup b join public.enquiries e on e.id=b.id where e.reference='ENQ-CONAAAAA'")" "40:expo:Riyadh:Arrived during maintenance."
check "in flight: the rollback reports every converted enquiry as backed up" "$(echo "$RA" | grep -c "5 structured enquiries converted; all 5 are in public.enquiries_phase5_backup")" "1"
forward; check "in flight: after migration and restore all five are structured again" "$(Q "select count(*) from public.enquiries where storage_version = 2")" "5"

# C. An enquiry arrives in the window between the backup and the rewrite.
slow $RBF > "$TMP/new.sql"
$P -f "$TMP/new.sql" > "$TMP/c.log" 2>&1 &
R=$!; sleep 1
T0=$(date +%s%N)
CERR=$(Q "$INS $(SROW ENQ-CONAAAAC)"); CMS=$(( ($(date +%s%N) - T0) / 1000000 ))
wait $R; check "window: the rollback completes" "$?" "0"
check "window: the structured write waited for the rollback (over one second) and was then refused whole, because the columns are gone" "$([ "$CMS" -gt 1000 ] && echo waited) $(echo "$CERR" | grep -c 'column "storage_version" of relation "enquiries" does not exist')" "waited 1"
check "window: nothing of it was stored half-way, and nothing was converted without a backup" "$(Q "select count(*) from public.enquiries where reference='ENQ-CONAAAAC'") $(grep -c "5 structured enquiries converted; all 5" "$TMP/c.log")" "0 1"
# What the application does next on that error (route.ts: falls back to the earlier form in the same request).
check "window: the same enquiry is then stored in the earlier form, so it is not lost" "$(Q "insert into public.enquiries (reference, submission_id, region, name, email, message, technologies, source_path) values ('ENQ-CONAAAAC', gen_random_uuid(), 'uae', 'Fixture Concurrent', 'c@example.test', 'Arrived during maintenance.', '$(slugs 12)', '/contact') returning cardinality(technologies)" | head -1)" "12"
forward; check "window: after migration and restore the five are structured and the late one stays in the earlier form" "$(Q "select count(*) filter (where storage_version = 2) || ':' || count(*) filter (where reference='ENQ-CONAAAAC' and storage_version = 1) from public.enquiries")" "5:1"

# REPRODUCED: the same arrival against the rollback file as it was before this correction (commit 69a3309).
if git show 69a3309:supabase/rollback/phase5_rollback.sql > "$TMP/old-src.sql" 2>/dev/null; then
  slow "$TMP/old-src.sql" > "$TMP/old.sql"
  $P -f "$TMP/old.sql" > "$TMP/o.log" 2>&1 &
  R=$!; sleep 1
  Q "$INS $(SROW ENQ-CONAAAAD)" >/dev/null
  wait $R
  check "REPRODUCED on the earlier file: an enquiry arriving in the window was converted with NO backup row" "$(Q "select count(*) || ':' || (select count(*) from public.enquiries_phase5_backup b where b.id = e.id) || ':' || cardinality(e.technologies) from public.enquiries e where e.reference='ENQ-CONAAAAD' group by e.id, e.technologies")" "1:0:12"
else
  echo "  SKIP  the earlier rollback file is not available in this checkout (commit 69a3309)"
fi
rm -rf "$TMP"
psql -X -q -d postgres -c "drop database if exists $D with (force)" >/dev/null 2>&1
echo "failed = $fails"; [ "$fails" = "0" ]
