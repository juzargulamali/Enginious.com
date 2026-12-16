-- Phase 2: stable relationships and publish safeguards.
--
-- What this adds
--   1. content_slug_history   every slug a record has ever had (kept by a trigger, backfilled from revisions). Staff read only.
--                             Lets Content Health prove "this old slug belonged to that record" and detect slug reuse.
--   2. cms_ref_fields()       the link fields of the content model (kept in step with src/lib/cms/schema.ts by a unit test).
--   3. cms_bind_refs / cms_bind_reference_ids   write the stable identity (ref_ids) next to links that match a record by exact
--                             slug. Text, order and versions are untouched; ambiguous slugs (reused) are left alone.
--   4. cms_publish            now also refuses, under one advisory lock so concurrent publishes cannot slip past each other:
--                               - a technology whose category is not in the PUBLISHED category list;
--                               - Site settings that remove a category a published technology still uses;
--                               - a new or CHANGED link that matches no record (by identity, slug or redirect), or a
--                                 slug-only link whose slug has belonged to more than one record.
--                             A link is "already live" only with the same text AND the same identity. Those, and categories
--                             that are already live, are not re-judged: existing problems are reported by
--                             Content Health with a repair path and never block unrelated edits. Drafts always save.
--                             cms_publish_reviewed_import publishes through cms_publish, so the bulk step has the same rules and
--                             stays all-or-nothing.
--
-- The application works with or without this migration: links are stored in JSON either way, and the same rules run in the
-- server actions. This file is the database backstop. It changes no visible content.
--
-- ROLLBACK (run as one transaction; content is not touched, `ref_ids` keys already written are harmless and may stay):
--   begin;
--   create or replace function public.cms_publish(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $f$
--   declare t text;
--   begin
--     perform public.cms_assert_staff();
--     select type into t from public.content_items where id = p_id;
--     if t is not null and public.cms_has_starter(t) and not exists (select 1 from public.cms_type_adoption a where a.type = t)
--        and coalesce(current_setting('app.cms_adopting', true), '') <> '1' then
--       raise exception 'validation: This content type still shows the built-in starter content on the live site. An administrator must first use "Review and publish imported content" for this type.' using errcode = 'P0001';
--     end if;
--     return public.cms_publish_core(p_id);
--   end $f$;
--   drop function if exists public.cms_bind_reference_ids(), public.cms_bind_reference_ids_core(), public.cms_bind_refs(text, jsonb),
--     public.cms_publish_guard(uuid), public.cms_live_tech_categories(), public.cms_tech_category_keys(jsonb), public.cms_cat_slug(text),
--     public.cms_ref_slugs(jsonb, text), public.cms_ref_fields();
--   drop trigger if exists content_slug_history_track on public.content_items;
--   drop function if exists public.content_slug_history_track();
--   drop table if exists public.content_slug_history;
--   drop policy if exists "staff read repair decisions" on public.cms_audit;
--   -- content_items_before: remove the three lines marked "phase 2" below (or re-run its definition from 20261005010000_cms_content.sql).
--   commit;

do $prereq$
begin
  if to_regprocedure('public.cms_publish_core(uuid)') is null or to_regprocedure('public.cms_publish_reviewed_import(text, boolean)') is null then
    raise exception 'ABORTED: apply the earlier migrations first (up to 20261006000000_import_review.sql). Nothing was changed.' using errcode = 'P0001';
  end if;
end
$prereq$;

begin;

-- ------------------------------------------------------------------------------------------------------------ slug history
create table if not exists public.content_slug_history (
  item_id    uuid not null,   -- deliberately NOT a foreign key: the history of a deleted record must survive it (slug reuse detection)
  type       text not null,
  slug       text not null,
  first_seen timestamptz not null default now(),
  primary key (item_id, slug)
);
create index if not exists content_slug_history_lookup on public.content_slug_history (type, slug);
alter table public.content_slug_history enable row level security;
drop policy if exists "staff read slug history" on public.content_slug_history;
create policy "staff read slug history" on public.content_slug_history for select to authenticated using (public.cms_is_staff());
revoke all on public.content_slug_history from anon;
grant select on public.content_slug_history to authenticated;

create or replace function public.content_slug_history_track()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.content_slug_history (item_id, type, slug) values (new.id, new.type, new.slug) on conflict do nothing;
  return null;
end $$;
drop trigger if exists content_slug_history_track on public.content_items;
create trigger content_slug_history_track after insert or update of slug on public.content_items
  for each row execute function public.content_slug_history_track();

insert into public.content_slug_history (item_id, type, slug, first_seen)
select x.item_id, i.type, x.slug, min(x.at) from (
  select id as item_id, slug, created_at as at from public.content_items
  union all select item_id, slug, created_at from public.content_revisions
  union all select item_id, slug, published_at from public.content_published
) x join public.content_items i on i.id = x.item_id
group by x.item_id, i.type, x.slug
on conflict do nothing;

-- Records deleted before this migration: their revisions went with them, but each deletion was written to the audit log with the
-- slug it had ("type/slug"). Each becomes a history row under a fresh id that matches no record, which is exactly what a deleted
-- owner looks like from now on. Run once: skipped when a deleted owner is already recorded for that slug.
insert into public.content_slug_history (item_id, type, slug, first_seen)
select gen_random_uuid(), split_part(a.target, '/', 1), split_part(a.target, '/', 2), min(a.created_at)
from public.cms_audit a
where a.action = 'content.delete' and a.target ~ '^[a-z_]+/[a-z0-9]+(-[a-z0-9]+)*$'
  and not exists (select 1 from public.content_slug_history h where h.type = split_part(a.target, '/', 1) and h.slug = split_part(a.target, '/', 2)
                  and not exists (select 1 from public.content_items i where i.id = h.item_id))
group by a.target;

-- Reviewers' decisions on repair proposals ("dismissed", "reconsider") are audit rows. All staff may read those rows (and only
-- those), so a dismissal made by one person is remembered for every reviewer. The rest of the audit log stays administrators only.
drop policy if exists "staff read repair decisions" on public.cms_audit;
create policy "staff read repair decisions" on public.cms_audit for select to authenticated
  using (public.cms_is_staff() and action in ('content.repair_dismiss', 'content.repair_reconsider'));

-- ------------------------------------------------------------------------------------------------------------- link fields
-- BEGIN cms_ref_fields (checked against the content model by src/lib/cms/refs-sql.test.ts)
create or replace function public.cms_ref_fields()
returns table (type text, key text, target text, label text) language sql immutable set search_path = '' as $$
  values
    ('project', 'technologies', 'technology', 'Technologies used'),
    ('technology', 'projects', 'project', 'Related projects'),
    ('solution', 'technologies', 'technology', 'Related technologies'),
    ('solution', 'projects', 'project', 'Related projects'),
    ('region', 'services_local', 'solution', 'Services delivered locally from this office'),
    ('region', 'services_dubai', 'solution', 'Services supported by the Dubai team'),
    ('region', 'projects', 'project', 'Featured projects'),
    ('client', 'projects', 'project', 'Related projects'),
    ('testimonial', 'client', 'client', 'Client record'),
    ('testimonial', 'project', 'project', 'Related project'),
    ('article', 'author', 'person', 'Author'),
    ('article', 'technologies', 'technology', 'Related technologies'),
    ('article', 'projects', 'project', 'Related projects')
$$;
-- END cms_ref_fields

-- The slugs stored in a link field (one slug as text, or an ordered list).
create or replace function public.cms_ref_slugs(p_data jsonb, p_key text)
returns text[] language sql immutable set search_path = '' as $$
  select case jsonb_typeof(p_data -> p_key)
    when 'array' then coalesce((select array_agg(v order by o) from jsonb_array_elements_text(p_data -> p_key) with ordinality as e(v, o) where v <> ''), '{}')
    when 'string' then case when p_data ->> p_key <> '' then array[p_data ->> p_key] else '{}'::text[] end
    else '{}'::text[] end
$$;

-- Adds ref_ids for links that match exactly one record by slug. Never changes the slug text or an id that is already there.
-- A slug that another record held before (history, including records deleted since), that a different record is published
-- under, or whose address redirects elsewhere, is ambiguous and left unbound: a person decides it in Content health.
-- The same rule as slugStanding() in src/lib/cms/refs.ts, which the editor's save uses.
create or replace function public.cms_bind_refs(p_type text, p_data jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f record; s text; tid uuid; m jsonb; changed boolean := false;
  ids jsonb := case when jsonb_typeof(p_data -> 'ref_ids') = 'object' then p_data -> 'ref_ids' else '{}'::jsonb end;
begin
  for f in select * from public.cms_ref_fields() r where r.type = p_type loop
    m := case when jsonb_typeof(ids -> f.key) = 'object' then ids -> f.key else '{}'::jsonb end;
    foreach s in array public.cms_ref_slugs(p_data, f.key) loop
      if m ? s then continue; end if;
      select i.id into tid from public.content_items i where i.type = f.target and i.slug = s and i.locale = 'en';
      if tid is null then continue; end if;
      if exists (select 1 from public.content_slug_history h where h.type = f.target and h.slug = s and h.item_id <> tid) then continue; end if;
      if exists (select 1 from public.content_published p where p.type = f.target and p.slug = s and p.locale = 'en' and p.item_id <> tid) then continue; end if;
      -- The slug's own address redirects somewhere: it used to be something else.
      if public.cms_path_prefix(f.target) is not null and exists (select 1 from public.redirects r where r.source_path = public.cms_path_prefix(f.target) || s and r.enabled) then continue; end if;
      m := m || jsonb_build_object(s, tid::text);
      changed := true;
    end loop;
    if m <> '{}'::jsonb then ids := jsonb_set(ids, array[f.key], m); end if;
  end loop;
  if changed then return jsonb_set(p_data, '{ref_ids}', ids); end if;
  return p_data;
end $$;
revoke all on function public.cms_bind_refs(text, jsonb) from public, anon, authenticated;

-- content_items_before, unchanged except for the "phase 2" lines: binding identities is bookkeeping, not an edit, so it must not
-- create a new version (which would mark every published record as having unpublished edits).
create or replace function public.content_items_before()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid(); new.updated_by := auth.uid(); new.version := 1;
    new.status := 'draft'; new.published_version := null; new.published_at := null;
    return new;
  end if;
  -- Locked columns can only change through the cms_* functions (which set app.cms_internal).
  if coalesce(current_setting('app.cms_internal', true), '') <> '1' then
    new.id := old.id; new.type := old.type; new.locale := old.locale; new.status := old.status;
    new.published_version := old.published_version; new.published_at := old.published_at;
    new.translation_group := old.translation_group; new.created_by := old.created_by; new.created_at := old.created_at;
  end if;
  if coalesce(current_setting('app.cms_binding', true), '') = '1'                                                   -- phase 2
     and new.title is not distinct from old.title and new.slug is not distinct from old.slug                       -- phase 2
     and (new.draft - 'ref_ids') is not distinct from (old.draft - 'ref_ids') then return new; end if;             -- phase 2
  if new.draft is distinct from old.draft or new.title is distinct from old.title or new.slug is distinct from old.slug then
    new.version := old.version + 1;
    new.updated_at := now();
    new.updated_by := auth.uid();
  end if;
  return new;
end $$;

create or replace function public.cms_bind_reference_ids_core()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare d integer; p integer;
begin
  perform set_config('app.cms_binding', '1', true);
  with u as (
    update public.content_items i set draft = public.cms_bind_refs(i.type, i.draft)
    -- Archived records are left exactly as they are (the preflight counts the same set). A record that is restored later
    -- has its links bound the next time it is saved, or by "bind references" in Content health.
    where i.type in (select r.type from public.cms_ref_fields() r) and i.status <> 'archived'
      and public.cms_bind_refs(i.type, i.draft) is distinct from i.draft returning 1
  ) select count(*) into d from u;
  with u as (
    update public.content_published c set data = public.cms_bind_refs(c.type, c.data)
    where c.type in (select r.type from public.cms_ref_fields() r) and public.cms_bind_refs(c.type, c.data) is distinct from c.data returning 1
  ) select count(*) into p from u;
  perform set_config('app.cms_binding', '', true);
  return jsonb_build_object('drafts', d, 'published', p);
end $$;
revoke all on function public.cms_bind_reference_ids_core() from public, anon, authenticated;

-- Administrator action (Content Health): bind the links that are still slug-only, for example after an import.
create or replace function public.cms_bind_reference_ids()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare res jsonb;
begin
  if not public.cms_is_administrator() then raise exception 'Not authorised.' using errcode = '42501'; end if;
  res := public.cms_bind_reference_ids_core();
  perform public.cms_audit_log('content.bind_references', 'all', res);
  return res;
end $$;
revoke all on function public.cms_bind_reference_ids() from public, anon;
grant execute on function public.cms_bind_reference_ids() to authenticated;

-- ---------------------------------------------------------------------------------------------------------- category rule
-- Mirrors catSlug / resolveTechCategories / effectiveTechCategories in src/content/technologies.ts.
create or replace function public.cms_cat_slug(s text)
returns text language sql immutable set search_path = '' as $$
  select left(regexp_replace(regexp_replace(replace(lower(coalesce(s, '')), '&', 'and'), '[^a-z0-9]+', '-', 'g'), '^-|-$', '', 'g'), 40)
$$;

create or replace function public.cms_tech_category_keys(p_records jsonb)
returns text[] language plpgsql immutable set search_path = '' as $$
declare r jsonb; label text; k text; keys text[] := '{}';
begin
  if jsonb_typeof(p_records) = 'array' then
    for r in select * from jsonb_array_elements(p_records) loop
      if jsonb_typeof(r) <> 'object' or jsonb_typeof(r -> 'label') is distinct from 'string' then continue; end if;
      label := regexp_replace(r ->> 'label', '^\s+|\s+$', '', 'g');
      if label = '' then continue; end if;
      k := public.cms_cat_slug(case when jsonb_typeof(r -> 'key') = 'string' and regexp_replace(r ->> 'key', '^\s+|\s+$', '', 'g') <> '' then r ->> 'key' else label end);
      if k = '' or k = any (keys) then continue; end if;
      keys := keys || k;
    end loop;
  end if;
  if cardinality(keys) = 0 then return array['kinetic', 'interactive', 'immersive', 'ai', 'robotics', 'games']; end if;
  return keys;
end $$;

-- The categories the public site uses now: published Site settings once Settings are served from the CMS, else the built-in list.
create or replace function public.cms_live_tech_categories()
returns text[] language sql stable security definer set search_path = '' as $$
  select public.cms_tech_category_keys(case when 'setting' = any (public.cms_type_initialised())
    then (select p.data -> 'technology_categories' from public.content_published p where p.type = 'setting' and p.locale = 'en' and p.slug = 'site') end)
$$;
revoke all on function public.cms_live_tech_categories() from public, anon;
grant execute on function public.cms_live_tech_categories() to authenticated;

-- ---------------------------------------------------------------------------------------------------------- publish guard
create or replace function public.cms_publish_guard(p_id uuid)
returns text[] language plpgsql stable security definer set search_path = '' as $$
declare it public.content_items; live jsonb; problems text[] := '{}'; f record; s text; bid text; ok boolean; tid uuid;
  prefix text; path text; nxt text; hops integer; gone text; names text; n integer; cat text;
begin
  select * into it from public.content_items where id = p_id;
  if not found then return problems; end if;
  select data into live from public.content_published where item_id = p_id;

  cat := coalesce(it.draft ->> 'category', '');
  if it.type = 'technology' and cat <> '' and not (cat = any (public.cms_live_tech_categories())) then
    problems := array_append(problems, format('The category "%s" is not in the published category list (Site settings, Technology categories). Choose a current category, or publish Site settings first if the category is new.', cat));
  end if;

  if it.type = 'setting' and it.slug = 'site' then
    for gone in select unnest(public.cms_live_tech_categories()) except select unnest(public.cms_tech_category_keys(it.draft -> 'technology_categories')) loop
      select string_agg(p.title, ', ' order by p.title), count(*) into names, n from public.content_published p where p.type = 'technology' and p.data ->> 'category' = gone;
      if n > 0 then
        problems := array_append(problems, format('The category "%s" is still used by %s published technolog%s (%s). Move %s to another category first, or keep this category.', gone, n, case when n = 1 then 'y' else 'ies' end, left(names, 300), case when n = 1 then 'it' else 'them' end));
      end if;
    end loop;
  end if;

  for f in select * from public.cms_ref_fields() r where r.type = it.type loop
    -- A target type the site still serves from built-in content has no records to check against.
    if not exists (select 1 from public.content_items i where i.type = f.target) and not (f.target = any (public.cms_type_initialised())) then continue; end if;
    prefix := public.cms_path_prefix(f.target);
    foreach s in array public.cms_ref_slugs(it.draft, f.key) loop
      bid := it.draft #>> array['ref_ids', f.key, s];
      -- Exempt only when the live version holds the SAME link: same text AND same identity (or none on both sides). The same
      -- text tied to another record is a different link and is judged. (Mirrors newInvalidRefs in src/lib/cms/refs.ts.)
      if live is not null and s = any (public.cms_ref_slugs(live, f.key))
         and lower(coalesce(live #>> array['ref_ids', f.key, s], '')) = lower(coalesce(bid, '')) then continue; end if;
      if bid is not null then
        ok := exists (select 1 from public.content_items i where i.id::text = lower(bid) and i.type = f.target);
      else
        select i.id into tid from public.content_items i where i.type = f.target and i.slug = s and i.locale = 'en';
        ok := tid is not null;
        if ok and (exists (select 1 from public.content_slug_history h where h.type = f.target and h.slug = s and h.item_id <> tid)
                   or (prefix is not null and exists (select 1 from public.redirects r where r.source_path = prefix || s and r.enabled))) then
          problems := array_append(problems, format('%s: the slug "%s" has belonged to more than one record, so it is not certain which one this link means. Remove it and choose the record again.', f.label, s));
          continue;
        end if;
        if not ok and prefix is not null then
          path := prefix || s; hops := 0;
          loop
            select r.target into nxt from public.redirects r where r.source_path = path and r.enabled;
            exit when not found;
            hops := hops + 1;
            exit when hops > 8;
            path := regexp_replace(split_part(split_part(nxt, '?', 1), '#', 1), '(.)/+$', '\1');
          end loop;
          ok := hops between 1 and 8 and left(path, length(prefix)) = prefix
            and exists (select 1 from public.content_items i where i.type = f.target and i.slug = substr(path, length(prefix) + 1));
        end if;
      end if;
      if not ok then
        problems := array_append(problems, format('%s: "%s" does not match any record (it may have been renamed or deleted). Remove it or choose the current record.', f.label, s));
      end if;
    end loop;
  end loop;
  return problems;
end $$;
revoke all on function public.cms_publish_guard(uuid) from public, anon, authenticated;

create or replace function public.cms_publish(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t text; problems text[];
begin
  perform public.cms_assert_staff();
  select type into t from public.content_items where id = p_id;
  if t is not null and public.cms_has_starter(t)
     and not exists (select 1 from public.cms_type_adoption a where a.type = t)
     and coalesce(current_setting('app.cms_adopting', true), '') <> '1' then
    raise exception 'validation: This content type still shows the built-in starter content on the live site. An administrator must first use "Review and publish imported content" for this type.' using errcode = 'P0001';
  end if;
  -- One publish at a time: a technology and the Site settings it depends on (or a record and the record it links to) cannot
  -- both pass their checks against a state the other is about to change. Released when the transaction ends.
  perform pg_advisory_xact_lock(hashtextextended('enginious.cms_publish', 0));
  problems := public.cms_publish_guard(p_id);
  if cardinality(problems) > 0 then
    raise exception 'validation: %', array_to_string(problems, ' | ') using errcode = 'P0001';
  end if;
  return public.cms_publish_core(p_id);
end $$;
revoke all on function public.cms_publish(uuid) from public, anon;
grant execute on function public.cms_publish(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------- backfill
-- Bind the existing slug-only links (exact, unambiguous matches only). No text, order, version or status changes.
select public.cms_bind_reference_ids_core();

commit;
