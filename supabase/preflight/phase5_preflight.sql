-- Phase 5 preflight and verification. READ ONLY: one read-only transaction of SELECTs. It changes nothing.
-- Run it BEFORE 20261219000000_phase5_enquiry_brief.sql and keep the output; run it again AFTER and compare.
-- It prints counts only: no name, email, message or any other enquiry content.
begin transaction read only;

select '1. link fields the database knows' as section, count(*) as fields from public.cms_ref_fields();   -- 19 before, 23 after

select '2. enquiry columns present' as section,
  count(*) filter (where column_name in ('storage_version', 'reference_project_id', 'reference_project_slug', 'reference_project_title', 'reference_project_state', 'technologies_unmatched', 'catalogue_checked', 'brief')) as phase5_columns   -- 0 before, 8 after
from information_schema.columns where table_schema = 'public' and table_name = 'enquiries';

select '3. limit on enquiries.technologies' as section, conname, pg_get_constraintdef(oid) as rule   -- "<= 12" before, "<= 40" after
from pg_constraint where conrelid = 'public.enquiries'::regclass and contype = 'c' and pg_get_constraintdef(oid) ~ 'cardinality\(technologies\)';

-- Existing enquiries are not rewritten: these four numbers must be identical before and after.
select '4. enquiries (must be identical after the migration)' as section,
  count(*) as enquiries,
  coalesce(sum(cardinality(technologies)), 0) as technologies_in_column,
  count(*) filter (where source_path like '/contact?%project=%') as with_reference_in_source_path,
  count(*) filter (where source_path like '/contact?%also=%') as with_overflow_in_source_path,
  md5(coalesce(string_agg(id::text || ':' || coalesce(source_path, '') || ':' || array_to_string(technologies, ','), '|' order by id), '')) as fingerprint
from public.enquiries;

select '5. content types allowed' as section, pg_get_constraintdef(oid) ~ '''build_stage''' as includes_phase5_types   -- false before, true after
from pg_constraint where conrelid = 'public.content_items'::regclass and contype = 'c' and pg_get_constraintdef(oid) ~ '''page_seo''';

select '6. content totals (must be identical after the migration)' as section,
  (select count(*) from public.content_items) as records, (select count(*) from public.content_published) as live_versions,
  (select coalesce(sum(version), 0) from public.content_items) as sum_of_versions;

select '7. enquiry access rules (must be identical after the migration)' as section, policyname, cmd, roles::text
from pg_policies where schemaname = 'public' and tablename = 'enquiries' order by policyname;

select '8. columns staff may update on enquiries (must stay: handled_by, status)' as section, string_agg(column_name, ', ' order by column_name) as columns
from information_schema.column_privileges where table_schema = 'public' and table_name = 'enquiries' and grantee = 'authenticated' and privilege_type = 'UPDATE';

rollback;
