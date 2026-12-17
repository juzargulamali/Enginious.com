-- Phase 5: RESTORE structured enquiries from public.enquiries_phase5_backup. NOT a migration: run it by hand, and only
--   AFTER supabase/rollback/phase5_rollback.sql was run AND the Phase 5 migration has been applied again.
-- It puts back, for every enquiry that is in the backup and still exists: all technologies in their order, the unmatched selection,
-- the checked / unchecked flag, the reference project (id, slug, title, state), the brief answers, the sent-from path and the
-- ORIGINAL message (removing the note the rollback appended). Enquiries received while the schema was rolled back are not in the
-- backup and are not touched. It can be run more than once. It does not drop the backup table: drop it yourself once verified.
begin;

do $guard$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'enquiries' and column_name = 'storage_version') then
    raise exception 'The Phase 5 columns are not present: apply the Phase 5 migration first. Nothing was changed.' using errcode = 'P0001';
  end if;
  if to_regclass('public.enquiries_phase5_backup') is null then
    raise exception 'public.enquiries_phase5_backup does not exist: there is nothing to restore. Nothing was changed.' using errcode = 'P0001';
  end if;
end
$guard$;

update public.enquiries e set
  storage_version = 2, technologies = b.technologies, technologies_unmatched = coalesce(b.technologies_unmatched, '{}'), catalogue_checked = b.catalogue_checked,
  reference_project_id = b.reference_project_id, reference_project_slug = b.reference_project_slug, reference_project_title = b.reference_project_title,
  reference_project_state = b.reference_project_state, brief = b.brief, source_path = b.source_path, message = coalesce(b.message, e.message)
from public.enquiries_phase5_backup b
where b.id = e.id and b.storage_version = 2 and e.storage_version = 1;

commit;

-- Verification (read-only): both numbers should match unless enquiries were deleted in between.
select (select count(*) from public.enquiries_phase5_backup) as in_backup, (select count(*) from public.enquiries e join public.enquiries_phase5_backup b on b.id = e.id where e.storage_version = 2) as restored;
