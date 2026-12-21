-- Enhancement 04: start the Clients section with a reviewed selection instead of all imported drafts.
-- Additive: two functions are replaced, nothing is activated, no data is read or changed by applying this file.
--   1. cms_client_publish_problems(jsonb): the client publication rules the application already enforces (name permission, logo
--      permission, relationship approval and wording) so a direct call to the database cannot publish what the CMS refuses.
--   2. cms_publish(uuid): the previous body (relationships_publish_guards) plus the client rules above.
--   3. cms_start_clients(jsonb, boolean, boolean): administrator only; verifies the exact reviewed set (id, version, order,
--      featured) under row locks, publishes it through cms_publish and adopts the Clients section, all in one transaction.
-- Rollback BEFORE activation: drop function public.cms_start_clients(jsonb, boolean, boolean); the cms_publish and
-- cms_client_publish_problems changes may stay (they only refuse publishing without the recorded permissions) or be restored from
-- 20261217000000_relationships_publish_guards.sql. After activation nothing here restores the starter list (see docs/cms-setup.md).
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
  select type, draft into t, d from public.content_items where id = p_id;
  if t is not null and public.cms_has_starter(t)
     and not exists (select 1 from public.cms_type_adoption a where a.type = t)
     and coalesce(current_setting('app.cms_adopting', true), '') <> '1' then
    raise exception 'validation: This content type still shows the built-in starter content on the live site. An administrator must first use "Review and publish imported content" for this type.' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('enginious.cms_publish', 0));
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

commit;
