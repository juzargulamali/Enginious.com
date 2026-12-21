-- Enhancement 04 rollback. Read docs/cms-setup.md first: there are TWO situations.
--
-- A) BEFORE the Clients section was started from the CMS (no row for 'client' in cms_type_adoption).
--    This file restores the previous behaviour completely: the new start function is removed and cms_publish is put back to the
--    body from 20261217000000_relationships_publish_guards.sql. Nothing else was changed by the migration, so no data is touched.
--
-- B) AFTER activation. Nothing here restores the built-in starter client list: the published clients, the adoption row and the
--    audit entry are normal CMS data. Do NOT run this file to "undo" a start; it only removes the ability to start again.
--    To return the live site to the starter list an administrator must (with the owner's approval) archive the published clients
--    and delete the adoption row, as a separate, reviewed, hand-written change. See docs/cms-setup.md.
--
-- The block below refuses to run in situation B unless the person running it types the override explicitly.
begin;
do $guard$
begin
  if exists (select 1 from public.cms_type_adoption where type = 'client') then
    raise exception 'STOPPED: Clients are already running from the CMS. This rollback only removes the start function; it does not return the site to the starter list. Read docs/cms-setup.md (post-activation recovery).' using errcode = 'P0001';
  end if;
end
$guard$;

drop function if exists public.cms_start_clients(jsonb, boolean, boolean);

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
  perform pg_advisory_xact_lock(hashtextextended('enginious.cms_publish', 0));
  problems := public.cms_publish_guard(p_id);
  if cardinality(problems) > 0 then
    raise exception 'validation: %', array_to_string(problems, ' | ') using errcode = 'P0001';
  end if;
  return public.cms_publish_core(p_id);
end $$;
revoke all on function public.cms_publish(uuid) from public, anon;
grant execute on function public.cms_publish(uuid) to authenticated;

drop function if exists public.cms_client_publish_problems(jsonb);
commit;
