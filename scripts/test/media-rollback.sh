#!/usr/bin/env bash
# LOCAL fixture check: the media migration's rollback restores the limits a project REALLY had, not an assumed 15 MB.
# Starts from non-default limits (private 10 MB, documents 40 MB, set by hand before the migration). Never run against hosted.
set -uo pipefail
cd "$(dirname "$0")/../.."
P="psql -h ${PGHOST:-/var/tmp/pgtest} -p ${PGPORT:-54329} -U postgres -d enginious_test -X -q -A -t -v ON_ERROR_STOP=1"
M=supabase/migrations/20261217010000_media_phase2.sql
bash scripts/test/db-reset.sh >/dev/null 2>&1 || { echo "db reset failed"; exit 2; }
fail=0; check() { if [[ "$2" == "$3" ]]; then echo "  PASS  $1"; else echo "  FAIL  $1 (got $2, want $3)"; fail=1; fi; }
limits() { $P -c "select string_agg(id || '=' || coalesce(file_size_limit::text, 'none'), ',' order by id) from storage.buckets where id in ('documents','media','private')"; }
# The state before the migration, with limits someone set by hand.
$P -c "drop function if exists public.cms_media_limits(); drop table public.cms_bucket_limits_before_phase2; update storage.buckets set file_size_limit = 10485760 where id = 'private'; update storage.buckets set file_size_limit = 41943040 where id = 'documents'" >/dev/null
BEFORE=$(limits)
$P -f "$M" >/dev/null 2>&1 || { echo "migration failed"; exit 2; }
check "the migration raises a lower limit and never lowers a higher one" "$(limits)" "documents=41943040,media=4194304,private=26214400"
$P -f "$M" >/dev/null 2>&1
check "running it twice keeps the first record of the earlier limits" "$($P -c "select file_size_limit from public.cms_bucket_limits_before_phase2 where bucket = 'private'")" "10485760"
# The rollback statements, exactly as documented in the migration.
$P -c "update storage.buckets b set file_size_limit = s.file_size_limit from public.cms_bucket_limits_before_phase2 s where b.id = s.bucket; drop table if exists public.cms_bucket_limits_before_phase2; drop function if exists public.cms_media_limits()" >/dev/null
check "the rollback restores the limits as they really were" "$(limits)" "$BEFORE"
bash scripts/test/db-reset.sh >/dev/null 2>&1
exit $fail
