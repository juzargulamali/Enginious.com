-- Enhancement 04: start the Clients section with a reviewed selection instead of all imported drafts.
-- Additive: two functions are replaced, nothing is activated, no data is read or changed by applying this file.
--   1. cms_client_publish_problems(jsonb): the client publication rules the application already enforces (name permission, logo
--      permission, relationship approval and wording) so a direct call to the database cannot publish what the CMS refuses.
--   2. cms_publish(uuid): the previous body (relationships_publish_guards) plus the client rules above.
--   3. cms_start_clients(jsonb, boolean, boolean): administrator only; verifies the exact reviewed set (id, version, order,
--      featured) under row locks, publishes it through cms_publish and adopts the Clients section, all in one transaction.
--   4. cms_unpublish, cms_archive and cms_publish_reviewed_import: the publish lock is taken first (one lock order everywhere); the
--      older reviewed import refuses type 'client' (it takes a type, not the reviewed set).
-- Rollback: use supabase/rollback/client_activation_rollback.sql (tested by scripts/test/client-activation-rollback.sh) and read
-- docs/cms-setup.md section 19.5. BEFORE activation it removes cms_start_clients and cms_client_publish_problems and restores the
-- previous bodies of cms_publish, cms_unpublish, cms_archive and cms_publish_reviewed_import, after which this migration can be
-- applied again. AFTER activation (a 'client' row in cms_type_adoption) the rollback file refuses to run and removes nothing; no SQL
-- here restores the built-in starter list, which needs a separate, reviewed, owner-approved change (docs/cms-setup.md 19.5).
begin;

do $prereq$
begin
  if to_regprocedure('public.cms_publish_guard(uuid)') is null or to_regprocedure('public.cms_publish_core(uuid)') is null
     or to_regclass('public.cms_type_adoption') is null then
    raise exception 'ABORTED: apply 20261217000000_relationships_publish_guards.sql first. Nothing was changed.' using errcode = 'P0001';
  end if;
end
$prereq$;

create or replace function public.cms_client_publish_problems(p_data jsonb)
returns text[] language plpgsql immutable set search_path = '' as $$
declare problems text[] := '{}';
begin
  if (p_data -> '_display_approved') is distinct from 'true'::jsonb then
    problems := array_append(problems, 'Confirm the permission to show this client''s name publicly (Approvals) before publishing.');
  end if;
  if (btrim(coalesce(p_data ->> 'logo', '')) <> '' or btrim(coalesce(p_data ->> 'logo_dark', '')) <> '')
     and (p_data -> '_logo_approved') is distinct from 'true'::jsonb then
    problems := array_append(problems, 'Tick "Logo use approved" before publishing a logo, or remove the logo.');
  end if;
  if coalesce(p_data ->> 'relationship', '') in ('direct', 'agency', 'partner', 'end_brand') then
    if (p_data -> '_relationship_approved') is distinct from 'true'::jsonb then
      problems := array_append(problems, 'Approve the relationship before publishing it.');
    end if;
    if btrim(coalesce(p_data ->> 'attribution', '')) = '' then
      problems := array_append(problems, 'Approved attribution wording is required.');
    end if;
  end if;
  return problems;
end $$;
revoke all on function public.cms_client_publish_problems(jsonb) from public, anon, authenticated;

create or replace function public.cms_publish(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t text; problems text[]; d jsonb;
begin
  perform public.cms_assert_staff();
  -- Lock order everywhere (publish, bulk, reviewed import, start, unpublish, archive): 1) the publish advisory lock, 2) the record row.
  -- The record is then READ UNDER ITS ROW LOCK, so the permission check, the reference guard and the copy written by cms_publish_core are
  -- the same version: an editor's change committed while this call waited can no longer slip in between check and write.
  perform pg_advisory_xact_lock(hashtextextended('enginious.cms_publish', 0));
  select type, draft into t, d from public.content_items where id = p_id for update;
  if t is not null and public.cms_has_starter(t)
     and not exists (select 1 from public.cms_type_adoption a where a.type = t)
     and coalesce(current_setting('app.cms_adopting', true), '') <> '1' then
    raise exception 'validation: This content type still shows the built-in starter content on the live site. An administrator must first use "Review and publish imported content" for this type.' using errcode = 'P0001';
  end if;
  problems := public.cms_publish_guard(p_id);
  if t = 'client' then problems := problems || public.cms_client_publish_problems(d); end if;
  if cardinality(problems) > 0 then
    raise exception 'validation: %', array_to_string(problems, ' | ') using errcode = 'P0001';
  end if;
  return public.cms_publish_core(p_id);
end $$;
revoke all on function public.cms_publish(uuid) from public, anon;
grant execute on function public.cms_publish(uuid) to authenticated;

create or replace function public.cms_start_clients(p_rows jsonb, p_reviewed boolean, p_all boolean)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  expected integer; found_n integer; ids uuid[] := '{}'; r record;
begin
  if public.cms_is_administrator() is not true then raise exception 'Not authorised.' using errcode = '42501'; end if;
  if p_reviewed is distinct from true or p_all is null or jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'validation: Review the clients first.' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(p_rows) e where jsonb_typeof(e) <> 'object'
       or jsonb_typeof(e -> 'id') is distinct from 'string' or jsonb_typeof(e -> 'version') is distinct from 'number'
       or jsonb_typeof(e -> 'sort_order') is distinct from 'number' or jsonb_typeof(e -> 'featured') is distinct from 'boolean') then
    raise exception 'validation: The reviewed list is not valid. Review the clients again.' using errcode = 'P0001';
  end if;
  expected := jsonb_array_length(p_rows);
  if expected < 1 or (not p_all and expected > 50) then raise exception 'validation: Check the selection size (1 to 50 clients).' using errcode = 'P0001'; end if;
  if (select count(distinct e ->> 'id') from jsonb_array_elements(p_rows) e) <> expected then
    raise exception 'validation: A client is listed twice.' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('enginious.cms_publish', 0));
  if exists (select 1 from public.cms_type_adoption where type = 'client')
     or exists (select 1 from public.content_published where type = 'client') then
    raise exception 'validation: Clients are already published from the CMS. Refresh the list.' using errcode = 'P0001';
  end if;
  -- Lock the reviewed drafts, matching the exact reviewed state. Order and featured do not bump the draft version, so they are
  -- matched too. Any difference (edited, archived, published, reordered, not an import for the all-imported scope) is a stop.
  for r in
    select i.id, i.title from public.content_items i
    join jsonb_to_recordset(p_rows) as x(id uuid, version int, sort_order int, featured boolean)
      on i.id = x.id and i.version = x.version and i.sort_order = x.sort_order and i.featured = x.featured
    where i.type = 'client' and i.status = 'draft' and (not p_all or i.imported_at is not null)
    order by i.id for update of i
  loop
    ids := array_append(ids, r.id);
  end loop;
  found_n := cardinality(ids);
  if found_n <> expected
     or (p_all and expected <> (select count(*) from public.content_items where type = 'client' and status = 'draft' and imported_at is not null)) then
    raise exception 'validation: The reviewed drafts changed. Nothing was published. Refresh and review again.' using errcode = 'P0001';
  end if;
  perform set_config('app.cms_adopting', '1', true);
  for r in select i.id, i.title from public.content_items i where i.id = any (ids) order by i.sort_order, i.title, i.id loop
    begin
      perform public.cms_publish(r.id);
    exception when sqlstate 'P0001' then
      raise exception 'validation: "%" cannot be published yet (%). Nothing was published.', r.title, regexp_replace(sqlerrm, '^validation: ', '') using errcode = 'P0001';
    end;
  end loop;
  insert into public.cms_type_adoption (type, adopted_by) values ('client', auth.uid());
  perform public.cms_audit_log('content.adopt', 'client', jsonb_build_object('items', expected, 'ids', to_jsonb(ids), 'all_imported', p_all));
  return expected;
end $$;
revoke all on function public.cms_start_clients(jsonb, boolean, boolean) from public, anon;
grant execute on function public.cms_start_clients(jsonb, boolean, boolean) to authenticated;

-- Same lock order for the other writers of the public copy, so a publish never validates references that are being withdrawn.
create or replace function public.cms_unpublish(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.cms_assert_staff();
  perform pg_advisory_xact_lock(hashtextextended('enginious.cms_publish', 0));
  perform set_config('app.cms_internal', '1', true);
  delete from public.content_published where item_id = p_id;
  update public.content_items set status = 'draft', published_version = null, published_at = null where id = p_id and status = 'published';
end $$;

create or replace function public.cms_archive(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.cms_assert_staff();
  perform pg_advisory_xact_lock(hashtextextended('enginious.cms_publish', 0));
  perform set_config('app.cms_internal', '1', true);
  delete from public.content_published where item_id = p_id;
  update public.content_items set status = 'archived', published_version = null, published_at = null where id = p_id;
end $$;

-- The older reviewed-import call takes a TYPE and a confirmation, not the reviewed set of versions. For Clients that would let an old
-- caller (an older deployed application, or a direct call) publish whatever is imported NOW, not what was reviewed. Clients are
-- therefore started only through cms_start_clients (reviewed ids, versions, order and featured). Other types are unchanged except
-- that the publish lock is taken first (same lock order as everything else).
create or replace function public.cms_publish_reviewed_import(p_type text, p_reviewed boolean)
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0;
begin
  if not public.cms_is_administrator() then raise exception 'Not authorised.' using errcode = '42501'; end if;
  if p_reviewed is distinct from true then raise exception 'validation: Confirm that you have reviewed the imported content.' using errcode = 'P0001'; end if;
  if p_type = 'client' then raise exception 'validation: Clients are started from the reviewed list ("Review all imported drafts" or "Start with selected clients"). Reload the CMS and review the list again. Nothing was published.' using errcode = 'P0001'; end if;
  if not public.cms_has_starter(p_type) then raise exception 'validation: This content type has no starter content.' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended('enginious.cms_publish', 0));
  if exists (select 1 from public.cms_type_adoption where type = p_type) then raise exception 'validation: This type is already published from the CMS.' using errcode = 'P0001'; end if;
  perform set_config('app.cms_adopting', '1', true);
  for r in select id, title from public.content_items where type = p_type and status = 'draft' and imported_at is not null order by sort_order, title loop
    begin
      perform public.cms_publish(r.id);
      n := n + 1;
    exception when sqlstate 'P0001' then
      raise exception 'validation: "%" cannot be published yet (%). Nothing was published.', r.title, regexp_replace(sqlerrm, '^validation: ', '') using errcode = 'P0001';
    end;
  end loop;
  if n = 0 then raise exception 'validation: There are no imported drafts to publish for this type.' using errcode = 'P0001'; end if;
  insert into public.cms_type_adoption (type, adopted_by) values (p_type, auth.uid());
  perform public.cms_audit_log('content.adopt', p_type, jsonb_build_object('items', n));
  return n;
end $$;
revoke all on function public.cms_publish_reviewed_import(text, boolean) from public, anon;
grant execute on function public.cms_publish_reviewed_import(text, boolean) to authenticated;

commit;
