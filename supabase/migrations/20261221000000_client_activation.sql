-- Additive. No content is activated by applying this migration.
begin;
create or replace function public.cms_start_clients(p_rows jsonb, p_reviewed boolean, p_all boolean)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  expected integer;
  ids uuid[] := '{}';
  r record;
begin
  if public.cms_is_administrator() is not true then raise exception 'Not authorised.' using errcode='42501'; end if;
  if p_reviewed is not true or p_all is null or jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'validation: Review the clients first.';
  end if;
  expected := jsonb_array_length(p_rows);
  if expected < 1 or (not p_all and expected > 50) then raise exception 'validation: Check the selection size.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('enginious.cms_publish', 0));
  if exists (select from public.cms_type_adoption where type='client')
    or exists (select from public.content_published where type='client') then
    raise exception 'validation: Clients already active. Refresh the list.';
  end if;
  -- Match versions AND presentation fields (order/featured do not bump the draft version).
  for r in
    select i.id, i.draft from public.content_items i
    join jsonb_to_recordset(p_rows) as x(id uuid, version int, sort_order int, featured boolean)
      on i.id=x.id and i.version=x.version and i.sort_order=x.sort_order and i.featured=x.featured
    where i.type='client' and i.status='draft' and (not p_all or i.imported_at is not null)
    order by i.id for update of i
  loop
    if r.id=any(ids) then raise exception 'validation: Duplicate client.'; end if;
    if (r.draft->'_display_approved') is distinct from 'true'::jsonb
      or ((coalesce(r.draft->>'logo','')<>'' or coalesce(r.draft->>'logo_dark','')<>'')
          and (r.draft->'_logo_approved') is distinct from 'true'::jsonb)
      or (r.draft->>'relationship' in ('direct','agency','partner','end_brand')
          and ((r.draft->'_relationship_approved') is distinct from 'true'::jsonb
            or btrim(coalesce(r.draft->>'attribution',''))='')) then
      raise exception 'validation: Check client permissions and wording. Nothing published.';
    end if;
    ids := array_append(ids,r.id);
  end loop;
  if cardinality(ids)<>expected or (p_all and expected<>(select count(*) from public.content_items
      where type='client' and status='draft' and imported_at is not null)) then
    raise exception 'validation: The reviewed set changed. Refresh and review again.';
  end if;
  insert into public.cms_type_adoption(type,adopted_by) values ('client',auth.uid());
  for r in select unnest(ids) as id loop
    perform public.cms_publish(r.id);
  end loop;
  perform public.cms_audit_log('content.adopt','client',jsonb_build_object('items',expected,'ids',ids,'all_imported',p_all));
  return expected;
end $$;
revoke all on function public.cms_start_clients(jsonb,boolean,boolean) from public, anon;
grant execute on function public.cms_start_clients(jsonb,boolean,boolean) to authenticated;
commit;
