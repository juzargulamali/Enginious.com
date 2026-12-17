-- Phase 5: structured storage for enquiries, and two new CMS content types.
--
-- PURPOSE
--   1. Enquiries. Until now the `technologies` column held at most twelve entries; a longer selection, and the reference project
--      ("Start a similar project"), travelled inside `source_path` as a query string. This migration gives every part its own
--      column, so the complete selection (up to 40, in the visitor's order), the reference project, the project-brief answers and
--      whether the selection could be checked against the published catalogue are stored as data, and `source_path` goes back to
--      being a plain page address.
--   2. CMS. Two content types are allowed in `content_items`: `build_stage` (a stage of "Inside the Build") and `finder` (the
--      Experience Finder configuration). The database's list of link fields gains the four new link fields (19 -> 23).
--
-- EXACT SCHEMA CHANGES
--   public.enquiries
--     technologies                check changed: at most 12 entries -> at most 40 entries (same column, same type, same data)
--     + storage_version           smallint not null default 1, check in (1, 2). 1 = written the earlier way; 2 = structured.
--     + reference_project_id      uuid           stable id of the reference project (no foreign key: the enquiry outlives it)
--     + reference_project_slug    text           its address when the enquiry was sent
--     + reference_project_title   text           its title when the enquiry was sent (server-read, never visitor text)
--     + reference_project_state   text           'confirmed' | 'not_published' | 'unchecked'
--     + technologies_unmatched    text[] not null default '{}'   selected, but not a published technology at submission
--     + catalogue_checked         boolean        true = checked against published content; false = it could not be read
--     + brief                     jsonb          project-brief answers (object, at most 8 kB)
--   public.content_items          type check gains 'build_stage', 'finder'
--   public.cms_ref_fields()       replaced: 19 rows -> 23 rows
--   No table, policy, grant, trigger or index is removed. Row level security is untouched: the public still cannot read or write
--   enquiries, staff read them, staff may update only `status` and `handled_by` (the column-level grant from 20261005030000 does
--   not include the new columns), administrators delete. Rate limiting and attachment tables are untouched.
--
-- EXISTING DATA
--   No existing row is rewritten. Every enquiry already stored keeps `storage_version` 1, its `technologies` and its
--   `source_path` exactly as they are; the website and the CMS keep reading those rows the earlier way, for good. No backfill is
--   needed and none is included.
--
-- BACKWARDS COMPATIBILITY AND DEPLOYMENT ORDER
--   The application is deployed FIRST. Against the earlier schema it detects that the new columns are missing and keeps writing
--   the earlier way (and refuses, with a retryable message, the one case it cannot store faithfully there). After this migration
--   it writes the structured form from the next enquiry on; no setting has to be changed.
--   The earlier application also works against the new schema (it never names the new columns; its rows get storage_version 1).
--
-- PREFLIGHT (read only): supabase/preflight/phase5_preflight.sql      BACKUP: take a database backup first (docs/cms-setup.md 15).
-- VERIFY afterwards: the same preflight file; expected values are written beside each query.
-- ROLLBACK: supabase/rollback/phase5_rollback.sql (keeps a copy of the structured values before removing the columns).
-- Safe to run more than once.

do $prereq$
declare missing text[] := '{}';
begin
  if to_regclass('public.enquiries') is null then missing := array_append(missing, 'public.enquiries'); end if;
  if to_regclass('public.content_items') is null then missing := array_append(missing, 'public.content_items'); end if;
  if to_regprocedure('public.cms_ref_fields()') is null then missing := array_append(missing, 'public.cms_ref_fields() (20261217000000 and 20261218000000)'); end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'enquiries' and column_name = 'attachment_count') then
    missing := array_append(missing, 'enquiries.attachment_count (20261005030000_enquiries_v2.sql)'); end if;
  if cardinality(missing) > 0 then
    raise exception 'ABORTED: earlier migrations are missing: %. Apply them in order first (docs/cms-setup.md). Nothing was changed.', array_to_string(missing, ', ') using errcode = 'P0001';
  end if;
end
$prereq$;

begin;

-- ---------------------------------------------------------------------------------------------------------------- enquiries
alter table public.enquiries
  add column if not exists storage_version         smallint not null default 1,
  add column if not exists reference_project_id    uuid,
  add column if not exists reference_project_slug  text,
  add column if not exists reference_project_title text,
  add column if not exists reference_project_state text,
  add column if not exists technologies_unmatched  text[] not null default '{}',
  add column if not exists catalogue_checked       boolean,
  add column if not exists brief                   jsonb;

do $checks$
declare c record;
begin
  -- The twelve-entry rule, whatever name it was given.
  for c in select conname from pg_constraint where conrelid = 'public.enquiries'::regclass and contype = 'c' and pg_get_constraintdef(oid) ~ 'cardinality\(technologies\) <= 12' loop
    execute format('alter table public.enquiries drop constraint %I', c.conname);
  end loop;
  if not exists (select 1 from pg_constraint where conrelid = 'public.enquiries'::regclass and conname = 'enquiries_technologies_max40') then
    alter table public.enquiries add constraint enquiries_technologies_max40 check (cardinality(technologies) <= 40);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.enquiries'::regclass and conname = 'enquiries_storage_version_check') then
    alter table public.enquiries add constraint enquiries_storage_version_check check (storage_version in (1, 2));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.enquiries'::regclass and conname = 'enquiries_reference_project_check') then
    alter table public.enquiries add constraint enquiries_reference_project_check check (
      (reference_project_slug is null or (reference_project_slug ~ '^[a-z0-9-]{1,80}$'))
      and (reference_project_title is null or char_length(reference_project_title) <= 200)
      and (reference_project_state is null or reference_project_state in ('confirmed', 'not_published', 'unchecked'))
      -- a title is only ever recorded for a project that was read from published content
      and (reference_project_title is null or reference_project_state = 'confirmed'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.enquiries'::regclass and conname = 'enquiries_unmatched_max40') then
    alter table public.enquiries add constraint enquiries_unmatched_max40 check (cardinality(technologies_unmatched) <= 40);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.enquiries'::regclass and conname = 'enquiries_brief_check') then
    alter table public.enquiries add constraint enquiries_brief_check check (brief is null or (jsonb_typeof(brief) = 'object' and pg_column_size(brief) <= 8000));
  end if;
end
$checks$;

comment on column public.enquiries.storage_version is '1 = earlier form (selection beyond twelve and the reference project inside source_path); 2 = structured columns.';
comment on column public.enquiries.catalogue_checked is 'true: technologies and reference project were checked against published content at submission. false: published content could not be read; values are as the visitor sent them (shape-checked only).';
comment on column public.enquiries.technologies_unmatched is 'Selected by the visitor but not a published technology at submission. Never shown as a confirmed technology.';
comment on column public.enquiries.brief is 'Project-brief answers supplied by the visitor (project kind, objectives, space, dates, attendance). Visitor-provided, not verified.';

-- ------------------------------------------------------------------------------------------------------------ content types
do $types$
declare c record;
begin
  for c in select conname from pg_constraint where conrelid = 'public.content_items'::regclass and contype = 'c' and pg_get_constraintdef(oid) ~ '''page_seo''' and pg_get_constraintdef(oid) !~ '''build_stage''' loop
    execute format('alter table public.content_items drop constraint %I', c.conname);
  end loop;
  if not exists (select 1 from pg_constraint where conrelid = 'public.content_items'::regclass and contype = 'c' and pg_get_constraintdef(oid) ~ '''build_stage''') then
    alter table public.content_items add constraint content_items_type_check check (type in (
      'project', 'technology', 'solution', 'company_section', 'person', 'region', 'client',
      'testimonial', 'article', 'role', 'faq', 'setting', 'page_seo', 'build_stage', 'finder'));
  end if;
end
$types$;

-- BEGIN cms_ref_fields (checked against the content model by src/lib/cms/refs-sql.test.ts)
create or replace function public.cms_ref_fields()
returns table (type text, key text, target text, label text) language sql immutable set search_path = '' as $$
  values
    ('project', 'technologies', 'technology', 'Technologies used'),
    ('project', 'related', 'project', 'Related projects (optional)'),
    ('technology', 'projects', 'project', 'Related projects (optional extra)'),
    ('technology', 'related', 'technology', 'Related technologies (optional)'),
    ('technology', 'pairs_with', 'technology', 'Works well with (curated combinations)'),
    ('technology', 'avoid_with', 'technology', 'Do not recommend together with'),
    ('solution', 'technologies', 'technology', 'Relevant technologies'),
    ('solution', 'projects', 'project', 'Relevant projects'),
    ('region', 'services_local', 'solution', 'Services delivered locally from this office'),
    ('region', 'services_dubai', 'solution', 'Services supported by the Dubai team'),
    ('region', 'projects', 'project', 'Featured projects'),
    ('region', 'technologies', 'technology', 'Relevant technologies'),
    ('region', 'team', 'person', 'Local team members'),
    ('client', 'projects', 'project', 'Related projects'),
    ('testimonial', 'client', 'client', 'Client record'),
    ('testimonial', 'project', 'project', 'Related project'),
    ('article', 'author', 'person', 'Author'),
    ('article', 'technologies', 'technology', 'Related technologies'),
    ('article', 'projects', 'project', 'Related projects'),
    ('faq', 'solutions', 'solution', 'Show on these solutions'),
    ('faq', 'technologies', 'technology', 'Show on these technologies'),
    ('build_stage', 'technologies', 'technology', 'Technologies shown with this stage'),
    ('build_stage', 'projects', 'project', 'Projects shown with this stage')
$$;
-- END cms_ref_fields

commit;

notify pgrst, 'reload schema';
