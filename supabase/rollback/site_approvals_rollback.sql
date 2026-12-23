-- PR #32 site approvals rollback. Tested locally on isolated databases by scripts/test/site-approvals-release.sh. Read docs/cms-setup.md "Site approvals release".
--
-- What it does, in one transaction: removes the write guard (trigger), cms_approve_site_setting and the helper functions; restores the previous
-- two-argument cms_restore_revision (the unsafe two-step behaviour) and the previous cms_publish_guard.
--
-- WHEN IT REFUSES: while any Site settings draft still carries an approval granted through cms_approve_site_setting (key "_approvals"). After the
-- rollback nothing could tell those approvals from forged ones, and the previous application cannot read them, so they must not be left behind
-- looking approved. To continue anyway, run   set app.site_approvals_rollback_ack = 'withdraw-approvals';   in the SAME session first. Then the
-- rollback withdraws every approval in the Site settings DRAFT (each as a new draft version, history kept) and removes "_approvals". The LIVE copy
-- is never touched; administrators approve again after the guard is re-applied. It also refuses when the migration is not applied.
--
-- It does NOT restore anything an earlier backfill withdrew: those approvals were not valid under the new rule and are re-granted only by an administrator.
begin;
do $guard$
begin
  if to_regprocedure('public.cms_publish_guard_base(uuid)') is null then
    raise exception 'STOPPED: the site approvals migration is not applied (cms_publish_guard_base is missing). Nothing was changed.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.content_items where type = 'setting' and slug = 'site' and draft ? '_approvals')
     and coalesce(current_setting('app.site_approvals_rollback_ack', true), '') <> 'withdraw-approvals' then
    raise exception 'STOPPED: Site settings hold approvals granted by administrators. Rolling back would leave them unverifiable. Read the header of this file; to withdraw them in the draft and continue, run  set app.site_approvals_rollback_ack = ''withdraw-approvals'';  in this session first. Nothing was changed.' using errcode = 'P0001';
  end if;
end
$guard$;

-- withdraw draft approvals while the guard function still exists (history kept as new draft versions)
update public.content_items i set draft = public.cms_site_approvals_clear(i.draft)
 where i.type = 'setting' and i.slug = 'site' and i.draft ? '_approvals';

drop trigger if exists content_items_a_site_approvals on public.content_items;
drop function if exists public.content_items_site_approvals();
drop function if exists public.cms_approve_site_setting(uuid, integer, text, text);
drop function if exists public.cms_site_approvals_ready();

drop function if exists public.cms_publish_guard(uuid);
alter function public.cms_publish_guard_base(uuid) rename to cms_publish_guard;

drop function if exists public.cms_restore_revision(uuid, bigint, integer);
create or replace function public.cms_restore_revision(p_id uuid, p_revision_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.content_revisions;
begin
  perform public.cms_assert_staff();
  select * into r from public.content_revisions where id = p_revision_id and item_id = p_id;
  if not found then raise exception 'Revision not found.' using errcode = 'P0002'; end if;
  -- Restores the content and title as a NEW draft version (slug is left alone so URLs do not change by accident).
  update public.content_items set draft = r.data, title = r.title where id = p_id;
end $$;
revoke all on function public.cms_restore_revision(uuid, bigint) from public, anon;
grant execute on function public.cms_restore_revision(uuid, bigint) to authenticated;

drop function if exists public.cms_site_approval_problems(jsonb);
drop function if exists public.cms_site_approvals_clear(jsonb);
drop function if exists public.cms_site_approvals_apply(jsonb, jsonb);
drop function if exists public.cms_figure_problem(jsonb);
drop function if exists public.cms_privacy_pair_complete(jsonb);
drop function if exists public.cms_privacy_material(jsonb);
drop function if exists public.cms_figure_material(jsonb);
commit;
