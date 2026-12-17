-- Phase 5 rollback, OPTIONAL LAST STEP. NOT a migration: run it by hand.
-- Use it only when supabase/rollback/phase5_rollback.sql left the wider list of content types in place because `build_stage` or
-- `finder` records still existed, and those records have since been deleted in the CMS. (The rollback file itself cannot be run a
-- second time: it stops with "Nothing to roll back" once the enquiry columns are gone.)
-- It restores the earlier list of content types and nothing else. It refuses, changing nothing, while any such record exists or
-- while the Phase 5 enquiry columns are present (in that case Phase 5 is applied and the wider list is required).
begin;
set local lock_timeout = '10s';
do $types$
declare n integer; c record;
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'enquiries' and column_name = 'storage_version') then
    raise exception 'The Phase 5 columns are present: Phase 5 is applied and needs the wider list of content types. Nothing was changed.' using errcode = 'P0001';
  end if;
  lock table public.content_items in share row exclusive mode;
  select count(*) into n from public.content_items where type in ('build_stage', 'finder');
  if n > 0 then
    raise exception '% build_stage / finder record(s) still exist. Delete them in the CMS first. Nothing was changed.', n using errcode = 'P0001';
  end if;
  for c in select conname from pg_constraint where conrelid = 'public.content_items'::regclass and contype = 'c' and pg_get_constraintdef(oid) ~ '''build_stage''' loop
    execute format('alter table public.content_items drop constraint %I', c.conname);
  end loop;
  if not exists (select 1 from pg_constraint where conrelid = 'public.content_items'::regclass and contype = 'c' and pg_get_constraintdef(oid) ~ '''page_seo''') then
    alter table public.content_items add constraint content_items_type_check check (type in (
      'project', 'technology', 'solution', 'company_section', 'person', 'region', 'client',
      'testimonial', 'article', 'role', 'faq', 'setting', 'page_seo'));
    raise notice 'The earlier list of content types is restored.';
  else
    raise notice 'The earlier list of content types is already in place. Nothing was changed.';
  end if;
end
$types$;
commit;
notify pgrst, 'reload schema';
