-- Phase 5 ROLLBACK for 20261219000000_phase5_enquiry_brief.sql. NOT a migration: run it by hand, only if the migration must be undone.
--
-- Usually this is NOT needed: the earlier application works against the Phase 5 schema, so redeploying the earlier application is a
-- complete application rollback with no SQL at all. Run this file only when the schema itself has to return to its earlier shape.
--
-- WHAT IT DOES, in one transaction:
--   1. Copies the structured values of every enquiry written in the new form into public.enquiries_phase5_backup (staff cannot read it
--      through the API: row level security on, no grants). Nothing is lost.
--   2. Rewrites those enquiries into the earlier form: the first twelve technologies stay in the column; for enquiries whose selection
--      was checked against the catalogue, the rest and the confirmed reference project go back into source_path exactly as the earlier
--      application wrote them. Selections that were NOT checked keep only the first twelve in the column (the earlier form has no way to
--      mark them unchecked); the full list stays in the backup table and a NOTICE reports how many rows this affects.
--   3. Removes the Phase 5 columns and restores the twelve-entry rule.
--   4. Restores the earlier list of content types ONLY if no `build_stage` or `finder` record exists; otherwise it leaves the wider
--      list in place (harmless to the earlier application) and says so.
--   5. Does NOT restore cms_ref_fields(): run the "create or replace function public.cms_ref_fields()" statement from
--      supabase/migrations/20261218000000_phase3_link_fields.sql again for the 19-row list.
-- BACKUP FIRST. To re-apply Phase 5 later, run the migration again; the backup table is kept until you drop it.

begin;

do $guard$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'enquiries' and column_name = 'storage_version') then
    raise exception 'Nothing to roll back: the Phase 5 columns are not present. Nothing was changed.' using errcode = 'P0001';
  end if;
end
$guard$;

create table if not exists public.enquiries_phase5_backup (
  id uuid primary key, technologies text[], source_path text, storage_version smallint, reference_project_id uuid, reference_project_slug text,
  reference_project_title text, reference_project_state text, technologies_unmatched text[], catalogue_checked boolean, brief jsonb, backed_up_at timestamptz not null default now());
alter table public.enquiries_phase5_backup enable row level security;
revoke all on public.enquiries_phase5_backup from anon, authenticated;
insert into public.enquiries_phase5_backup (id, technologies, source_path, storage_version, reference_project_id, reference_project_slug, reference_project_title, reference_project_state, technologies_unmatched, catalogue_checked, brief)
  select id, technologies, source_path, storage_version, reference_project_id, reference_project_slug, reference_project_title, reference_project_state, technologies_unmatched, catalogue_checked, brief
    from public.enquiries where storage_version = 2
  on conflict (id) do nothing;

-- application/x-www-form-urlencoded, as URLSearchParams writes it (space becomes "+").
create or replace function pg_temp.form_encode(t text) returns text language plpgsql immutable as $$
declare out text := ''; b bytea := convert_to(t, 'UTF8'); c int;
begin
  for i in 0 .. length(b) - 1 loop
    c := get_byte(b, i);
    if c = 32 then out := out || '+';
    elsif (c between 48 and 57) or (c between 65 and 90) or (c between 97 and 122) or c in (42, 45, 46, 95) then out := out || chr(c);
    else out := out || '%' || upper(lpad(to_hex(c), 2, '0'));
    end if;
  end loop;
  return out;
end $$;

do $rewrite$
declare unchecked integer;
begin
  select count(*) into unchecked from public.enquiries where storage_version = 2 and catalogue_checked is not true and cardinality(technologies) > 12;
  if unchecked > 0 then raise notice '% enquiries with an unchecked selection longer than twelve keep only the first twelve in the column; the full lists are in public.enquiries_phase5_backup.', unchecked; end if;
end
$rewrite$;

update public.enquiries e set
  source_path = case
    when e.catalogue_checked is true and e.reference_project_state = 'confirmed' and e.reference_project_slug is not null then
      '/contact?project=' || e.reference_project_slug
        || case when e.reference_project_id is not null then '&id=' || e.reference_project_id::text else '' end
        || '&title=' || pg_temp.form_encode(left(regexp_replace(btrim(coalesce(e.reference_project_title, e.reference_project_slug)), '\s+', ' ', 'g'), 100))
        || case when cardinality(e.technologies) > 12 then '&also=' || replace(array_to_string(e.technologies[13:], ','), ',', '%2C') else '' end
    when e.catalogue_checked is true and cardinality(e.technologies) > 12 then '/contact?also=' || array_to_string(e.technologies[13:], ',')
    else e.source_path end,
  technologies = e.technologies[1:12]
where e.storage_version = 2;

alter table public.enquiries drop constraint if exists enquiries_technologies_max40;
alter table public.enquiries add constraint enquiries_technologies_check check (cardinality(technologies) <= 12);
alter table public.enquiries
  drop column if exists storage_version, drop column if exists reference_project_id, drop column if exists reference_project_slug,
  drop column if exists reference_project_title, drop column if exists reference_project_state, drop column if exists technologies_unmatched,
  drop column if exists catalogue_checked, drop column if exists brief;

do $types$
declare n integer; c record;
begin
  select count(*) into n from public.content_items where type in ('build_stage', 'finder');
  if n > 0 then
    raise notice 'The list of content types was left as it is: % build_stage / finder record(s) exist. Delete them in the CMS and run this file again to restore the earlier list.', n;
  else
    for c in select conname from pg_constraint where conrelid = 'public.content_items'::regclass and contype = 'c' and pg_get_constraintdef(oid) ~ '''build_stage''' loop
      execute format('alter table public.content_items drop constraint %I', c.conname);
    end loop;
    if not exists (select 1 from pg_constraint where conrelid = 'public.content_items'::regclass and contype = 'c' and pg_get_constraintdef(oid) ~ '''page_seo''') then
      alter table public.content_items add constraint content_items_type_check check (type in (
        'project', 'technology', 'solution', 'company_section', 'person', 'region', 'client',
        'testimonial', 'article', 'role', 'faq', 'setting', 'page_seo'));
    end if;
  end if;
end
$types$;

commit;

notify pgrst, 'reload schema';
