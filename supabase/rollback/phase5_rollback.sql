-- Phase 5 ROLLBACK for 20261219000000_phase5_enquiry_brief.sql. NOT a migration: run it by hand, only if the migration must be undone.
--
-- Usually this is NOT needed: the earlier application works against the Phase 5 schema, so redeploying the earlier application is a
-- complete application rollback with no SQL at all. Run this file only when the schema itself has to return to its earlier shape.
--
-- WHAT IT DOES, in one transaction:
--   1. Copies the structured values AND the original message of every enquiry written in the new form into
--      public.enquiries_phase5_backup (staff cannot read it through the API: row level security on, no grants). Nothing is lost.
--   2. Rewrites those enquiries into the earlier form. The earlier form has ONE meaning for the technologies column and for a
--      reference project in source_path: "checked against published content". So:
--        - CHECKED selection: the first twelve technologies stay in the column; the rest and the CONFIRMED reference project go into
--          source_path exactly as the earlier application wrote them (nothing is truncated).
--        - UNCHECKED selection (the catalogue could not be read when it was sent): the technologies column is EMPTIED and no
--          reference is written to source_path, so nothing unchecked can be shown as verified by the earlier application. The whole
--          selection is appended to the message as plain text, labelled as not checked.
--        - Selections that were not published, a reference that was not published, and the fact that brief answers exist are
--          appended to the message the same way.
--      The note is appended only when the message stays within its 5,000-character limit; otherwise a one-line pointer to the backup
--      is appended, and if even that does not fit the message is left alone. A NOTICE reports each count.
--   3. Removes the Phase 5 columns and restores the twelve-entry rule.
--   4. Restores the earlier list of content types ONLY if no `build_stage` or `finder` record exists; otherwise it leaves the wider
--      list in place (harmless to the earlier application) and says so.
--   5. Does NOT restore cms_ref_fields(): run the "create or replace function public.cms_ref_fields()" statement from
--      supabase/migrations/20261218000000_phase3_link_fields.sql again for the 19-row list.
-- WHAT THE BACKUP KEEPS (per enquiry written in the new form): technologies (all, in order), technologies_unmatched, catalogue_checked,
--   reference project id / slug / title / state, brief answers (jsonb), source_path, storage_version and the original message.
-- WHAT NEEDS MANUAL RECOVERY after a rollback: the brief answers (readable only in the backup table as jsonb), and the structured
--   form of everything above. After the migration is applied again, supabase/rollback/phase5_restore_from_backup.sql puts all of it
--   back, including the original message.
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
  reference_project_title text, reference_project_state text, technologies_unmatched text[], catalogue_checked boolean, brief jsonb, backed_up_at timestamptz not null default now(), message text);
alter table public.enquiries_phase5_backup add column if not exists message text;
alter table public.enquiries_phase5_backup enable row level security;
revoke all on public.enquiries_phase5_backup from anon, authenticated;
insert into public.enquiries_phase5_backup (id, technologies, source_path, storage_version, reference_project_id, reference_project_slug, reference_project_title, reference_project_state, technologies_unmatched, catalogue_checked, brief, message)
  select id, technologies, source_path, storage_version, reference_project_id, reference_project_slug, reference_project_title, reference_project_state, technologies_unmatched, catalogue_checked, brief, message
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

-- What the earlier form has no place for, as labelled plain text for the message. Empty when there is nothing to say.
create or replace function pg_temp.rollback_note(e public.enquiries) returns text language sql immutable as $$
  select case when x.body = '' then '' else E'\n\n--- Kept by the Phase 5 rollback (entered by the visitor, NOT verified) ---' || x.body end
  from (select
      case when e.catalogue_checked is not true and cardinality(e.technologies) > 0
        then E'\nSelected technologies, NOT checked against the catalogue when sent: ' || array_to_string(e.technologies, ', ') else '' end
   || case when e.catalogue_checked is not true and (e.reference_project_slug is not null or e.reference_project_id is not null)
        then E'\nReference project requested, NOT checked when sent: ' || coalesce(e.reference_project_slug, e.reference_project_id::text) else '' end
   || case when cardinality(e.technologies_unmatched) > 0
        then E'\nSelected but not published when sent (not confirmed): ' || array_to_string(e.technologies_unmatched, ', ') else '' end
   || case when e.catalogue_checked is true and e.reference_project_state = 'not_published'
        then E'\nReference project requested but not published when sent: ' || coalesce(e.reference_project_slug, e.reference_project_id::text) else '' end
   || case when e.brief is not null
        then E'\nProject brief answers were supplied: they are kept in the table enquiries_phase5_backup.' else '' end as body) x
$$;

do $rewrite$
declare unchecked integer; pointer integer; untouched integer;
  short constant text := E'\n\n--- Phase 5 rollback: details the earlier form cannot hold are kept in the table enquiries_phase5_backup ---';
begin
  select count(*) into unchecked from public.enquiries e where e.storage_version = 2 and e.catalogue_checked is not true and (cardinality(e.technologies) > 0 or e.reference_project_state is not null);
  select count(*) filter (where char_length(e.message || n.t) > 5000 and char_length(e.message || short) <= 5000),
         count(*) filter (where char_length(e.message || n.t) > 5000 and char_length(e.message || short) > 5000)
    into pointer, untouched
    from public.enquiries e cross join lateral (select pg_temp.rollback_note(e) as t) n where e.storage_version = 2 and n.t <> '';
  if unchecked > 0 then raise notice '% enquiries with an UNCHECKED selection: their technologies column is emptied so nothing unchecked can appear verified; the selection is written into the message and kept in public.enquiries_phase5_backup.', unchecked; end if;
  if pointer > 0 then raise notice '% enquiries: the note did not fit in the message; a one-line pointer to public.enquiries_phase5_backup was appended instead.', pointer; end if;
  if untouched > 0 then raise notice '% enquiries: neither the note nor the pointer fits in the message; the message is unchanged and the details are ONLY in public.enquiries_phase5_backup.', untouched; end if;

  update public.enquiries e set
    message = case when n.t = '' then e.message
                   when char_length(e.message || n.t) <= 5000 then e.message || n.t
                   when char_length(e.message || short) <= 5000 then e.message || short
                   else e.message end,
    source_path = case
      when e.catalogue_checked is true and e.reference_project_state = 'confirmed' and e.reference_project_slug is not null then
        '/contact?project=' || e.reference_project_slug
          || case when e.reference_project_id is not null then '&id=' || e.reference_project_id::text else '' end
          || '&title=' || pg_temp.form_encode(left(regexp_replace(btrim(coalesce(e.reference_project_title, e.reference_project_slug)), '\s+', ' ', 'g'), 100))
          || case when cardinality(e.technologies) > 12 then '&also=' || replace(array_to_string(e.technologies[13:], ','), ',', '%2C') else '' end
      when e.catalogue_checked is true and cardinality(e.technologies) > 12 then '/contact?also=' || array_to_string(e.technologies[13:], ',')
      else e.source_path end,
    -- Only a checked selection may sit in the column of the earlier form.
    technologies = case when e.catalogue_checked is true then e.technologies[1:12] else '{}'::text[] end
  from (select id, pg_temp.rollback_note(x) as t from public.enquiries x where x.storage_version = 2) n
  where e.storage_version = 2 and n.id = e.id;
end
$rewrite$;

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
