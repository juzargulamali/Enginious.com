-- Enhancement 04 rollback. Read docs/cms-setup.md section 19.5 first: there are TWO situations. Tested locally on isolated databases by
-- scripts/test/client-activation-rollback.sh.
--
-- A) BEFORE the Clients section was started from the CMS (no row for 'client' in cms_type_adoption).
--    This file restores the previous behaviour completely, in one transaction:
--      - drops cms_start_clients(jsonb, boolean, boolean) and cms_client_publish_problems(jsonb);
--      - restores cms_publish to its body from 20261217000000_relationships_publish_guards.sql;
--      - restores cms_unpublish and cms_archive to their original bodies (20261005010000_cms_content.sql, without the publish lock);
--      - restores cms_publish_reviewed_import to its body from 20261006000000_import_review.sql (the client refusal is removed).
--    No table or row is read or changed, so no data is touched. The migration can be applied again afterwards.
--
-- B) AFTER activation (a 'client' row exists in cms_type_adoption). The block below STOPS the script and nothing at all is changed.
--    There is no override in this file. The published clients, the adoption row and the audit entry are ordinary CMS data and
--    nothing here restores the built-in starter client list. Returning the live site to the starter list is a separate,
--    reviewed, hand-written change that needs the owner's approval (archive the published clients and delete the adoption row);
--    see docs/cms-setup.md section 19.5.
--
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

-- The migration also took the publish lock first in unpublish/archive and refused 'client' in the older reviewed-import call. Restore both.
create or replace function public.cms_unpublish(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.cms_assert_staff();
  perform set_config('app.cms_internal', '1', true);
  delete from public.content_published where item_id = p_id;
  update public.content_items set status = 'draft', published_version = null, published_at = null where id = p_id and status = 'published';
end $$;

create or replace function public.cms_archive(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.cms_assert_staff();
  perform set_config('app.cms_internal', '1', true);
  delete from public.content_published where item_id = p_id;
  update public.content_items set status = 'archived', published_version = null, published_at = null where id = p_id;
end $$;

create or replace function public.cms_publish_reviewed_import(p_type text, p_reviewed boolean)
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0;
begin
  if not public.cms_is_administrator() then raise exception 'Not authorised.' using errcode = '42501'; end if;
  if p_reviewed is distinct from true then raise exception 'validation: Confirm that you have reviewed the imported content.' using errcode = 'P0001'; end if;
  if not public.cms_has_starter(p_type) then raise exception 'validation: This content type has no starter content.' using errcode = 'P0001'; end if;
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

drop function if exists public.cms_client_publish_problems(jsonb);
commit;
